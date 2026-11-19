from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.platform.schemas import LanguageCode
from samo.modules.stays import service
from samo.modules.stays.schemas import StayDetail, StayResults, StaySearch

router = APIRouter(tags=["stays"])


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
