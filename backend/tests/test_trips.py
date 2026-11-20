import asyncio
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from uuid import uuid4

import psycopg
from psycopg.types.json import Jsonb

from samo.core.config import Settings
from samo.modules.places.hours import LOCAL_TIME
from samo.modules.planning.worker import run_worker

TRIPS = "/api/v1/trips"


def guest_credentials(client):
    response = client.post("/api/v1/guest-sessions")
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


def run_one(database_url):
    settings = Settings(
        database_url=database_url, transport_demo_enabled=False, rail_timetable_path=None
    )
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(run_worker(settings, once=True))


def completed_plan(client, owner, database_url):
    cities = client.get("/api/v1/destinations").json()["items"]
    payload = {
        "start_date": "2027-04-10",
        "end_date": "2027-04-13",
        "start_city_id": cities[0]["id"],
        "preferred_city_ids": [cities[1]["id"]],
        "budget": {"amount": "400.00", "currency": "USD"},
        "constraints": {"pace": "relaxed"},
    }
    request = client.post(
        "/api/v1/plan-requests", json=payload, headers={**owner, "Idempotency-Key": "preview"}
    )
    assert request.status_code == 202
    run_one(database_url)
    result = client.get(f"{request.headers['Location']}/options", headers=owner)
    assert result.status_code == 200
    return result.json()


def save_payload(plan, index=0):
    option = plan["items"][index]
    return {
        "plan_request_id": plan["request_id"],
        "option_id": option["option_id"],
        "preview_token": option["preview_token"],
        "accepted_warnings": [option["warnings"][0]],
    }


def test_trip_metadata_updates_without_replanning(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "metadata"}
    )
    assert saved.status_code == 201
    original = saved.json()
    assert original["title"] is None and original["note"] is None
    path = saved.headers["Location"]
    patch = {
        "expected_trip_version": original["version"],
        "title": "  Samarqand  ",
        "note": "Meet outside the museum.\nBring water.",
    }
    assert client.patch(path, json=patch, headers=guest_credentials(client)).status_code == 404
    assert client.patch(path, json={"expected_trip_version": 1}, headers=owner).status_code == 422
    assert client.patch(path, json={**patch, "title": " "}, headers=owner).status_code == 422

    changed = client.patch(path, json=patch, headers=owner)
    assert changed.status_code == 200 and changed.headers["Cache-Control"] == "no-store"
    trip = changed.json()
    assert trip["title"] == "Samarqand" and trip["note"] == patch["note"]
    assert trip["version"] == original["version"] + 1
    assert trip["days"] == original["days"] and trip["plan_input"] == original["plan_input"]
    assert client.get(path, headers=owner).json() == trip
    summary = client.get(TRIPS, headers=owner).json()["items"][0]
    assert summary["title"] == trip["title"] and "note" not in summary
    assert client.patch(path, json=patch, headers=owner).json()["code"] == "trip_version_conflict"
    patch["expected_trip_version"] = trip["version"]
    assert client.patch(path, json=patch, headers=owner).json() == trip

    cleared = client.patch(
        path, json={"expected_trip_version": trip["version"], "note": None}, headers=owner
    ).json()
    assert cleared["note"] is None and cleared["title"] == trip["title"]
    assert cleared["version"] == trip["version"] + 1


def test_save_trip_concurrently_and_read_owner_timeline(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    payload = save_payload(plan)
    assert client.post(TRIPS, json=payload, headers=owner).status_code == 422
    headers = {**owner, "Idempotency-Key": "save"}
    other = guest_credentials(client)
    other_headers = {**other, "Idempotency-Key": "save"}
    assert client.post(TRIPS, json=payload, headers=other_headers).status_code == 404

    token = payload["preview_token"]
    wrong_token = ("A" if token[0] != "A" else "B") + token[1:]
    forbidden = client.post(TRIPS, json={**payload, "preview_token": wrong_token}, headers=headers)
    assert forbidden.status_code == 403
    invalid = client.post(
        TRIPS, json={**payload, "accepted_warnings": ["unknown_warning"]}, headers=headers
    )
    assert invalid.json()["code"] == "unknown_plan_warning"

    def save(_):
        return client.post(TRIPS, json=payload, headers=headers)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, retry = pool.map(save, range(2))
    assert first.status_code == retry.status_code == 201
    trip = first.json()
    assert trip == retry.json()
    assert trip["version"] == 1
    assert trip["feasibility_status"] == "needs_verification"
    assert trip["accepted_warnings"] == payload["accepted_warnings"]
    assert trip["warnings"] == plan["items"][0]["warnings"]
    assert trip["budget"] == plan["items"][0]["budget"]
    assert "preview_token" not in first.text
    assert first.headers["Cache-Control"] == "no-store"
    path = first.headers["Location"]
    assert path == f"{TRIPS}/{trip['trip_id']}"
    assert client.get(path, headers=owner).json() == trip
    assert client.get(f"{path}/timeline", headers=owner).json()["days"] == trip["days"]

    for day, preview in zip(trip["days"], plan["items"][0]["days"], strict=True):
        assert day["date"] == preview["date"]
        assert day["overnight_stay"] == preview["overnight_stay"]
        assert day["arrival_transfer"] == preview["arrival_transfer"]
        assert [stop["place"] for stop in day["stops"]] == preview["activities"]
        assert [stop["position"] for stop in day["stops"]] == list(range(1, len(day["stops"]) + 1))
    assert len({day["day_id"] for day in trip["days"]}) == 4
    stop_ids = [stop["stop_id"] for day in trip["days"] for stop in day["stops"]]
    assert stop_ids and len(set(stop_ids)) == len(stop_ids)
    assert client.get(path, headers=other).status_code == 404
    assert client.get(f"{path}/timeline", headers=other).status_code == 404
    assert client.get(f"{path}/briefing", headers=other).status_code == 404
    assert client.get(f"{path}/briefing").status_code == 401
    assert client.get(TRIPS, headers=other).json()["items"] == []
    assert len(client.get(TRIPS, headers=owner).json()["items"]) == 1
    changed = client.post(TRIPS, json={**payload, "accepted_warnings": []}, headers=headers)
    assert changed.json()["code"] == "idempotency_conflict"
    duplicate = client.post(TRIPS, json=payload, headers={**owner, "Idempotency-Key": "other-key"})
    assert duplicate.json()["code"] == "plan_option_already_saved"


def test_saved_trips_survive_preview_expiry_and_delete_with_guest(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    headers = {**owner, "Idempotency-Key": "first"}
    first = client.post(TRIPS, json=save_payload(plan), headers=headers)
    second = client.post(
        TRIPS, json=save_payload(plan, 1), headers={**owner, "Idempotency-Key": "second"}
    )
    assert first.status_code == second.status_code == 201
    first_id = first.json()["trip_id"]
    second_id = second.json()["trip_id"]
    listing = client.get(TRIPS, params={"limit": 1}, headers=owner).json()
    assert listing["items"][0]["trip_id"] == listing["next_cursor"] == second_id
    last = client.get(TRIPS, params={"cursor": second_id}, headers=owner).json()
    assert last["items"][0]["trip_id"] == first_id and last["next_cursor"] is None

    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute(
            "UPDATE plan_requests SET expires_at = now() WHERE id = %s", (plan["request_id"],)
        )
        expired = client.post(
            TRIPS, json=save_payload(plan, 2), headers={**owner, "Idempotency-Key": "expired"}
        )
        assert expired.status_code == 410
        db.execute("DELETE FROM plan_requests WHERE id = %s", (plan["request_id"],))
        assert client.get(first.headers["Location"], headers=owner).json() == first.json()
        assert client.post(TRIPS, json=save_payload(plan), headers=headers).json() == first.json()
        assert client.delete("/api/v1/guest-sessions/current", headers=owner).status_code == 204
        trip = db.execute("SELECT id FROM trips WHERE id = %s", (first_id,))
        day = db.execute(
            "SELECT id FROM trip_days WHERE id = %s", (first.json()["days"][0]["day_id"],)
        )
        stop_id = first.json()["days"][0]["stops"][0]["stop_id"]
        stop = db.execute("SELECT id FROM trip_stops WHERE id = %s", (stop_id,))
        assert trip.fetchone() is day.fetchone() is stop.fetchone() is None


def test_stop_progress_requires_ownership_and_current_version(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "progress"}
    )
    other_trip = client.post(
        TRIPS, json=save_payload(plan, 1), headers={**owner, "Idempotency-Key": "other-trip"}
    )
    assert saved.status_code == other_trip.status_code == 201
    trip = saved.json()
    path = saved.headers["Location"]
    stops = [stop for day in trip["days"] for stop in day["stops"]]
    assert len(stops) >= 2
    assert all(stop["status"] == "planned" and stop["status_changed_at"] is None for stop in stops)

    stop_path = f"{path}/stops/{stops[0]['stop_id']}"
    update = {"status": "completed", "expected_trip_version": trip["version"]}
    assert client.patch(stop_path, json=update).status_code == 401
    other_guest = guest_credentials(client)
    assert client.patch(stop_path, json=update, headers=other_guest).status_code == 404
    wrong_path = f"{other_trip.headers['Location']}/stops/{stops[0]['stop_id']}"
    assert client.patch(wrong_path, json=update, headers=owner).status_code == 404
    assert client.patch(f"{path}/stops/{uuid4()}", json=update, headers=owner).status_code == 404
    assert client.patch(stop_path, json={"status": "completed"}, headers=owner).status_code == 422

    def do_update(index):
        stop_id = stops[index]["stop_id"]
        desired = "completed" if index == 0 else "skipped"
        return client.patch(
            f"{path}/stops/{stop_id}", json={**update, "status": desired}, headers=owner
        )

    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = sorted(pool.map(do_update, range(2)), key=lambda result: result.status_code)
    succeeded, rejected = responses
    assert succeeded.status_code == 200
    assert rejected.status_code == 409
    assert rejected.json()["code"] == "trip_version_conflict"
    change = succeeded.json()
    assert change["version"] == trip["version"] + 1
    winner = change["stop"]
    states = {stops[0]["stop_id"]: "completed", stops[1]["stop_id"]: "skipped"}
    assert winner["status"] == states[winner["stop_id"]]
    assert winner["status_changed_at"] == change["updated_at"]
    timeline = client.get(f"{path}/timeline", headers=owner).json()
    assert timeline["version"] == change["version"]
    latest = {stop["stop_id"]: stop for day in timeline["days"] for stop in day["stops"]}
    assert latest[winner["stop_id"]] == winner
    assert all(
        stop["status"] == "planned" for key, stop in latest.items() if key != winner["stop_id"]
    )

    winner_path = f"{path}/stops/{winner['stop_id']}"
    retry = client.patch(
        winner_path,
        json={"status": winner["status"], "expected_trip_version": change["version"]},
        headers=owner,
    )
    assert retry.json() == change
    undo = client.patch(
        winner_path,
        json={"status": "planned", "expected_trip_version": change["version"]},
        headers=owner,
    ).json()
    assert undo["stop"]["status"] == "planned"
    assert undo["version"] == change["version"] + 1

    other_id = next(stop_id for stop_id in states if stop_id != winner["stop_id"])
    reapplied = client.patch(
        f"{path}/stops/{other_id}",
        json={"status": states[other_id], "expected_trip_version": undo["version"]},
        headers=owner,
    )
    assert reapplied.json()["stop"]["status"] == states[other_id]


def test_trip_budget_replaces_settings_and_enforces_ownership_and_version(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "budget"}
    )
    assert saved.status_code == 201
    path = saved.headers["Location"]
    budget_path = f"{path}/budget"
    initial = client.get(budget_path, headers=owner)
    assert initial.status_code == 200
    assert initial.headers["Cache-Control"] == "no-store"
    budget = initial.json()
    assert budget["limit"] == {"amount": "400.00", "currency": "USD"}
    assert budget["category_caps"] == {}
    assert budget["estimated_totals"] == []
    assert budget["actual_totals"] == []
    counts = {item["category"]: item["unknown_cost_count"] for item in budget["categories"]}
    assert counts["lodging"] == 3 and counts["intercity_transport"] == 1
    assert counts["food"] is None

    payload = {
        "limit": {"amount": "800000", "currency": "UZS"},
        "category_caps": {"lodging": "500000.50", "food": "200000"},
        "expected_trip_version": budget["version"],
    }
    other = guest_credentials(client)
    assert client.get(budget_path, headers=other).status_code == 404
    assert client.put(budget_path, json=payload, headers=other).status_code == 404
    assert client.get(budget_path).status_code == 401
    invalid = {**payload, "category_caps": {"lodging": "900000"}}
    assert client.put(budget_path, json=invalid, headers=owner).status_code == 422

    changed = client.put(budget_path, json=payload, headers=owner)
    assert changed.status_code == 200
    current = changed.json()
    assert current["version"] == budget["version"] + 1
    assert current["limit"] == {"amount": "800000.00", "currency": "UZS"}
    assert current["category_caps"] == {"lodging": "500000.50", "food": "200000.00"}
    assert client.get(budget_path, headers=owner).json() == current
    assert client.put(budget_path, json=payload, headers=owner).status_code == 409
    payload["expected_trip_version"] = current["version"]
    assert client.put(budget_path, json=payload, headers=owner).json() == current
    detail = client.get(path, headers=owner).json()
    assert detail["budget_settings"]["limit"] == current["limit"]
    assert detail["budget"] == saved.json()["budget"]

    stop = detail["days"][0]["stops"][0]["stop_id"]
    stale_progress = client.patch(
        f"{path}/stops/{stop}",
        headers=owner,
        json={"status": "completed", "expected_trip_version": budget["version"]},
    )
    assert stale_progress.status_code == 409
    del payload["category_caps"]
    cleared = client.put(budget_path, json=payload, headers=owner).json()
    assert cleared["category_caps"] == {} and cleared["version"] == current["version"] + 1


def test_trip_expenses_are_private_idempotent_and_reflected_in_budget(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "save"}
    )
    assert saved.status_code == 201
    trip_path = saved.headers["Location"]
    path = f"{trip_path}/expenses"
    other = guest_credentials(client)
    payload = {
        "cost": {"amount": "65000", "currency": "UZS"},
        "category": "food",
        "spent_at": "2027-04-10T13:00:00+05:00",
        "note": "Lunch",
    }
    headers = {**owner, "Idempotency-Key": "lunch"}
    assert client.get(path, headers=other).status_code == 404
    assert client.get(path).status_code == 401
    assert (
        client.post(path, json=payload, headers={**other, "Idempotency-Key": "lunch"}).status_code
        == 404
    )
    assert client.post(path, json=payload, headers=owner).status_code == 422

    def record(_):
        return client.post(path, json=payload, headers=headers)

    with ThreadPoolExecutor(max_workers=2) as pool:
        created, retry = pool.map(record, range(2))
    assert created.status_code == retry.status_code == 201
    expense = created.json()
    assert expense == retry.json()
    assert expense["spent_at"] == "2027-04-10T08:00:00Z"
    other_money = {"amount": "12.50", "currency": "USD"}
    conflict = client.post(path, json={**payload, "cost": other_money}, headers=headers)
    assert conflict.json()["code"] == "idempotency_conflict"
    second = client.post(
        path,
        json={**payload, "cost": other_money, "category": "activities"},
        headers={**owner, "Idempotency-Key": "museum"},
    )
    assert second.status_code == 201
    page = client.get(path, params={"limit": 1}, headers=owner).json()
    assert page["items"] == [second.json()]
    page_two = client.get(path, params={"limit": 1, "cursor": page["next_cursor"]}, headers=owner)
    assert page_two.json() == {"items": [expense], "next_cursor": None}

    individual = f"{path}/{expense['expense_id']}"
    cost = {"amount": "60000.00", "currency": "UZS"}
    edit = {"expected_version": 1, "cost": cost, "note": None}
    assert client.patch(individual, json=edit, headers=other).status_code == 404
    changed = client.patch(individual, json=edit, headers=owner).json()
    assert changed["version"] == 2 and changed["note"] is None and changed["cost"] == cost
    assert client.patch(individual, json=edit, headers=owner).status_code == 409
    budget = client.get(f"{trip_path}/budget", headers=owner).json()
    assert budget["actual_totals"] == [other_money, cost]
    categories = {row["category"]: row["actual_totals"] for row in budget["categories"]}
    assert categories["food"] == [cost] and categories["activities"] == [other_money]
    assert budget["version"] == saved.json()["version"]

    assert (
        client.delete(individual, params={"expected_version": 1}, headers=owner).status_code == 409
    )
    assert (
        client.delete(individual, params={"expected_version": 2}, headers=owner).status_code == 204
    )
    late_retry = client.post(path, json=payload, headers=headers)
    assert late_retry.json()["code"] == "expense_deleted"
    assert client.get(f"{trip_path}/budget", headers=owner).json()["actual_totals"] == [other_money]


def test_trip_budget_keeps_estimates_in_original_currencies(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "priced"}
    )
    assert saved.status_code == 201
    days = saved.json()["days"]
    estimate = {
        "price": {"amount": "99.95", "currency": "USD"},
        "source": {
            "name": "Test lodging provider",
            "url": "https://example.com/lodging",
            "checked_on": "2027-04-01",
        },
    }
    transfer = days[2]["arrival_transfer"]
    transfer["option"] = {
        "option_id": str(uuid4()),
        "mode": "train",
        "service_name": "Test Train",
        "service_date": days[2]["date"],
        "legs": [
            {
                "origin_id": transfer["origin_id"],
                "destination_id": transfer["destination_id"],
                "departure_at": f"{days[2]['date']}T09:00:00+05:00",
                "arrival_at": f"{days[2]['date']}T11:00:00+05:00",
            }
        ],
        "duration_minutes": 120,
        "source": "test_timetable",
        "data_status": "published_schedule",
        "fare": {"amount": "212000.25", "currency": "UZS"},
    }
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as db:
        for day in days[:2]:
            stay = {**day["overnight_stay"], "nightly_estimate": estimate}
            db.execute(
                "UPDATE trip_days SET overnight_stay = %s WHERE id = %s",
                (Jsonb(stay), day["day_id"]),
            )
        db.execute(
            "UPDATE trip_days SET arrival_transfer = %s WHERE id = %s",
            (Jsonb(transfer), days[2]["day_id"]),
        )
    result = client.get(f"{saved.headers['Location']}/budget", headers=owner).json()
    assert result["estimated_totals"] == [
        {"amount": "199.90", "currency": "USD"},
        {"amount": "212000.25", "currency": "UZS"},
    ]
    categories = {item["category"]: item for item in result["categories"]}
    assert categories["lodging"]["unknown_cost_count"] == 1
    assert categories["intercity_transport"]["unknown_cost_count"] == 0
    assert "estimates_in_other_currencies" in result["warnings"]
    assert result["actual_totals"] == []


def trip_with_skipped_stop(client, database_url, owner):
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "trip"}
    )
    assert saved.status_code == 201
    path = saved.headers["Location"]
    first_day, second_day = saved.json()["days"][:2]
    skipped_id = first_day["stops"][0]["stop_id"]
    completed_id = second_day["stops"][0]["stop_id"]
    for expected, (stop, status) in enumerate(
        ((skipped_id, "skipped"), (completed_id, "completed")), start=1
    ):
        change = client.patch(
            f"{path}/stops/{stop}",
            json={"status": status, "expected_trip_version": expected},
            headers=owner,
        )
        assert change.status_code == 200
    return path, client.get(path, headers=owner).json(), skipped_id


def queue_replan(client, path, owner, version, *, key="preview", **fields):
    response = client.post(
        f"{path}/replans",
        json={"base_trip_version": version, **fields},
        headers={**owner, "Idempotency-Key": key},
    )
    assert response.status_code == 202
    return response


def test_skipped_stop_replan_preview_and_atomic_apply(client, database_url):
    owner = guest_credentials(client)
    path, trip, skipped = trip_with_skipped_stop(client, database_url, owner)
    queued = queue_replan(client, path, owner, trip["version"], stop_ids=[skipped])
    assert queued.json()["status"] == "queued"
    preview_path = queued.headers["Location"]
    replan_id = queued.json()["replan_id"]
    assert (
        queue_replan(client, path, owner, trip["version"], stop_ids=[skipped]).json()
        == queued.json()
    )
    assert client.get(f"/api/v1/plan-requests/{replan_id}", headers=owner).status_code == 404
    other = guest_credentials(client)
    assert client.get(preview_path, headers=other).status_code == 404
    apply_headers = {**owner, "Idempotency-Key": "apply"}
    apply_payload = {"expected_trip_version": trip["version"]}
    apply_path = f"{preview_path}/apply"
    assert client.post(apply_path, json=apply_payload, headers=apply_headers).status_code == 409
    assert (
        client.post(
            apply_path, json=apply_payload, headers={**other, "Idempotency-Key": "apply"}
        ).status_code
        == 404
    )

    run_one(database_url)
    preview = client.get(preview_path, headers=owner).json()
    assert preview["status"] == "completed" and preview["can_apply"]
    assert preview["new_trip_version_if_applied"] == trip["version"] + 1
    (change,) = preview["changes"]
    assert change["previous"]["stop_id"] == skipped
    assert change["proposed"]["position"] == change["previous"]["position"]
    assert change["proposed"]["place"]["destination_id"] == trip["days"][0]["destination_id"]
    assert change["proposed"]["place"]["place_id"] not in {
        stop["place"]["place_id"] for day in trip["days"] for stop in day["stops"]
    }
    assert client.get(path, headers=owner).json() == trip

    def apply(_):
        return client.post(apply_path, json=apply_payload, headers=apply_headers)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, retry = pool.map(apply, range(2))
    assert first.status_code == retry.status_code == 200
    assert first.json() == retry.json()
    assert first.json()["applied_trip_version"] == trip["version"] + 1
    current = client.get(path, headers=owner).json()
    assert current["version"] == first.json()["applied_trip_version"]
    assert current["days"][0]["stops"] == [change["proposed"]]
    assert current["days"][1:] == trip["days"][1:]
    assert current["days"][0]["overnight_stay"] == trip["days"][0]["overnight_stay"]
    assert client.get(preview_path, headers=owner).json()["status"] == "applied"
    duplicate = client.post(
        apply_path, json=apply_payload, headers={**owner, "Idempotency-Key": "another"}
    )
    assert duplicate.json()["code"] == "replan_already_applied"


def test_locked_or_stale_replan_cannot_overwrite_trip(client, database_url):
    owner = guest_credentials(client)
    path, trip, skipped = trip_with_skipped_stop(client, database_url, owner)
    version = trip["version"]
    locked = queue_replan(client, path, owner, version, locked_item_ids=[skipped], key="locked")
    run_one(database_url)
    locked_path = locked.headers["Location"]
    result = client.get(locked_path, headers=owner).json()
    assert result["unhandled_stop_ids"] == [skipped]
    assert not result["changes"] and not result["can_apply"]

    draft = queue_replan(client, path, owner, version)
    run_one(database_url)
    preview_path = draft.headers["Location"]
    assert client.get(preview_path, headers=owner).json()["can_apply"]
    changed = client.patch(
        f"{path}/stops/{skipped}",
        json={"status": "planned", "expected_trip_version": version},
        headers=owner,
    ).json()
    stale = client.get(preview_path, headers=owner).json()
    assert not stale["can_apply"] and "trip_version_changed" in stale["warnings"]
    rejected = client.post(
        f"{preview_path}/apply",
        json={"expected_trip_version": changed["version"]},
        headers={**owner, "Idempotency-Key": "stale"},
    )
    assert rejected.status_code == 409 and rejected.json()["code"] == "trip_version_conflict"
    assert client.get(path, headers=owner).json()["days"][0]["stops"][0] == changed["stop"]

    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as db:
        db.execute(
            "UPDATE plan_requests SET expires_at = now() WHERE id = %s",
            (draft.json()["replan_id"],),
        )
    assert client.get(preview_path, headers=owner).json()["status"] == "expired"
    assert (
        client.post(
            f"{preview_path}/apply",
            json={"expected_trip_version": changed["version"]},
            headers={**owner, "Idempotency-Key": "expired"},
        ).status_code
        == 410
    )


def test_future_destination_revision_preserves_original_until_apply(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "trip"}
    )
    assert saved.status_code == 201, saved.text
    path, trip = saved.headers["Location"], saved.json()
    destination = client.get("/api/v1/destinations").json()["items"][1]["id"]
    queued = queue_replan(
        client,
        path,
        owner,
        trip["version"],
        reason="destination_change",
        changes={"destination_ids": [destination]},
    )
    run_one(database_url)
    preview = client.get(queued.headers["Location"], headers=owner).json()
    assert preview["can_apply"], preview
    assert all(
        item["proposed"]["destination_id"] == destination for item in preview["day_revisions"]
    )
    assert client.get(path, headers=owner).json() == trip
    applied = client.post(
        queued.headers["Location"] + "/apply",
        json={"expected_trip_version": trip["version"]},
        headers={**owner, "Idempotency-Key": "apply-destination"},
    )
    assert applied.status_code == 200, applied.text
    updated = client.get(path, headers=owner).json()
    assert updated["version"] == trip["version"] + 1
    assert {day["destination_id"] for day in updated["days"]} == {destination}


def test_transport_revision_uses_published_option_and_respects_exclusion(
    client, database_url, tmp_path
):
    import json

    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        TRIPS, json=save_payload(plan), headers={**owner, "Idempotency-Key": "trip"}
    )
    assert saved.status_code == 201, saved.text
    path, trip = saved.headers["Location"], saved.json()
    arrival_day = next(day for day in trip["days"] if day["arrival_transfer"])
    existing = arrival_day["arrival_transfer"]
    assert existing["option"] is None
    date = arrival_day["date"]
    snapshot = tmp_path / "schedule.json"
    snapshot.write_text(
        json.dumps(
            {
                "source": "test-timetable",
                "source_url": "https://example.test/timetable",
                "checked_on": datetime.now(LOCAL_TIME).date().isoformat(),
                "valid_from": date,
                "valid_through": date,
                "departures": [
                    {
                        "service_number": "001",
                        "origin_id": existing["origin_id"],
                        "destination_id": existing["destination_id"],
                        "departure_at": f"{date}T07:00:00+05:00",
                        "arrival_at": f"{date}T09:00:00+05:00",
                    }
                ],
            }
        ),
        encoding="utf-8",
    )
    queued = queue_replan(
        client,
        path,
        owner,
        trip["version"],
        reason="transport_change",
        changes={"excluded_transport_modes": ["flight"], "preferred_transport_modes": ["train"]},
    )
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(
            run_worker(Settings(database_url=database_url, rail_timetable_path=snapshot), once=True)
        )
    proposal = client.get(queued.headers["Location"], headers=owner).json()
    assert proposal["can_apply"], proposal
    assert proposal["day_revisions"][0]["proposed"]["arrival_transfer"]["option"]["mode"] == "train"
    assert client.get(path, headers=owner).json() == trip
    applied = client.post(
        queued.headers["Location"] + "/apply",
        json={"expected_trip_version": trip["version"]},
        headers={**owner, "Idempotency-Key": "train"},
    )
    assert applied.status_code == 200, applied.text
    updated = client.get(path, headers=owner).json()
    assert updated["version"] == trip["version"] + 1
