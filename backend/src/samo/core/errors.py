import re
from http import HTTPStatus
from uuid import uuid4

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel
from starlette.exceptions import HTTPException

REQUEST_ID_PATTERN = re.compile(r"[A-Za-z0-9._-]{1,64}")


class FieldError(BaseModel):
    location: list[str | int]
    message: str


class Problem(BaseModel):
    type: str
    title: str
    status: int
    code: str
    detail: str
    request_id: str
    field_errors: list[FieldError] | None = None


class ApiError(HTTPException):
    def __init__(self, status_code: int, code: str, detail: str) -> None:
        headers = {"WWW-Authenticate": "Bearer"} if status_code == 401 else None
        super().__init__(status_code=status_code, detail=detail, headers=headers)
        self.code = code


def problem_responses(*statuses: int) -> dict:
    return {
        status: {
            "description": HTTPStatus(status).phrase,
            "content": {
                "application/problem+json": {"schema": {"$ref": "#/components/schemas/Problem"}}
            },
        }
        for status in statuses
    }


def problem_response(
    request: Request,
    error: HTTPException,
    field_errors: list[FieldError] | None = None,
) -> JSONResponse:
    status = HTTPStatus(error.status_code)
    problem = Problem(
        type="about:blank",
        title=status.phrase,
        status=status.value,
        code=error.code if isinstance(error, ApiError) else status.name.lower(),
        detail=error.detail,
        request_id=request.state.request_id,
        field_errors=field_errors,
    )
    return JSONResponse(
        problem.model_dump(exclude_none=True),
        status_code=status.value,
        headers={**(error.headers or {}), "X-Request-ID": problem.request_id},
        media_type="application/problem+json",
    )


def install_error_handlers(app: FastAPI) -> None:
    generate_openapi = app.openapi

    def openapi() -> dict:
        schema = generate_openapi()
        components = schema.setdefault("components", {}).setdefault("schemas", {})
        if "Problem" not in components:
            problem = Problem.model_json_schema(ref_template="#/components/schemas/{model}")
            components.update(problem.pop("$defs", {}))
            components["Problem"] = problem
        return schema

    app.openapi = openapi

    @app.middleware("http")
    async def request_context(request: Request, call_next):
        incoming = request.headers.get("X-Request-ID", "")
        request.state.request_id = (
            incoming if REQUEST_ID_PATTERN.fullmatch(incoming) else str(uuid4())
        )
        response = await call_next(request)
        response.headers["X-Request-ID"] = request.state.request_id
        if request.url.path.startswith(
            (
                "/api/v1/guest-sessions",
                "/api/v1/onboarding",
                "/api/v1/places/nearby",
                "/api/v1/saved-places",
                "/api/v1/transport/search",
                "/api/v1/transport/options/",
                "/api/v1/routes/directions",
                "/api/v1/stays",
                "/api/v1/experiences",
                "/api/v1/plan-requests",
                "/api/v1/trips",
                "/api/v1/recommendations",
                "/api/v1/recommendation-events",
                "/api/v1/consents",
                "/api/v1/stays/nearby",
                "/api/v1/notifications",
                "/api/v1/notification-preferences",
                "/api/v1/transport/departures",
                "/api/v1/guides/nearby",
                "/api/v1/admin/",
                "/api/v1/assistant/",
                "/api/v1/devices",
                "/api/v1/offline/",
                "/api/v1/media/",
                "/api/v1/translations/",
            )
        ) or (
            request.url.path.startswith("/api/v1/guides/") and request.url.path.endswith("/audio")
        ):
            response.headers["Cache-Control"] = "no-store"
        return response

    @app.exception_handler(HTTPException)
    async def http_error(request: Request, error: HTTPException):
        return problem_response(request, error)

    @app.exception_handler(RequestValidationError)
    async def validation_error(request: Request, error: RequestValidationError):
        return problem_response(
            request,
            ApiError(422, "validation_error", "Request validation failed."),
            [
                FieldError(location=list(item["loc"]), message=item["msg"])
                for item in error.errors()
            ],
        )

    @app.exception_handler(Exception)
    async def internal_error(request: Request, _error: Exception):
        response = problem_response(
            request, ApiError(500, "internal_error", "An internal error occurred.")
        )
        response.headers["Cache-Control"] = "no-store"
        return response
