import httpx
from fastapi import FastAPI, Header, Request
from fastapi.responses import JSONResponse
from fastapi.testclient import TestClient

from samo_partner.config import Settings
from samo_partner.main import create_app

upstream = FastAPI()


@upstream.get("/api/v1/admin/overview")
async def overview(authorization: str | None = Header(default=None)):
    if authorization != "Bearer good":
        return JSONResponse({"code": "invalid_admin_credentials"}, status_code=401)
    return {"places_count": 7}


@upstream.post("/api/v1/admin/place-imports", status_code=202)
async def place_import(request: Request, license: str, key: str = Header(alias="Idempotency-Key")):
    return {"body": (await request.body()).decode(), "license": license, "key": key}


def make_client(tmp_path) -> TestClient:
    dist = tmp_path / "dist"
    dist.mkdir()
    (dist / "index.html").write_text("<!doctype html><title>Samo partner</title>")
    (dist / "app.js").write_text("console.log(1)")
    app = create_app(Settings(upstream_url="http://upstream.test", frontend_dist=dist))
    client = TestClient(app)
    client.__enter__()
    app.state.upstream = httpx.AsyncClient(
        base_url="http://upstream.test", transport=httpx.ASGITransport(app=upstream)
    )
    return client


def test_forwards_authorization_and_status(tmp_path):
    client = make_client(tmp_path)
    assert client.get("/api/v1/admin/overview").status_code == 401
    ok = client.get("/api/v1/admin/overview", headers={"Authorization": "Bearer good"})
    assert ok.status_code == 200
    assert ok.json() == {"places_count": 7}


def test_forwards_body_query_and_headers(tmp_path):
    client = make_client(tmp_path)
    response = client.post(
        "/api/v1/admin/place-imports?license=CC-BY",
        content=b'[{"a":1}]',
        headers={"Idempotency-Key": "k1", "Content-Type": "application/octet-stream"},
    )
    assert response.status_code == 202
    assert response.json() == {"body": '[{"a":1}]', "license": "CC-BY", "key": "k1"}


@upstream.get("/api/v1/echo-encoding")
async def echo_encoding(accept_encoding: str | None = Header(default=None)):
    return {"accept_encoding": accept_encoding}


def test_does_not_request_compression_the_caller_did_not_ask_for(tmp_path):
    client = make_client(tmp_path)
    plain = client.get("/api/v1/echo-encoding", headers={"Accept-Encoding": ""})
    assert plain.json()["accept_encoding"] in ("identity", "")
    gzip = client.get("/api/v1/echo-encoding", headers={"Accept-Encoding": "gzip"})
    assert gzip.json()["accept_encoding"] == "gzip"


def test_unknown_upstream_path_keeps_status(tmp_path):
    client = make_client(tmp_path)
    assert client.get("/api/v1/nothing-here").status_code == 404


def test_serves_frontend_and_spa_fallback(tmp_path):
    client = make_client(tmp_path)
    assert client.get("/app.js").text == "console.log(1)"
    assert "Samo partner" in client.get("/places/123").text
    assert "Samo partner" in client.get("/../../etc/passwd").text
