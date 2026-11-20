from typing import Literal
from uuid import UUID, uuid4

from fastapi import APIRouter, Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import delete

from samo.core.db import Database
from samo.core.errors import problem_responses
from samo.modules.guests.models import GuestFeedback
from samo.modules.guests.router import AuthenticatedGuest
from samo.modules.guides.router import guide_details
from samo.modules.places.models import RecommendationEvent
from samo.modules.platform.schemas import LanguageCode

router = APIRouter()


class Consents(BaseModel):
    model_config = ConfigDict(extra="forbid")
    personalization_enabled: bool = False
    analytics_enabled: bool = False
    notifications_enabled: bool = False


class TranslationFeedback(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    source_language: LanguageCode
    target_language: LanguageCode
    correction: str = Field(min_length=1, max_length=1200)


class GuideFeedback(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)
    reason: Literal["inaccurate_story", "wrong_location"]
    comment: str | None = Field(default=None, min_length=1, max_length=500)


@router.put("/consents", tags=["guests"], responses=problem_responses(401))
async def put_consents(payload: Consents, db: Database, guest: AuthenticatedGuest) -> Consents:
    guest.consents = payload.model_dump()
    if guest.onboarding:
        guest.onboarding = {
            **guest.onboarding,
            "personalization_enabled": payload.personalization_enabled,
        }
    if not payload.personalization_enabled:
        await db.execute(
            delete(RecommendationEvent).where(RecommendationEvent.guest_id == guest.id)
        )
    await db.commit()
    return payload


async def record_feedback(db: Database, guest_id: UUID, kind: str, payload: dict) -> Response:
    db.add(GuestFeedback(id=uuid4(), guest_id=guest_id, kind=kind, payload=payload))
    await db.commit()
    return Response(status_code=204)


@router.post(
    "/translations/feedback",
    tags=["text services"],
    status_code=204,
    responses=problem_responses(401),
)
async def translation_feedback(
    payload: TranslationFeedback, db: Database, guest: AuthenticatedGuest
) -> Response:
    return await record_feedback(db, guest.id, "translation", payload.model_dump(mode="json"))


@router.post(
    "/guides/{guide_id}/feedback",
    tags=["guides"],
    status_code=204,
    responses=problem_responses(401, 404),
)
async def guide_feedback(
    guide_id: UUID, payload: GuideFeedback, db: Database, guest: AuthenticatedGuest
) -> Response:
    await guide_details(guide_id, db)
    return await record_feedback(
        db, guest.id, "guide", {**payload.model_dump(mode="json"), "guide_id": str(guide_id)}
    )
