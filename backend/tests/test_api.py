import asyncio
import os
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from uuid import uuid4

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient

from samo.core.config import Settings
from samo.main import create_app


def create_client(settings=None):
    return TestClient(
        create_app(settings), backend_options={"loop_factory": asyncio.SelectorEventLoop}
    )


@pytest.fixture(scope="module")
def database_url():
    url = os.environ.get("SAMO_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Set SAMO_TEST_DATABASE_URL to a dedicated PostgreSQL test database.")
    dsn = url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as connection:
        assert connection.execute("SELECT to_regclass('guest_sessions')").fetchone() == (None,)
        assert connection.execute("SELECT to_regclass('alembic_version')").fetchone() == (None,)

    with pytest.MonkeyPatch.context() as patch:
        patch.setenv("SAMO_DATABASE_URL", url)
        config = Config(str(Path(__file__).resolve().parents[1] / "alembic.ini"))
        with create_client(Settings(database_url=url)) as client:
            assert client.get("/health/live").status_code == 200
            assert client.get("/health/ready").status_code == 503
        command.upgrade(config, "head")
        try:
            command.check(config)
            yield url
        finally:
            command.downgrade(config, "base")
            with psycopg.connect(dsn) as connection:
                connection.execute("DROP TABLE alembic_version")


@pytest.fixture
def client(database_url):
    with create_client(Settings(database_url=database_url)) as api:
        yield api


def bearer(credentials):
    return {"Authorization": f"Bearer {credentials['access_token']}"}


def test_platform_and_openapi():
    with create_client() as api:
        assert api.get("/health/live").json() == {"status": "ok"}
        assert api.get("/api/v1/config").json()["features"]["trip_planning"] is False
        languages = api.get("/api/v1/languages").json()
        assert {language["code"] for language in languages["supported"]} == {"uz", "ru", "en"}
        first = api.get("/api/v1/destinations", params={"limit": 1}).json()
        second = api.get("/api/v1/destinations", params={"cursor": first["next_cursor"]}).json()
        assert [first["items"][0]["slug"], second["items"][0]["slug"]] == ["tashkent", "samarkand"]
        assert second["next_cursor"] is None
        destination = first["items"][0]
        assert api.get(f"/api/v1/destinations/{destination['id']}").json() == destination
        assert api.get(f"/api/v1/destinations/{uuid4()}").status_code == 404
        assert api.get("/api/v1/destinations", params={"cursor": str(uuid4())}).status_code == 400
        schema = api.get("/openapi.json").json()
        assert "Problem" in schema["components"]["schemas"]
        assert "FieldError" in schema["components"]["schemas"]
        assert "422" in schema["paths"]["/api/v1/onboarding"]["put"]["responses"]


def test_guest_onboarding_and_deletion(client):
    assert client.get("/health/ready").status_code == 200
    created = client.post("/api/v1/guest-sessions")
    assert created.status_code == 201
    assert created.headers["Cache-Control"] == "no-store"
    credentials = created.json()
    headers = bearer(credentials)
    assert client.get("/api/v1/onboarding", headers=headers).json() is None
    destination = client.get("/api/v1/destinations").json()["items"][0]
    payload = {
        "language": "uz",
        "nickname": "Lena",
        "arrival_date": "2027-01-05",
        "departure_date": "2027-01-06",
        "duration_days": 2,
        "starting_destination_id": destination["id"],
        "budget": {"amount": "600.00", "currency": "USD"},
    }
    saved = client.put("/api/v1/onboarding", json=payload, headers=headers)
    assert saved.status_code == 200
    assert "nickname" not in saved.json()
    assert saved.json()["budget"]["amount"] == "600.00"
    assert client.get("/api/v1/onboarding", headers=headers).json() == saved.json()
    other_guest = client.post("/api/v1/guest-sessions").json()
    assert client.get("/api/v1/onboarding", headers=bearer(other_guest)).json() is None
    invalid = client.put(
        "/api/v1/onboarding", json={**payload, "duration_days": 3}, headers=headers
    )
    assert invalid.status_code == 422
    assert invalid.headers["content-type"] == "application/problem+json"
    assert "nickname" not in invalid.text
    assert client.delete("/api/v1/guest-sessions/current", headers=headers).status_code == 204
    assert client.get("/api/v1/onboarding", headers=headers).status_code == 401
    refresh_payload = {"refresh_token": credentials["refresh_token"]}
    assert client.post("/api/v1/guest-sessions/refresh", json=refresh_payload).status_code == 401


def test_refresh_can_only_be_used_once(client):
    original = client.post("/api/v1/guest-sessions").json()
    payload = {"refresh_token": original["refresh_token"]}

    def refresh(_):
        return client.post("/api/v1/guest-sessions/refresh", json=payload)

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(refresh, range(2)))

    rejected, accepted = sorted(results, key=lambda result: -result.status_code)
    assert rejected.status_code == 401
    assert accepted.status_code == 200
    rotated = accepted.json()
    assert rotated["guest_id"] == original["guest_id"]
    assert rotated["expires_at"] == original["expires_at"]
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(original)).status_code == 401
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(rotated)).status_code == 200


def test_expired_access_can_refresh_but_expired_session_cannot(client, database_url):
    original = client.post("/api/v1/guest-sessions").json()
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "UPDATE guest_sessions SET access_expires_at = now() WHERE id = %s",
            [original["guest_id"]],
        )
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(original)).status_code == 401
    refreshed = client.post(
        "/api/v1/guest-sessions/refresh", json={"refresh_token": original["refresh_token"]}
    )
    assert refreshed.status_code == 200
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "UPDATE guest_sessions SET expires_at = now() WHERE id = %s", [original["guest_id"]]
        )
    rotated = refreshed.json()
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(rotated)).status_code == 401
    assert (
        client.post(
            "/api/v1/guest-sessions/refresh", json={"refresh_token": rotated["refresh_token"]}
        ).status_code
        == 401
    )
