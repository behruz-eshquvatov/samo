from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Header, Request, Response

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.planning import service
from samo.modules.planning.schemas import PlanInput, PlanOptions, PlanProgress

router = APIRouter(tags=["planning"])
IdempotencyKey = Annotated[
    str, Header(alias="Idempotency-Key", min_length=1, max_length=128, pattern=r"^[!-~]+$")
]


@router.post("/plan-requests", status_code=202, responses=problem_responses(401, 409))
async def create_request(
    payload: PlanInput,
    key: IdempotencyKey,
    request: Request,
    response: Response,
    db: Database,
    guest: AuthenticatedGuest,
) -> PlanProgress:
    progress = await service.enqueue(
        db, guest, key, payload, request.app.state.settings.plan_request_ttl_seconds
    )
    response.headers["Location"] = progress.poll_url
    return progress


@router.get("/plan-requests/{request_id}", responses=problem_responses(401, 404))
async def request_progress(
    request_id: UUID, db: Database, guest: AuthenticatedGuest
) -> PlanProgress:
    return service.progress(await service.get_request(db, guest.id, request_id))


@router.get("/plan-requests/{request_id}/options", responses=problem_responses(401, 404, 409, 410))
async def request_options(request_id: UUID, db: Database, guest: AuthenticatedGuest) -> PlanOptions:
    return service.get_options(await service.get_request(db, guest.id, request_id))
