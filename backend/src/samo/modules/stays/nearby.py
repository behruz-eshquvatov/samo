from typing import Annotated, Literal

from fastapi import APIRouter, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import func, select

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places.repository import geography_point
from samo.modules.stays.models import StayListing
from samo.modules.stays.schemas import StayKind, StaySummary
from samo.modules.stays.service import summarize

router = APIRouter(tags=["stays"])


class NearbyStayQuery(BaseModel):
    model_config = ConfigDict(extra="forbid")

    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    consent_location: Literal["true"]
    radius_m: int = Field(default=2000, ge=1, le=20_000)
    limit: int = Field(default=20, ge=1, le=100)
    kind: StayKind | None = None


class NearbyStay(StaySummary):
    distance_m: float


@router.get("/stays/nearby", responses=problem_responses(401))
async def nearby_stays(
    filters: Annotated[NearbyStayQuery, Query()], db: Database, _guest: AuthenticatedGuest
) -> list[NearbyStay]:
    origin = geography_point(filters.lat, filters.lon)
    location = geography_point(StayListing.lat, StayListing.lon)
    distance = func.ST_Distance(location, origin)
    query = select(StayListing, distance).where(
        StayListing.lat.is_not(None),
        StayListing.lon.is_not(None),
        func.ST_DWithin(location, origin, filters.radius_m),
    )
    if filters.kind is not None:
        query = query.where(StayListing.kind == filters.kind)
    rows = (await db.execute(query.order_by(distance, StayListing.id).limit(filters.limit))).all()
    return [
        NearbyStay(**summarize(row).model_dump(), distance_m=round(meters, 1))
        for row, meters in rows
    ]
