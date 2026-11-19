import asyncio
import os
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from uuid import UUID

import psycopg
from sqlalchemy.ext.asyncio import async_sessionmaker

from samo.core.config import Settings
from samo.core.db import create_database_engine
from samo.modules.planning import worker
from samo.modules.planning.queue import claim_next, finish_claim
from samo.modules.planning.schemas import PlanOptions

ENDPOINT = "/api/v1/plan-requests"


def credentials(client):
    created = client.post("/api/v1/guest-sessions").json()
    return {"Authorization": f"Bearer {created['access_token']}"}


def plan_payload(client):
    cities = client.get("/api/v1/destinations").json()["items"]
    return {
        "start_date": "2027-04-01",
        "end_date": "2027-04-03",
        "start_city_id": cities[0]["id"],
        "preferred_city_ids": [cities[1]["id"]],
        "budget": {"amount": "600.00", "currency": "USD"},
        "constraints": {"excluded_place_categories": ["market"]},
    }


def run_one(database_url):
    settings = Settings(
        database_url=database_url, transport_demo_enabled=False, rail_timetable_path=None
    )
    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(worker.run_worker(settings, once=True))


def test_plan_lifecycle_is_idempotent_and_private(client, tmp_path):
    payload = plan_payload(client)
    required = client.get(
        "/api/v1/places",
        params={"destination_id": payload["start_city_id"], "category": "restaurant"},
    ).json()["items"][0]["place_id"]
    payload["must_visit_place_ids"] = [required]
    owner = credentials(client)
    assert client.post(ENDPOINT, json=payload, headers=owner).status_code == 422
    headers = {**owner, "Idempotency-Key": "trip-v1"}

    def submit(_):
        return client.post(ENDPOINT, json=payload, headers=headers)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first, second = pool.map(submit, range(2))
    assert first.status_code == second.status_code == 202
    assert first.json()["status"] == "queued"
    assert first.json()["request_id"] == second.json()["request_id"]
    path = first.headers["Location"]
    options_path = f"{path}/options"
    assert client.get(options_path, headers=owner).json()["code"] == "plan_not_ready"
    changed = client.post(ENDPOINT, json={**payload, "option_count": 2}, headers=headers)
    assert changed.status_code == 409
    other = credentials(client)
    assert client.get(path, headers=other).status_code == 404
    assert client.get(options_path, headers=other).status_code == 404

    subprocess.run(
        [sys.executable, "-m", "samo.modules.planning.worker", "--once"],
        cwd=tmp_path,
        env={
            **{
                key: value
                for key, value in os.environ.items()
                if key.upper() != "SAMO_RAIL_TIMETABLE_PATH"
            },
            "SAMO_TRANSPORT_DEMO_ENABLED": "false",
        },
        check=True,
        timeout=20,
    )
    status = client.get(path, headers=owner)
    assert status.json()["status"] == "completed"
    assert status.headers["Cache-Control"] == "no-store"
    previews = client.get(options_path, headers=owner).json()["items"]
    assert 1 <= len(previews) <= 3
    assert len({item["preview_token"] for item in previews}) == len(previews)
    for preview in previews:
        days = preview["days"]
        assert [day["date"] for day in days] == ["2027-04-01", "2027-04-02", "2027-04-03"]
        assert days[-1]["arrival_transfer"]["option"] is None
        assert days[-1]["overnight_stay"] is None
        assert all(day["overnight_stay"] for day in days[:-1])
        assert all(place["category"] != "market" for day in days for place in day["activities"])
        assert required in {place["place_id"] for day in days for place in day["activities"]}
        assert preview["feasibility_status"] == "needs_verification"
        assert preview["budget"]["estimated_subtotal"] is None
        assert preview["budget"]["unknown_intercity_legs"] == 1
        assert preview["budget"]["unknown_lodging_nights"] == 2
        assert "intercity_transport_unverified" in preview["warnings"]


def test_excluded_transport_prevents_two_city_options(client, database_url):
    owner = credentials(client)
    payload = plan_payload(client)
    payload["constraints"]["excluded_transport_modes"] = ["train", "bus", "flight", "taxi"]
    response = client.post(
        ENDPOINT, json=payload, headers={**owner, "Idempotency-Key": "excluded-modes"}
    )
    assert response.status_code == 202
    run_one(database_url)
    options = client.get(f"{response.headers['Location']}/options", headers=owner)
    assert options.json()["items"] == []
    assert options.json()["warnings"] == ["all_intercity_modes_excluded"]


def test_expired_job_is_inaccessible_and_guest_deletion_cascades(client, database_url):
    owner = credentials(client)
    response = client.post(
        ENDPOINT, json=plan_payload(client), headers={**owner, "Idempotency-Key": "expire"}
    )
    request_id = response.json()["request_id"]
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True) as db:
        db.execute("UPDATE plan_requests SET expires_at = now() WHERE id = %s", (request_id,))
        run_one(database_url)
        path = response.headers["Location"]
        assert client.get(path, headers=owner).json()["status"] == "expired"
        assert client.get(f"{path}/options", headers=owner).status_code == 410
        assert client.delete("/api/v1/guest-sessions/current", headers=owner).status_code == 204
        deleted = db.execute("SELECT id FROM plan_requests WHERE id = %s", (request_id,))
        assert deleted.fetchone() is None


def test_reclaimed_lease_rejects_stale_worker_output(client, database_url):
    owner = credentials(client)
    response = client.post(
        ENDPOINT, json=plan_payload(client), headers={**owner, "Idempotency-Key": "lease"}
    )
    request_id = UUID(response.json()["request_id"])
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)

    async def exercise_lease():
        engine = create_database_engine(database_url)
        sessions = async_sessionmaker(engine)

        async def claim():
            async with sessions.begin() as db:
                return await claim_next(db)

        try:
            old = await claim()
            assert old is not None and old.request_id == request_id
            with psycopg.connect(dsn) as db:
                db.execute(
                    "UPDATE plan_requests SET lease_expires_at = now() WHERE id = %s",
                    (request_id,),
                )
            claims = [item for item in await asyncio.gather(claim(), claim()) if item is not None]
            assert len(claims) == 1
            current = claims[0]
            assert current.attempt == 2 and current.token != old.token
            async with sessions.begin() as db:
                stale = PlanOptions(request_id=request_id, items=[], warnings=["old"])
                await finish_claim(db, old, stale)
            path = response.headers["Location"]
            assert client.get(path, headers=owner).json()["status"] == "running"
            async with sessions.begin() as db:
                fresh = PlanOptions(request_id=request_id, items=[], warnings=["new"])
                await finish_claim(db, current, fresh)
        finally:
            await engine.dispose()

    with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
        runner.run(exercise_lease())
    data = client.get(f"{response.headers['Location']}/options", headers=owner).json()
    assert data["warnings"] == ["new"]


def test_worker_retries_and_records_terminal_failure(client, database_url, monkeypatch):
    async def fail_generation(*args):
        raise RuntimeError("simulated provider outage")

    monkeypatch.setattr(worker, "generate_options", fail_generation)
    owner = credentials(client)
    response = client.post(
        ENDPOINT, json=plan_payload(client), headers={**owner, "Idempotency-Key": "retry"}
    )
    path = response.headers["Location"]
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True) as db:
        for _ in range(2):
            run_one(database_url)
            assert client.get(path, headers=owner).json()["status"] == "queued"
            db.execute(
                "UPDATE plan_requests SET available_at = now() WHERE id = %s",
                (response.json()["request_id"],),
            )
        run_one(database_url)
    progress = client.get(path, headers=owner).json()
    assert progress["status"] == "failed"
    assert progress["error_code"] == "plan_generation_failed"
    assert client.get(f"{path}/options", headers=owner).status_code == 409
