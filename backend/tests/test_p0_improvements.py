import asyncio
from datetime import date, datetime, time, timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock
from uuid import uuid4

import pytest
from pydantic import TypeAdapter, ValidationError

from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.places.schemas import OpeningHours
from samo.modules.planning.generator import estimate_budget, transfer_candidates
from samo.modules.planning.schemas import PlanDay, PlanInput, PlanTransfer, ScheduledVisit
from samo.modules.platform.catalog import DESTINATIONS
from samo.modules.transport.schemas import TransportLeg, TransportOption, TransportResults
from samo.modules.trips import replan_schedule
from samo.modules.trips.replan_schemas import DelayReplan, ReplanInput

ORIGIN, CITY = (item.id for item in DESTINATIONS)


def test_replan_payloads_have_distinct_validated_changes():
    adapter = TypeAdapter(ReplanInput)
    payloads = {
        "delay": {"delay_minutes": 120, "affected_date": "2027-06-01"},
        "destination_change": {"destination_ids": [str(CITY)]},
        "transport_change": {"excluded_transport_modes": ["flight"]},
        "transport_disruption": {"option_id": str(uuid4()), "disruption": "missed"},
        "trip_extension": {"end_date": "2027-06-02"},
        "budget_change": {"budget": {"amount": "200.00", "currency": "USD"}},
        "preference_change": {"excluded_place_categories": ["museum"]},
    }
    for reason, changes in payloads.items():
        result = adapter.validate_python(
            {"reason": reason, "base_trip_version": 1, "changes": changes}
        )
        assert result.reason == reason
        with pytest.raises(ValidationError):
            adapter.validate_python(
                {
                    "reason": reason,
                    "base_trip_version": 1,
                    "changes": {**changes, "unexpected": True},
                }
            )
    assert adapter.validate_python({"base_trip_version": 1}).reason == "skipped_stop"


def trip_input(first, *, hard=False):
    return PlanInput(
        start_date=first,
        end_date=first + timedelta(days=1),
        start_city_id=ORIGIN,
        preferred_city_ids=[CITY],
        budget={"amount": "200.00", "currency": "USD"},
        constraints={"hard_budget_limit": hard, "excluded_transport_modes": ["flight"]},
    )


def test_overnight_connection_does_not_charge_for_a_room_or_an_unknown_fare():
    first = datetime.now(LOCAL_TIME).date() + timedelta(days=2)
    second = first + timedelta(days=1)
    plan = trip_input(first)
    train = TransportOption(
        option_id=uuid4(),
        mode="train",
        service_name="fixture",
        service_date=first,
        source="fixture",
        data_status="published_schedule",
        duration_minutes=240,
        legs=[
            TransportLeg(
                origin_id=ORIGIN,
                destination_id=CITY,
                departure_at=datetime.combine(first, time(23), LOCAL_TIME),
                arrival_at=datetime.combine(second, time(3), LOCAL_TIME),
            )
        ],
    )
    flight = train.model_copy(update={"mode": "flight"})

    async def search(query):
        return TransportResults(status="ok", items=[train, flight] if query.date == first else [])

    provider = SimpleNamespace(search=search)
    assert asyncio.run(transfer_candidates(provider, plan, ORIGIN, CITY, second)) == [train]
    days = [
        PlanDay(
            date=first,
            destination_id=ORIGIN,
            activities=[],
            overnight_stay=None,
            arrival_transfer=None,
        ),
        PlanDay(
            date=second,
            destination_id=CITY,
            activities=[],
            overnight_stay=None,
            arrival_transfer=PlanTransfer(origin_id=ORIGIN, destination_id=CITY, option=train),
        ),
    ]
    estimate, _ = estimate_budget(plan, days)
    assert estimate.unknown_lodging_nights == 0
    assert estimate.unknown_intercity_legs == 1
    assert estimate.estimated_subtotal is None
    assert estimate_budget(trip_input(first, hard=True), days) == (
        None,
        ["hard_budget_unverifiable"],
    )


def test_late_visit_moves_within_opening_hours_and_respects_lock(monkeypatch):
    first = datetime.now(LOCAL_TIME).date() + timedelta(days=2)
    hours = OpeningHours(
        opens_at=time(9),
        closes_at=time(18),
        open_weekdays=list(range(1, 8)),
        valid_through=first,
        source={
            "name": "fixture",
            "url": "https://example.test",
            "checked_on": date(2026, 1, 1),
            "data_status": "verified",
        },
    )
    place = {
        "place_id": uuid4(),
        "destination_id": ORIGIN,
        "category": "museum",
        "name": "Museum",
        "coordinates": {"lat": 41.3, "lon": 69.2},
        "location_source": hours.source,
        "wheelchair_accessible": None,
        "accessibility_source": None,
        "price_range": None,
        "dishes": {},
    }
    from samo.modules.trips.schemas import TripDayView, TripStopView

    stop = TripStopView(
        stop_id=uuid4(),
        position=1,
        place=place,
        status="planned",
        status_changed_at=None,
        scheduled_visit=ScheduledVisit(
            place_id=place["place_id"],
            starts_at=datetime.combine(first, time(10), LOCAL_TIME),
            ends_at=datetime.combine(first, time(11), LOCAL_TIME),
            hours_source=hours.source,
        ),
    )
    trip_day = TripDayView(
        day_id=uuid4(),
        date=first,
        destination_id=ORIGIN,
        stops=[stop],
        overnight_stay=None,
        arrival_transfer=None,
    )
    day = SimpleNamespace(local_date=first, id=trip_day.day_id)
    trip = SimpleNamespace(
        days=[day],
        budget={
            "requested": {"amount": "200.00", "currency": "USD"},
            "estimated_subtotal": None,
            "unknown_lodging_nights": 0,
            "unknown_intercity_legs": 0,
            "unknown_activity_costs": 1,
        },
    )
    monkeypatch.setattr(replan_schedule, "day_view", lambda _: trip_day)
    monkeypatch.setattr(
        replan_schedule,
        "place_details",
        AsyncMock(return_value=SimpleNamespace(opening_hours=hours)),
    )
    request = DelayReplan(
        reason="delay", base_trip_version=1, changes={"delay_minutes": 120, "affected_date": first}
    )
    result = asyncio.run(replan_schedule.shift_visits(None, trip, request))
    assert result.changes[0].proposed.scheduled_visit.starts_at.hour == 12
    assert trip_day.stops[0].scheduled_visit.starts_at.hour == 10
    locked = request.model_copy(update={"locked_item_ids": [stop.stop_id]})
    assert asyncio.run(replan_schedule.shift_visits(None, trip, locked)).conflicts
    too_late = request.model_copy(
        update={"changes": request.changes.model_copy(update={"delay_minutes": 600})}
    )
    assert asyncio.run(replan_schedule.shift_visits(None, trip, too_late)).conflicts


def test_assistant_proposal_cannot_load_another_guests_trip(monkeypatch):
    from samo.modules.language import orchestration

    lookup = AsyncMock(side_effect=ApiError(404, "trip_not_found", "The trip was not found."))
    enqueue = AsyncMock()
    monkeypatch.setattr(orchestration, "get_trip", lookup)
    monkeypatch.setattr(orchestration, "create_replan", enqueue)
    guest, trip = SimpleNamespace(id=uuid4()), uuid4()
    with pytest.raises(ApiError, match="trip was not found"):
        asyncio.run(
            orchestration.propose_assistant_revision(
                None,
                guest,
                trip,
                "avoid_transport",
                "flight",
                None,
                None,
                3600,
                None,
            )
        )
    assert lookup.await_args.args == (None, guest.id, trip)
    enqueue.assert_not_awaited()


def test_recommendation_consent_and_admin_permissions(api_client):
    from hashlib import sha256

    from samo.core.config import Settings
    from samo.modules.guests.router import require_guest
    from samo.modules.places.recommendation_events import EventInput

    settings = Settings(
        admin_token_hashes={"reader": sha256(b"reader-token").hexdigest()},
        staff_read_only_ids={"reader"},
    )
    with api_client(settings) as client:
        client.app.dependency_overrides[require_guest] = lambda: SimpleNamespace(onboarding=None)
        event = EventInput(event_type="place_saved", place_id=uuid4()).model_dump(mode="json")
        response = client.post("/api/v1/recommendation-events", json=event)
        assert response.status_code == 403
        response = client.patch(
            f"/api/v1/admin/guides/{uuid4()}",
            json={"expected_version": 1, "published": False},
            headers={"Authorization": "Bearer reader-token"},
        )
        assert response.status_code == 403


def test_recommendation_events_are_guest_scoped_and_clearable(client):
    guest = client.post("/api/v1/guest-sessions").json()
    headers = {"Authorization": f"Bearer {guest['access_token']}"}
    city = client.get("/api/v1/destinations").json()["items"][0]["id"]
    places = client.get("/api/v1/places", params={"destination_id": city}).json()["items"]
    place = places[-1]
    event = {"event_type": "place_saved", "place_id": place["place_id"]}
    onboarding = {
        "language": "en",
        "starting_destination_id": city,
        "duration_days": 3,
        "budget": {"amount": "500.00", "currency": "USD"},
        "personalization_enabled": True,
    }
    assert (
        client.post("/api/v1/recommendation-events", json=event, headers=headers).status_code == 403
    )
    assert client.put("/api/v1/onboarding", json=onboarding, headers=headers).status_code == 200
    for _ in range(2):
        assert (
            client.post("/api/v1/recommendation-events", json=event, headers=headers).status_code
            == 204
        )
    learned = client.get("/api/v1/recommendations", headers=headers).json()["items"]
    assert any("matches_recent_activity" in item["reasons"] for item in learned)
    onboarding["clear_personalization_signals"] = True
    assert client.put("/api/v1/onboarding", json=onboarding, headers=headers).status_code == 200
    cleared = client.get("/api/v1/recommendations", headers=headers).json()["items"]
    assert not any("matches_recent_activity" in item["reasons"] for item in cleared)
