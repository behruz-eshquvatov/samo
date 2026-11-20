from datetime import date
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.platform.schemas import LanguageCode
from samo.modules.stays import service
from samo.modules.stays.models import StayListing
from samo.modules.stays.schemas import StayDetail, StayResults, StaySearch

router = APIRouter(tags=["stays"])


class StayOffer(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: UUID
    provider: str
    title: str
    booking_url: str
    rate_estimate: dict | None = None
    terms: str | None = None
    data_status: str = "partner_feed"


class StayAvailability(BaseModel):
    model_config = ConfigDict(extra="forbid")
    stay_id: UUID
    check_in: date | None = None
    check_out: date | None = None
    is_available: bool | None = None
    data_status: str = "unknown"
    provenance_note: str = "Live availability requires direct partner integration."


@router.get("/stays", responses=problem_responses(400, 401, 404))
async def search_stays(
    filters: Annotated[StaySearch, Query()], db: Database, _guest: AuthenticatedGuest
) -> StayResults:
    return await service.search_stays(db, filters)


@router.get("/stays/{stay_id}", responses=problem_responses(401, 404))
async def get_stay(
    stay_id: UUID, db: Database, _guest: AuthenticatedGuest, language: LanguageCode = "en"
) -> StayDetail:
    return await service.get_stay(db, stay_id, language)


@router.get("/stays/{stay_id}/offers", responses=problem_responses(401, 404))
async def get_stay_offers(
    stay_id: UUID, db: Database, _guest: AuthenticatedGuest
) -> list[StayOffer]:
    stay = await db.get(StayListing, stay_id)
    if stay is None:
        raise ApiError(404, "stay_not_found", "The stay was not found.")
    return []


@router.get("/stays/{stay_id}/availability", responses=problem_responses(401, 404))
async def get_stay_availability(
    stay_id: UUID,
    db: Database,
    _guest: AuthenticatedGuest,
    check_in: date | None = None,
    check_out: date | None = None,
) -> StayAvailability:
    stay = await db.get(StayListing, stay_id)
    if stay is None:
        raise ApiError(404, "stay_not_found", "The stay was not found.")
    return StayAvailability(
        stay_id=stay_id,
        check_in=check_in,
        check_out=check_out,
        is_available=None,
        data_status="unknown",
        provenance_note="Live availability requires direct partner integration.",
    )
