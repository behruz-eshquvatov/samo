from uuid import UUID

from fastapi import APIRouter, Query, Request

from samo.core.errors import ApiError, problem_responses
from samo.modules.platform.catalog import DESTINATIONS, DESTINATIONS_BY_ID
from samo.modules.platform.schemas import (
    Destination,
    DestinationList,
    Language,
    Languages,
    MapConfig,
    PublicConfig,
)

router = APIRouter(tags=["platform"])


@router.get("/config")
async def get_config(request: Request) -> PublicConfig:
    has_text_provider = request.app.state.settings.language_provider_url is not None
    return PublicConfig(
        map=MapConfig(
            style_url="https://tiles.openfreemap.org/styles/"
            + request.app.state.settings.openfreemap_style
        ),
        minimum_app_versions={"ios": None, "android": None},
        features={
            "guest_onboarding": True,
            "place_catalog": True,
            "saved_places": True,
            "stay_catalog": True,
            "plan_requests": True,
            "saved_trips": True,
            "trip_metadata": True,
            "stop_progress": True,
            "trip_budgets": True,
            "trip_replans": True,
            "phrasebook": True,
            "recommendations": True,
            "text_guides": True,
            "text_assistant": has_text_provider,
            "text_translation": has_text_provider,
            "trip_planning": False,
        },
    )


@router.get("/languages")
async def get_languages() -> Languages:
    return Languages(
        supported=[
            Language(code="uz", name="Oʻzbekcha"),
            Language(code="ru", name="Русский"),
            Language(code="en", name="English"),
        ]
    )


@router.get("/destinations", responses=problem_responses(400))
async def list_destinations(
    limit: int = Query(default=20, ge=1, le=100), cursor: UUID | None = None
) -> DestinationList:
    if cursor is not None and cursor not in DESTINATIONS_BY_ID:
        raise ApiError(400, "invalid_cursor", "The destination cursor is invalid.")

    remaining = [item for item in DESTINATIONS if cursor is None or item.id > cursor]
    page = remaining[:limit]
    return DestinationList(items=page, next_cursor=page[-1].id if len(remaining) > limit else None)


@router.get("/destinations/{destination_id}", responses=problem_responses(404))
async def get_destination(destination_id: UUID) -> Destination:
    destination = DESTINATIONS_BY_ID.get(destination_id)
    if destination is None:
        raise ApiError(404, "destination_not_found", "The destination was not found.")
    return destination
