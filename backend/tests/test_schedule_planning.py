import asyncio
import json
from datetime import datetime, time, timedelta

import psycopg
from psycopg.types.json import Jsonb

from samo.core.config import Settings
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.places.import_hours import HoursUpdate, import_hours
from samo.modules.planning.worker import run_worker
from samo.modules.transport.rail import UzbekistanRailwayDirectory
from samo.modules.transport.schemas import TransportSearch
from samo.modules.transport.timetable import RAIL_CITIES, Timetable, WeeklyService, WeeklyTimetable


def test_intercity_search_and_planner_use_configured_modes(database_url, api_client, tmp_path):
    today = datetime.now(LOCAL_TIME).date()
    day = today + timedelta(days=2)
    tashkent, samarkand = map(str, RAIL_CITIES)
    source = {"source": "Test operator", "source_url": "https://example.com/schedule"}
    service = {"service_number": "TEST-1", "origin_id": tashkent, "destination_id": samarkand}
    bus = tmp_path / "bus.json"
    bus.write_text(
        json.dumps(
            {
                **source,
                "checked_on": today.isoformat(),
                "services": [
                    {
                        **service,
                        "weekdays": [day.isoweekday()],
                        "departure_time": "07:00",
                        "duration_minutes": 270,
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    flight = tmp_path / "flight.json"
    flight.write_text(
        json.dumps(
            {
                **source,
                "checked_on": today.isoformat(),
                "valid_from": day.isoformat(),
                "valid_through": day.isoformat(),
                "departures": [
                    {
                        **service,
                        "departure_at": f"{day}T07:00:00+05:00",
                        "arrival_at": f"{day}T07:50:00+05:00",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    settings = Settings(
        database_url=database_url,
        bus_weekly_timetable_path=bus,
        flight_timetable_path=flight,
        rail_timetable_path=None,
        rail_weekly_timetable_path=None,
        transport_demo_enabled=False,
    )
    with api_client(settings) as client:
        guest = client.post("/api/v1/guest-sessions").json()
        headers = {"Authorization": f"Bearer {guest['access_token']}"}
        params = {"origin_id": tashkent, "destination_id": samarkand, "date": str(day)}

        def search(**filters):
            return client.get(
                "/api/v1/transport/search", headers=headers, params={**params, **filters}
            ).json()

        result = search()
        by_mode = {item["mode"]: item for item in result["items"]}
        assert result["status"] == "ok" and set(by_mode) == {"bus", "flight"}
        assert by_mode["bus"]["option_id"] != by_mode["flight"]["option_id"]
        for mode, item in by_mode.items():
            assert search(mode=mode)["items"] == [item]
            assert item["fare"] is None and item["availability"] == "unknown"
            detail = client.get(f"/api/v1/transport/options/{item['option_id']}", headers=headers)
            assert detail.json() == item
        assert search(mode="flight", date=str(day + timedelta(days=1)))["status"] == "unavailable"
        reverse = search(mode="bus", origin_id=samarkand, destination_id=tashkent)
        assert reverse["warnings"] == ["timetable_direction_unverified"]

        payload = {
            "start_date": str(day - timedelta(days=1)),
            "end_date": str(day),
            "start_city_id": tashkent,
            "preferred_city_ids": [samarkand],
            "budget": {"amount": "400.00", "currency": "USD"},
            "constraints": {"excluded_transport_modes": ["bus", "train"]},
            "option_count": 1,
        }
        queued = client.post(
            "/api/v1/plan-requests", json=payload, headers={**headers, "Idempotency-Key": "flight"}
        )
        assert queued.status_code == 202
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(run_worker(settings, once=True))
        options = client.get(f"{queued.headers['Location']}/options", headers=headers).json()
        transfer = options["items"][0]["days"][1]["arrival_transfer"]["option"]
        assert transfer["option_id"] == by_mode["flight"]["option_id"]


def test_weekly_train_schedule_respects_weekday_overnight_and_dated_override():
    today = datetime.now(LOCAL_TIME).date()
    travel_day = today + timedelta(days=1)
    second_travel_day = travel_day + timedelta(weeks=52)
    arrival_day = second_travel_day + timedelta(days=1)
    origin, destination = RAIL_CITIES
    window = {
        "source": "Test railway",
        "source_url": "https://example.com/trains",
        "checked_on": today,
    }
    weekly = WeeklyTimetable(
        **window,
        services=[
            WeeklyService(
                service_number="TEST-712",
                origin_id=origin,
                destination_id=destination,
                weekdays={travel_day.isoweekday()},
                departure_time=time(20, 13),
                duration_minutes=384,
            ),
        ],
    )
    dated = Timetable(**window, valid_through=travel_day, valid_from=travel_day, departures=[])
    provider = UzbekistanRailwayDirectory(demo_enabled=False, timetable=dated, weekly=weekly)

    async def check_schedule():
        async def search(day):
            return await provider.search(
                TransportSearch(origin_id=origin, destination_id=destination, date=day)
            )

        assert (await search(travel_day)).status == "no_results"
        assert (await search(travel_day + timedelta(days=1))).status == "no_results"
        result = await search(second_travel_day)
        (option,) = result.items
        assert option.data_status == "recurring_schedule"
        assert option.legs[0].arrival_at == datetime.combine(arrival_day, time(2, 37), LOCAL_TIME)
        assert await provider.get_option(option.option_id) == option
        (overridden,) = weekly.options_on(travel_day)
        assert await provider.get_option(overridden.option_id) is None
        assert (await search(today - timedelta(days=1))).status == "unavailable"

    asyncio.run(check_schedule())


def test_planning_uses_reviewed_hours_and_transfer_arrival(database_url, api_client, tmp_path):
    today = datetime.now(LOCAL_TIME).date()
    start = today + timedelta(days=2)
    transfer_day = start + timedelta(days=1)
    closure = start + timedelta(days=2)
    end = start + timedelta(days=3)
    with api_client(Settings(database_url=database_url, rail_timetable_path=None)) as client:
        cities = client.get("/api/v1/destinations").json()["items"]
        tashkent, samarkand = [city["id"] for city in cities]
        params = {"destination_id": samarkand, "category": "museum"}
        museum = client.get("/api/v1/places", params=params).json()["items"][0]["place_id"]
        params["category"] = "landmark"
        landmark = client.get("/api/v1/places", params=params).json()["items"][0]["place_id"]

    timetable = tmp_path / "published.json"
    local_departure = datetime.combine(transfer_day, time(10), LOCAL_TIME)
    local_arrival = datetime.combine(transfer_day, time(12, 30), LOCAL_TIME)
    timetable.write_text(
        json.dumps(
            {
                "source": "Test operator timetable",
                "source_url": "https://example.com/test-timetable",
                "checked_on": today.isoformat(),
                "valid_from": transfer_day.isoformat(),
                "valid_through": end.isoformat(),
                "departures": [
                    {
                        "service_number": "TEST-1",
                        "origin_id": tashkent,
                        "destination_id": samarkand,
                        "departure_at": local_departure.isoformat(),
                        "arrival_at": local_arrival.isoformat(),
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    settings = Settings(database_url=database_url, rail_timetable_path=timetable)
    opening_hours = {
        "opens_at": "10:00",
        "closes_at": "17:00",
        "open_weekdays": [1, 2, 3, 4, 5, 6, 7],
        "valid_through": end.isoformat(),
        "source": {
            "name": "Test venue",
            "url": "https://example.com/test-hours",
            "checked_on": today.isoformat(),
            "data_status": "published_hours",
        },
    }
    reviewed_museum = HoursUpdate.model_validate(
        {"place_id": museum, "opening_hours": opening_hours}
    )
    reviewed_landmark = HoursUpdate.model_validate(
        {
            "place_id": landmark,
            "opening_hours": {
                **opening_hours,
                "closed_dates": [
                    transfer_day.isoformat(),
                    closure.isoformat(),
                ],
            },
        }
    )
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True) as db:
        originals = db.execute(
            "SELECT id, opening_hours FROM places WHERE id IN (%s, %s)", (museum, landmark)
        ).fetchall()
        try:
            with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
                runner.run(import_hours(settings, [reviewed_museum, reviewed_landmark]))
                with api_client(settings) as client:
                    closed = client.get(
                        f"/api/v1/places/{landmark}/hours", params={"date": closure.isoformat()}
                    ).json()
                    assert closed["status"] == "published_closed"
                    unknown = client.get(
                        f"/api/v1/places/{landmark}/hours",
                        params={"date": (end + timedelta(days=1)).isoformat()},
                    ).json()
                    assert unknown["status"] == "unknown"
                    guest = client.post("/api/v1/guest-sessions").json()
                    headers = {"Authorization": f"Bearer {guest['access_token']}"}
                    search = {"origin_id": tashkent, "destination_id": samarkand}
                    outside_coverage = client.get(
                        "/api/v1/transport/search",
                        headers=headers,
                        params={**search, "date": start.isoformat()},
                    ).json()
                    assert outside_coverage["status"] == "unavailable"
                    assert outside_coverage["warnings"] == ["timetable_outside_reviewed_dates"]
                    result = client.get(
                        "/api/v1/transport/search",
                        headers=headers,
                        params={**search, "date": transfer_day.isoformat()},
                    ).json()
                    assert result["items"][0]["data_status"] == "published_schedule"
                    assert result["items"][0]["availability"] == "unknown"
                    payload = {
                        "start_date": start.isoformat(),
                        "end_date": end.isoformat(),
                        "start_city_id": tashkent,
                        "preferred_city_ids": [samarkand],
                        "must_visit_place_ids": [museum, landmark],
                        "budget": {"amount": "400.00", "currency": "USD"},
                        "constraints": {"pace": "relaxed"},
                        "option_count": 1,
                    }
                    job = client.post(
                        "/api/v1/plan-requests",
                        json=payload,
                        headers={**headers, "Idempotency-Key": "schedules"},
                    )
                    assert job.status_code == 202
                    runner.run(run_worker(settings, once=True))
                    options = client.get(f"{job.headers['Location']}/options", headers=headers)
                    assert options.status_code == 200
                    plan = options.json()["items"][0]
                    transfer = plan["days"][1]
                    assert transfer["date"] == transfer_day.isoformat()
                    assert (
                        transfer["arrival_transfer"]["option"]["option_id"]
                        == result["items"][0]["option_id"]
                    )
                    (visit,) = transfer["scheduled_visits"]
                    assert visit["place_id"] == museum
                    assert datetime.fromisoformat(visit["starts_at"]) == local_arrival + timedelta(
                        hours=1
                    )
                    assert plan["days"][2]["scheduled_visits"] == []
                    assert plan["days"][3]["scheduled_visits"][0]["place_id"] == landmark

                    save = {
                        "plan_request_id": job.json()["request_id"],
                        "option_id": plan["option_id"],
                        "preview_token": plan["preview_token"],
                    }
                    save_headers = {**headers, "Idempotency-Key": "save"}
                    changed = reviewed_museum.model_copy(
                        update={
                            "opening_hours": reviewed_museum.opening_hours.model_copy(
                                update={"closed_dates": [transfer_day]}
                            )
                        }
                    )
                    runner.run(import_hours(settings, [changed]))
                    blocked = client.post("/api/v1/trips", json=save, headers=save_headers)
                    assert (
                        blocked.status_code == 409
                        and blocked.json()["code"] == "plan_hours_changed"
                    )
                    runner.run(import_hours(settings, [reviewed_museum]))
                    saved = client.post("/api/v1/trips", json=save, headers=save_headers)
                    assert saved.status_code == 201
                    timeline = client.get(f"{saved.headers['Location']}/timeline", headers=headers)
                    assert timeline.json()["days"][1]["stops"][0]["scheduled_visit"] == visit
        finally:
            for identifier, hours in originals:
                db.execute(
                    "UPDATE places SET opening_hours = %s WHERE id = %s",
                    (Jsonb(hours) if hours is not None else None, identifier),
                )
