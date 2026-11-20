from datetime import UTC, datetime, timedelta
from enum import StrEnum
from uuid import UUID

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.core.db import Database
from samo.core.errors import ApiError, problem_responses
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.places.models import Place, RecommendationEvent

router = APIRouter(tags=["places"])
SIGNAL_DAYS = 30
MAX_SIGNALS = 100
WEIGHTS = {
    "place_viewed": 1,
    "place_saved": 4,
    "recommendation_clicked": 2,
    "recommendation_dismissed": -2,
    "place_added_to_trip": 5,
    "trip_stop_skipped": -1,
}


class EventType(StrEnum):
    PLACE_VIEWED = "place_viewed"
    PLACE_SAVED = "place_saved"
    RECOMMENDATION_CLICKED = "recommendation_clicked"
    RECOMMENDATION_DISMISSED = "recommendation_dismissed"
    PLACE_ADDED_TO_TRIP = "place_added_to_trip"
    TRIP_STOP_SKIPPED = "trip_stop_skipped"


class EventContext(BaseModel):
    model_config = ConfigDict(extra="forbid")
    destination_id: UUID | None = None


class EventInput(BaseModel):
    model_config = ConfigDict(extra="forbid")
    event_type: EventType
    place_id: UUID
    context: EventContext | None = None


async def learning_scores(db: AsyncSession, guest_id: UUID) -> dict[str, int]:
    cutoff = datetime.now(UTC) - timedelta(days=SIGNAL_DAYS)
    events = (
        await db.execute(
            select(Place.category, RecommendationEvent.event_type, RecommendationEvent.created_at)
            .join(Place, Place.id == RecommendationEvent.place_id)
            .where(
                RecommendationEvent.guest_id == guest_id,
                RecommendationEvent.created_at >= cutoff,
                Place.published.is_(True),
            )
            .order_by(RecommendationEvent.created_at.desc(), RecommendationEvent.id.desc())
            .limit(MAX_SIGNALS)
        )
    ).all()
    scores: dict[str, int] = {}
    recent = datetime.now(UTC) - timedelta(days=7)
    for category, event_type, created_at in events:
        scores[category] = scores.get(category, 0) + WEIGHTS[event_type] * (
            2 if created_at >= recent else 1
        )
    return {category: max(-8, min(8, score)) for category, score in scores.items()}


@router.post("/recommendation-events", status_code=204, responses=problem_responses(401, 403, 404))
async def record_event(payload: EventInput, db: Database, guest: AuthenticatedGuest) -> Response:
    if not getattr(guest, "personalization_enabled", False):
        raise ApiError(
            403, "personalization_disabled", "Enable personalization before sending events."
        )
    place = await db.get(Place, payload.place_id)
    if (
        not place
        or not place.published
        or (
            payload.context
            and payload.context.destination_id
            and payload.context.destination_id != place.destination_id
        )
    ):
        raise ApiError(404, "place_not_found", "The place was not found.")
    now = datetime.now(UTC)
    duplicate = await db.scalar(
        select(RecommendationEvent.id)
        .where(
            RecommendationEvent.guest_id == guest.id,
            RecommendationEvent.place_id == place.id,
            RecommendationEvent.event_type == payload.event_type,
            RecommendationEvent.created_at >= now - timedelta(hours=1),
        )
        .limit(1)
    )
    if duplicate is None:
        db.add(
            RecommendationEvent(guest_id=guest.id, place_id=place.id, event_type=payload.event_type)
        )
        await db.flush()
    keep = (
        select(RecommendationEvent.id)
        .where(
            RecommendationEvent.guest_id == guest.id,
            RecommendationEvent.created_at >= now - timedelta(days=SIGNAL_DAYS),
        )
        .order_by(RecommendationEvent.created_at.desc(), RecommendationEvent.id.desc())
        .limit(MAX_SIGNALS)
    )
    await db.execute(
        delete(RecommendationEvent).where(
            RecommendationEvent.guest_id == guest.id, RecommendationEvent.id.not_in(keep)
        )
    )
    await db.commit()
    return Response(status_code=204)
