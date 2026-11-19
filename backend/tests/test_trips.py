import asyncio
from concurrent.futures import ThreadPoolExecutor
from uuid import uuid4

import psycopg

from samo.core.config import Settings
from samo.modules.planning.worker import run_worker

TRIPS = "/api/v1/trips"


def guest_credentials(client):
    response = client.post("/api/v1/guest-sessions")
    assert response.status_code == 201
    return {"Authorization": f"Bearer {response.json()['access_token']}"}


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
    settings = Settings(database_url=database_url, transport_demo_enabled=False)
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(run_worker(settings, once=True))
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
