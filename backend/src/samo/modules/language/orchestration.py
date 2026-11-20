from datetime import date, datetime
from hashlib import sha256
from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from samo.modules.guests.models import GuestSession
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.platform.catalog import DESTINATIONS_BY_ID
from samo.modules.stays.schemas import StayResults, StaySearch
from samo.modules.stays.service import search_stays
from samo.modules.transport.rail import TransportProvider
from samo.modules.transport.schemas import TransportMode, TransportResults, TransportSearch
from samo.modules.trips.budget import summarize_budget
from samo.modules.trips.models import Trip
from samo.modules.trips.replan import create_replan
from samo.modules.trips.replan_schemas import (
    DelayChanges,
    DelayReplan,
    ReplanProgress,
    ReplanReason,
    TransportChanges,
    TransportReplan,
)
from samo.modules.trips.schemas import TripBudgetSummary, TripTimeline
from samo.modules.trips.service import get_trip, timeline


async def resolve_trip(db: AsyncSession, guest_id: UUID, trip_id: UUID | None) -> Trip | None:
    today = datetime.now(LOCAL_TIME).date()
    if trip_id is None:
        active = list(
            await db.scalars(
                select(Trip.id)
                .where(Trip.guest_id == guest_id, Trip.start_date <= today, Trip.end_date >= today)
                .order_by(Trip.id)
                .limit(2)
            )
        )
        if len(active) != 1:
            return None
        trip_id = active[0]
    return await get_trip(db, guest_id, trip_id)


async def load_assistant_trip(
    db: AsyncSession,
    guest_id: UUID,
    trip_id: UUID | None,
    *,
    budget: bool,
) -> TripTimeline | TripBudgetSummary | None:
    trip = await resolve_trip(db, guest_id, trip_id)
    if trip is None:
        return None
    return await summarize_budget(db, trip) if budget else timeline(trip)


async def find_assistant_transport(
    provider: TransportProvider,
    origin: UUID | None,
    destination: UUID | None,
    service_date: date | None,
    mode: TransportMode | None,
) -> TransportResults | None:
    if (
        origin not in DESTINATIONS_BY_ID
        or destination not in DESTINATIONS_BY_ID
        or (
            origin == destination
            or service_date is None
            or service_date < datetime.now(LOCAL_TIME).date()
        )
    ):
        return None
    return await provider.search(
        TransportSearch(
            origin_id=origin, destination_id=destination, date=service_date, mode=mode, limit=5
        )
    )


async def find_assistant_stays(db: AsyncSession, destination: UUID | None) -> StayResults | None:
    if destination not in DESTINATIONS_BY_ID:
        return None
    return await search_stays(db, StaySearch(destination_id=destination, limit=5))


async def propose_assistant_revision(
    db: AsyncSession,
    guest: GuestSession,
    trip_id: UUID | None,
    intent: Literal["avoid_transport", "delay"],
    excluded_mode: TransportMode | None,
    delay_minutes: int | None,
    affected_date: date | None,
    ttl_seconds: int,
    destination_slug: str | None,
) -> ReplanProgress | None:
    today = datetime.now(LOCAL_TIME).date()
    trip = await resolve_trip(db, guest.id, trip_id)
    if trip is None:
        return None
    trip_id = trip.id
    if destination_slug and not any(
        DESTINATIONS_BY_ID[day.destination_id].slug == destination_slug for day in trip.days
    ):
        return None
    if intent == "delay" and delay_minutes is not None:
        affected = affected_date or today
        if not trip.start_date <= affected <= trip.end_date:
            return None
        payload = DelayReplan(
            reason=ReplanReason.DELAY,
            base_trip_version=trip.version,
            changes=DelayChanges(delay_minutes=delay_minutes, affected_date=affected),
        )
    elif intent == "avoid_transport" and excluded_mode is not None:
        prior = trip.plan_input.get("constraints", {})
        excluded = sorted(set(prior.get("excluded_transport_modes", [])) | {excluded_mode})
        payload = TransportReplan(
            reason=ReplanReason.TRANSPORT_CHANGE,
            base_trip_version=trip.version,
            changes=TransportChanges(
                excluded_transport_modes=excluded,
                preferred_transport_modes=[
                    mode
                    for mode in prior.get("preferred_transport_modes", [])
                    if mode not in excluded
                ],
            ),
        )
    else:
        return None
    # Deduplicate repeated assistant messages while allowing a fresh attempt after job expiration.
    bucket = int(datetime.now(LOCAL_TIME).timestamp()) // max(1, ttl_seconds // 2)
    key = sha256(f"{trip_id}:{bucket}:{payload.model_dump_json()}".encode()).hexdigest()
    progress = await create_replan(db, guest, trip_id, f"assistant-{key}", payload, ttl_seconds)
    if progress.status == "expired":
        progress = await create_replan(
            db, guest, trip_id, f"assistant-{uuid4()}", payload, ttl_seconds
        )
    return progress
