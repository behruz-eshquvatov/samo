from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, StreamingResponse
from starlette.background import BackgroundTask

from samo_partner.config import Settings, get_settings

# Headers that describe one connection and must not be copied to the next hop.
HOP_BY_HOP = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailer",
    "transfer-encoding",
    "upgrade",
    "host",
}
FORWARDED_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"]


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        timeout = httpx.Timeout(settings.read_timeout, connect=settings.connect_timeout)
        async with httpx.AsyncClient(
            base_url=str(settings.upstream_url).rstrip("/"), timeout=timeout
        ) as client:
            app.state.upstream = client
            yield

    app = FastAPI(
        title="Samo partner", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan
    )

    @app.get("/healthz")
    async def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.api_route("/api/v1/{path:path}", methods=FORWARDED_METHODS)
    async def forward(path: str, request: Request):
        client: httpx.AsyncClient = request.app.state.upstream
        headers = [
            (name, value)
            for name, value in request.headers.items()
            if name.lower() not in HOP_BY_HOP
        ]
        # Bodies pass through still encoded, so ask upstream only for encodings the
        # caller accepts; otherwise httpx would add its own gzip default.
        if "accept-encoding" not in request.headers:
            headers.append(("accept-encoding", "identity"))
        upstream_request = client.build_request(
            request.method,
            f"/api/v1/{path}",
            params=request.query_params.multi_items(),
            headers=headers,
            content=request.stream(),
        )
        try:
            upstream = await client.send(upstream_request, stream=True)
        except httpx.TimeoutException:
            return problem(504, "upstream_timeout", "The Samo API did not answer in time.")
        except httpx.HTTPError:
            return problem(502, "upstream_unreachable", "The Samo API could not be reached.")
        response_headers = {
            name: value
            for name, value in upstream.headers.items()
            if name.lower() not in HOP_BY_HOP
        }
        return StreamingResponse(
            upstream.aiter_raw(),
            status_code=upstream.status_code,
            headers=response_headers,
            background=BackgroundTask(upstream.aclose),
        )

    dist = settings.frontend_dist
    index = dist / "index.html"

    @app.get("/{path:path}", include_in_schema=False)
    async def frontend(path: str):
        if not index.is_file():
            return problem(404, "frontend_not_built", "Run `npm run build` in partner/frontend.")
        candidate = (dist / path).resolve()
        if path and candidate.is_file() and candidate.is_relative_to(dist.resolve()):
            return FileResponse(candidate)
        # Client-side routes such as /places/123 all load the single page.
        return FileResponse(index, headers={"Cache-Control": "no-cache"})

    return app


def problem(status: int, code: str, detail: str) -> JSONResponse:
    return JSONResponse(
        {
            "type": "about:blank",
            "title": "Partner proxy error",
            "status": status,
            "code": code,
            "detail": detail,
            "request_id": "",
        },
        status_code=status,
        media_type="application/problem+json",
    )


app = create_app()
