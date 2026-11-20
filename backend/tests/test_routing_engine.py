import asyncio
from datetime import UTC, date, datetime, time, timedelta
from uuid import uuid4

import httpx
import pytest
from pydantic import ValidationError

from samo.core.config import Settings
from samo.core.errors import ApiError
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.places.schemas import PlaceSummary
from samo.modules.planning.local_routing import schedule_order
from samo.modules.transport.directions import OSRMDirections
from samo.modules.transport.flight_status import (
    DisabledFlightStatusProvider,
    FlightStatus,
    needs_disruption_review,
)
from samo.modules.transport.routing_schemas import GeoPoint, RoutingMetadata, TravelTimeMatrix

POINTS = [GeoPoint(lat=41.3, lon=69.2), GeoPoint(lat=41.4, lon=69.3), GeoPoint(lat=41.5, lon=69.4)]
META = RoutingMetadata(profile="walking", profile_name="foot")


def run_provider(handler, operation, **options):
    async def run():
        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            provider = OSRMDirections(
                client, Settings(osrm_walking_url="https://routing.test", osrm_retries=0, **options)
            )
            return await operation(provider)

    return asyncio.run(run())


def test_matrix_preserves_asymmetry_null_mapping_and_cache():
    count = 0

    def handler(request):
        nonlocal count
        count += 1
        assert request.url.path.startswith("/table/v1/foot/69.200000,41.300000;")
        assert request.url.params["annotations"] == "duration"
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "data_version": "fixture-v1",
                "durations": [[0, 12, None], [15, 0, 20], [None, 30, 0]],
            },
        )

    async def operation(provider):
        result = await provider.get_travel_time_matrix(POINTS, "walking")
        assert result.locations == POINTS
        assert result.durations[0][1] != result.durations[1][0]
        assert result.durations[0][2] is None
        assert result.metadata.graph_version == "fixture-v1"
        result.durations[0][1] = 999
        assert (await provider.get_travel_time_matrix(POINTS, "walking")).durations[0][1] == 12
        assert count == 1

    run_provider(handler, operation)


@pytest.mark.parametrize("durations", [[[0]], [[0, -1], [2, 0]], [[0, float("inf")], [2, 0]]])
def test_invalid_matrix_rejected(durations):
    async def operation(provider):
        await provider.get_travel_time_matrix(POINTS[:2], "walking")

    def handler(request):
        import json

        return httpx.Response(200, content=json.dumps({"code": "Ok", "durations": durations}))

    with pytest.raises(ApiError) as error:
        run_provider(handler, operation)
    assert error.value.code == "routing_provider_error"


@pytest.mark.parametrize(
    "code,status",
    [
        ("NoRoute", 404),
        ("NoTrips", 404),
        ("NoSegment", 404),
        ("TooBig", 422),
        ("NotImplemented", 503),
    ],
)
def test_provider_service_errors(code, status):
    with pytest.raises(ApiError) as error:
        run_provider(
            lambda r: httpx.Response(400, json={"code": code}),
            lambda p: p.get_travel_time_matrix(POINTS, "walking"),
        )
    assert error.value.status_code == status


def test_trip_maps_original_indices_and_rejects_unsupported_options():
    def handler(request):
        assert request.url.params["roundtrip"] == "true"
        return httpx.Response(
            200,
            json={
                "code": "Ok",
                "waypoints": [{"trips_index": 0, "waypoint_index": i} for i in [0, 2, 1]],
                "trips": [
                    {
                        "duration": 100,
                        "distance": 200,
                        "geometry": {"type": "LineString", "coordinates": [[69, 41], [70, 42]]},
                    }
                ],
            },
        )

    result = run_provider(handler, lambda p: p.optimize_stop_order(POINTS, "walking"))
    assert result.input_indices == [0, 2, 1]
    with pytest.raises(ApiError) as error:
        run_provider(
            lambda r: pytest.fail("must not call provider"),
            lambda p: p.optimize_stop_order(POINTS, "walking", roundtrip=False),
        )
    assert error.value.code == "unsupported_trip_options"


def test_nearest_and_limits_and_unavailable_mode():
    result = run_provider(
        lambda r: httpx.Response(
            200, json={"code": "Ok", "waypoints": [{"location": [69.2001, 41.3001], "distance": 4}]}
        ),
        lambda p: p.snap_to_road(POINTS[0], "walking"),
    )
    assert result.location.lon == 69.2001
    for points, mode, code in [
        (POINTS * 9, "walking", "routing_coordinate_limit"),
        (POINTS, "driving", "routing_unavailable"),
    ]:
        with pytest.raises(ApiError) as error:
            run_provider(
                lambda r: pytest.fail("no HTTP expected"),
                lambda p: p.get_travel_time_matrix(points, mode),
            )
        assert error.value.code == code
    with pytest.raises(ValidationError):
        GeoPoint(lat=91, lon=69)


def test_bounded_retry_and_provider_budget():
    async def run():
        count = 0

        def handler(request):
            nonlocal count
            count += 1
            if count == 1:
                return httpx.Response(503)
            return httpx.Response(200, json={"code": "Ok", "durations": [[0, 4], [5, 0]]})

        async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
            p = OSRMDirections(
                client,
                Settings(
                    osrm_walking_url="https://routing.test",
                    osrm_requests_per_minute=2,
                    osrm_cache_seconds=0,
                ),
            )
            await p.get_travel_time_matrix(POINTS[:2], "walking")
            assert count == 2
            with pytest.raises(ApiError) as error:
                await p.get_travel_time_matrix(POINTS[:2], "walking")
            assert error.value.code == "routing_capacity"

    asyncio.run(run())


def make_place(close=18):
    day = datetime.now(LOCAL_TIME).date() + timedelta(days=3)
    source = {
        "name": "fixture",
        "url": "https://example.com",
        "checked_on": str(day),
        "data_status": "published_hours",
    }
    return PlaceSummary(
        place_id=uuid4(),
        destination_id=uuid4(),
        category="museum",
        name="Museum",
        coordinates={"lat": 41.3, "lon": 69.2},
        location_source=source,
        wheelchair_accessible=None,
        accessibility_source=None,
        price_range=None,
        dishes={},
        opening_hours={
            "opens_at": "09:00",
            "closes_at": f"{close:02}:00",
            "source": source,
            "open_weekdays": [1, 2, 3, 4, 5, 6, 7],
            "valid_through": str(day),
        },
    )


def test_solver_rejects_fast_order_that_misses_museum_and_uses_asymmetric_matrix():
    places = [make_place(11), make_place(18)]
    day = places[0].opening_hours.source.checked_on
    start = datetime.combine(day, time(9), LOCAL_TIME)
    end = datetime.combine(day, time(18), LOCAL_TIME)
    matrix = TravelTimeMatrix(locations=POINTS[:2], durations=[[0, 600], [7200, 0]], metadata=META)
    assert schedule_order(places, (1, 0), matrix, 0, start, end, day, set(), None) is None
    visits = schedule_order(places, (0, 1), matrix, 0, start, end, day, set(), None)
    assert len(visits) == 2
    assert visits[1].starts_at >= visits[0].ends_at + timedelta(seconds=600, minutes=10)
    assert visits[1].travel_duration_s == 600
    matrix.durations[0][1] = None
    assert schedule_order(places, (0, 1), matrix, 0, start, end, day, set(), None) is None
    matrix.durations[0][1] = 600
    assert (
        schedule_order(
            places, (0, 1), matrix, 0, start, start + timedelta(hours=1), day, set(), None
        )
        is None
    )


def test_walking_limit_includes_return_leg():
    place = make_place()
    day = place.opening_hours.source.checked_on
    start = datetime.combine(day, time(9), LOCAL_TIME)
    matrix = TravelTimeMatrix(
        locations=POINTS[:2],
        durations=[[0, 600], [600, 0]],
        distances=[[0, 800], [900, 0]],
        metadata=META,
    )
    args = ([place], (0,), matrix, 1, start, start + timedelta(hours=8), day, set())
    assert schedule_order(*args, 1600) is None
    assert schedule_order(*args, 1700) is not None


def test_flight_unknown_stale_cancelled_never_assumed_delayed():
    status = asyncio.run(DisabledFlightStatusProvider().get_flight_status("HY101", date.today()))
    assert status.data_status == "unavailable" and status.cancelled is None
    assert status.departure_delay_seconds is None
    now = datetime.now(UTC)
    fixture = FlightStatus(
        flight_number="HY101",
        flight_date=now.date(),
        cancelled=True,
        data_status="fresh",
        updated_at=now,
    )
    assert needs_disruption_review(fixture, now)
    assert not needs_disruption_review(fixture, now + timedelta(minutes=10))
    assert not needs_disruption_review(status, now)


def test_db_planner_uses_matrix_outside_transaction(database_url):
    from sqlalchemy import delete
    from sqlalchemy.ext.asyncio import async_sessionmaker

    from samo.core.db import create_database_engine
    from samo.modules.places.models import Place
    from samo.modules.planning.generator import generate_options
    from samo.modules.planning.schemas import PlanInput
    from samo.modules.platform.catalog import DESTINATIONS
    from samo.modules.transport.intercity import IntercityDirectory

    async def run():
        engine = create_database_engine(database_url)
        sessions = async_sessionmaker(engine, expire_on_commit=False)
        places = [make_place(11), make_place(18)]
        city = DESTINATIONS[0].id
        ids = [p.place_id for p in places]
        day = places[0].opening_hours.source.checked_on
        try:
            async with sessions.begin() as db:
                for p in places:
                    source = p.location_source.model_dump(mode="json")
                    db.add(
                        Place(
                            id=p.place_id,
                            destination_id=city,
                            category="museum",
                            names={"en": p.name},
                            descriptions={"en": "Routing fixture"},
                            location="SRID=4326;POINT(69.2 41.3)",
                            identity_source=source,
                            location_source=source,
                            opening_hours=p.opening_hours.model_dump(mode="json"),
                            dishes={},
                        )
                    )
            async with sessions() as db:
                calls = []

                def handler(request):
                    assert not db.in_transaction(), "HTTP must not hold a DB transaction"
                    count = len(request.url.path.split("/")[-1].split(";"))
                    calls.append(count)
                    return httpx.Response(
                        200,
                        json={
                            "code": "Ok",
                            "durations": [
                                [0 if i == j else 900 for j in range(count)] for i in range(count)
                            ],
                        },
                    )

                async with httpx.AsyncClient(transport=httpx.MockTransport(handler)) as client:
                    settings = Settings(osrm_walking_url="https://routing.test")
                    routing = OSRMDirections(client, settings)
                    plan = PlanInput(
                        start_date=day,
                        end_date=day,
                        start_city_id=city,
                        must_visit_place_ids=ids,
                        budget={"amount": "9999999", "currency": "UZS"},
                    )
                    result = await generate_options(
                        db, IntercityDirectory(settings), uuid4(), plan, directions=routing
                    )
                    assert calls and result.items, result.warnings
                    for option in result.items:
                        visits = option.days[0].scheduled_visits
                        assert {v.place_id for v in visits} == set(ids)
                        assert visits[1].travel_duration_s == 900
                        assert visits[1].starts_at >= visits[0].ends_at + timedelta(minutes=25)
                    assert len(result.items) < 3
        finally:
            async with sessions.begin() as db:
                await db.execute(delete(Place).where(Place.id.in_(ids)))
            await engine.dispose()

    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(run())


def test_config_and_nearby_routing_contract(client):
    from test_trips import guest_credentials

    owner = guest_credentials(client)
    config = client.get("/api/v1/config").json()
    assert config["map"]["style_url"] == "https://tiles.openfreemap.org/styles/liberty"
    assert not config["map"]["offline_enabled"]
    response = client.get(
        "/api/v1/places/nearby",
        headers=owner,
        params={
            "lat": 41.32677,
            "lon": 69.23506,
            "consent_location": "true",
            "radius_m": 20000,
            "routing_profile": "walking",
        },
    )
    assert response.status_code == 200, response.text
    data = response.json()
    assert data["ranking_scope"] == "bounded_road_candidates"
    for item in data["items"]:
        assert item["travel_time_status"] == "unavailable"
        assert item["travel_duration_s"] is None and item["distance_m"] >= 0
    schema = client.get("/openapi.json").json()
    assert sum(len(v) for p, v in schema["paths"].items() if p.startswith("/api/v1/")) == 132


def test_trip_heuristic_is_checked_against_hours_and_alternative_is_found():
    from types import SimpleNamespace

    from samo.modules.planning.generator import CityCandidates
    from samo.modules.planning.local_routing import route_days
    from samo.modules.planning.schemas import PlanDay, PlanInput

    places = [make_place(11), make_place(18)]
    day = places[0].opening_hours.source.checked_on
    city = places[0].destination_id
    plan = PlanInput(
        start_date=day,
        end_date=day,
        start_city_id=city,
        must_visit_place_ids=[p.place_id for p in places],
        budget={"amount": "1000", "currency": "USD"},
    )
    input_day = PlanDay(
        date=day, destination_id=city, activities=places, overnight_stay=None, arrival_transfer=None
    )

    async def matrix(locations, mode):
        return TravelTimeMatrix(locations=locations, durations=[[0, 600], [7200, 0]], metadata=META)

    async def trip(locations, mode):
        return SimpleNamespace(input_indices=[1, 0])

    provider = SimpleNamespace(
        modes=lambda: ["walking"],
        get_travel_time_matrix=matrix,
        optimize_stop_order=trip,
        settings=SimpleNamespace(osrm_trip_ordering_enabled=True),
    )
    cities = [CityCandidates(city, day, 1, None, places, [], [])]
    result, warnings = asyncio.run(route_days([input_day], cities, plan, provider, 0))
    assert [p.place_id for p in result[0].activities] == [p.place_id for p in places]
    assert input_day.scheduled_visits == []  # Input snapshot unchanged.


def test_revision_matrix_conflict_keeps_original_snapshot_unchanged():
    from types import SimpleNamespace

    from samo.modules.planning.schemas import ScheduledVisit
    from samo.modules.trips.replan_schemas import DayRevision, ReplanResult
    from samo.modules.trips.routing_validation import validate_revision_routes
    from samo.modules.trips.schemas import TripDayView, TripStopView

    places = [make_place(), make_place()]
    day = places[0].opening_hours.source.checked_on
    start = datetime.combine(day, time(9), LOCAL_TIME)
    stops = [
        TripStopView(
            stop_id=uuid4(),
            position=i + 1,
            place=p,
            status="planned",
            status_changed_at=None,
            scheduled_visit=ScheduledVisit(
                place_id=p.place_id,
                starts_at=start + timedelta(hours=i * 2),
                ends_at=start + timedelta(hours=i * 2 + 1),
                hours_source=p.opening_hours.source,
            ),
        )
        for i, p in enumerate(places)
    ]
    before = TripDayView(
        day_id=uuid4(),
        date=day,
        destination_id=places[0].destination_id,
        stops=stops,
        overnight_stay=None,
        arrival_transfer=None,
    )
    snapshot = before.model_dump(mode="json")
    result = ReplanResult(
        day_revisions=[DayRevision(original=before, proposed=before.model_copy(deep=True))]
    )

    async def matrix(locations, mode):
        return TravelTimeMatrix(
            locations=locations, durations=[[0, 7200], [8000, 0]], metadata=META
        )

    routing = SimpleNamespace(modes=lambda: ["walking"], get_travel_time_matrix=matrix)
    plan = SimpleNamespace(
        constraints=SimpleNamespace(local_routing_mode="walking", max_daily_walking_m=None)
    )
    asyncio.run(validate_revision_routes(result, [before], plan, routing))
    assert "local_route_does_not_fit" in result.conflicts
    assert result.updated_local_travel_duration_s is None
    assert before.model_dump(mode="json") == snapshot


def test_current_position_requires_consent():
    from samo.modules.trips.replan_schemas import DelayChanges

    with pytest.raises(ValidationError):
        DelayChanges(delay_minutes=120, affected_date=date.today(), current_location=POINTS[0])
    assert (
        DelayChanges(
            delay_minutes=120,
            affected_date=date.today(),
            current_location=POINTS[0],
            consent_location=True,
        ).current_location
        == POINTS[0]
    )
