from datetime import UTC
from typing import Annotated

from fastapi import APIRouter, Depends, Request, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests import service
from samo.modules.guests.models import GuestSession
from samo.modules.guests.schemas import (
    GuestCredentials,
    GuestMetadata,
    OnboardingInput,
    RefreshSession,
    TripContext,
)

router = APIRouter(tags=["guests"])
Bearer = Annotated[HTTPAuthorizationCredentials | None, Depends(HTTPBearer(auto_error=False))]


async def require_guest(request: Request, credentials: Bearer, db: Database) -> GuestSession:
    if credentials is None:
        raise service.invalid_credentials()
    return await service.authenticate_guest(
        db, credentials.credentials, lock=request.method not in {"GET", "HEAD"}
    )


AuthenticatedGuest = Annotated[GuestSession, Depends(require_guest)]


async def require_read_only_guest(request: Request, credentials: Bearer) -> GuestSession:
    if credentials is None:
        raise service.invalid_credentials()
    async with request.app.state.sessions() as db:
        return await service.authenticate_guest(db, credentials.credentials, lock=False)


ReadOnlyGuest = Annotated[GuestSession, Depends(require_read_only_guest)]


@router.post("/guest-sessions", status_code=201, responses=problem_responses(429))
async def create_session(request: Request, db: Database) -> GuestCredentials:
    request.app.state.guest_rate_limit.check(request, "create")
    return await service.create_guest(db, request.app.state.settings)


@router.post("/guest-sessions/refresh", responses=problem_responses(401, 429))
async def refresh_session(
    payload: RefreshSession, request: Request, db: Database
) -> GuestCredentials:
    request.app.state.guest_rate_limit.check(request, "refresh")
    return await service.refresh_guest(db, request.app.state.settings, payload.refresh_token)


@router.get("/guest-sessions/current", responses=problem_responses(401))
async def current_session(guest: AuthenticatedGuest) -> GuestMetadata:
    return GuestMetadata(
        guest_id=guest.id,
        created_at=guest.created_at.astimezone(UTC),
        expires_at=guest.expires_at.astimezone(UTC),
        has_onboarding=guest.onboarding is not None,
    )


@router.delete("/guest-sessions/current", status_code=204, responses=problem_responses(401))
async def delete_session(guest: AuthenticatedGuest, db: Database) -> Response:
    await db.delete(guest)
    await db.commit()
    return Response(status_code=204)


@router.get("/onboarding", responses=problem_responses(401))
async def get_onboarding(guest: AuthenticatedGuest) -> TripContext | None:
    return TripContext.model_validate(guest.onboarding) if guest.onboarding is not None else None


@router.put("/onboarding", responses=problem_responses(401))
async def put_onboarding(
    payload: OnboardingInput, guest: AuthenticatedGuest, db: Database
) -> TripContext:
    return await service.save_onboarding(db, guest, payload)
