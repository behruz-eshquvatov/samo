import asyncio
import json
from datetime import date
from hashlib import sha256

from samo.core.config import Settings
from samo.modules.planning.worker import run_worker
from samo.modules.platform.catalog import DESTINATIONS

TOKEN = "test-catalog-editor"
HEADERS = {"Authorization": f"Bearer {TOKEN}"}
ROOT = "/api/v1"
DESTINATION = str(DESTINATIONS[0].id)
SOURCE = {
    "name": "Fixture",
    "url": "https://example.test/source",
    "checked_on": date.today().isoformat(),
    "data_status": "verified",
}
NAMES = {"en": "Test catalog entry", "ru": "Тестовая запись", "uz": "Sinov yozuvi"}


def catalog_settings(database_url):
    return Settings(
        database_url=database_url, admin_token_hashes={"editor": sha256(TOKEN.encode()).hexdigest()}
    )


def test_editor_publishes_stations_and_tours(database_url, api_client):
    with api_client(catalog_settings(database_url)) as client:
        common = {"destination_id": DESTINATION, "names": NAMES, "source": SOURCE}
        stations = f"{ROOT}/transport/stations"
        draft = {
            **common,
            "kind": "train",
            "coordinates": {"lat": 41.32, "lon": 69.3},
            "entrance": {"lat": 41.321, "lon": 69.301},
        }
        assert client.post(f"{ROOT}/admin/transport/stations", json=draft).status_code == 401
        result = client.post(f"{ROOT}/admin/transport/stations", headers=HEADERS, json=draft)
        assert result.status_code == 201, result.text
        station = result.json()["station_id"]
        assert client.get(f"{stations}/{station}").status_code == 404
        result = client.put(
            f"{ROOT}/admin/transport/stations/{station}",
            headers=HEADERS,
            json={**draft, "published": True},
        )
        assert result.status_code == 200, result.text
        found = client.get(
            stations, params={"kind": "train", "q": "запись", "language": "ru"}
        ).json()
        assert len(found) == 1 and found[0]["station_id"] == station
        assert found[0]["entrance"] == draft["entrance"]
        assert (
            client.get(f"{ROOT}/admin/transport/stations", headers=HEADERS).json()[0]["names"]
            == NAMES
        )

        experiences = f"{ROOT}/experiences"
        tour = {
            **common,
            "descriptions": NAMES,
            "duration_minutes": 75,
            "itinerary": ["Meet at the entrance", "Visit the workshop"],
            "providers": [
                {
                    "name": "Test studio",
                    "booking_url": "https://example.test/book",
                    "checked_on": SOURCE["checked_on"],
                }
            ],
        }
        response = client.post(f"{ROOT}/admin/experiences", headers=HEADERS, json=tour)
        assert response.status_code == 201, response.text
        key = response.json()["experience_id"]
        public = f"{experiences}/{key}"
        guest = client.post(f"{ROOT}/guest-sessions").json()["access_token"]
        headers = {"Authorization": f"Bearer {guest}"}
        assert client.get(public).status_code == 401
        assert client.get(public, headers=headers).status_code == 404
        update = client.put(
            f"{ROOT}/admin/experiences/{key}", headers=HEADERS, json={**tour, "published": True}
        )
        assert update.status_code == 200, update.text
        assert client.get(public, headers=headers).json()["itinerary"] == tour["itinerary"]
        assert (
            client.get(f"{public}/providers", headers=headers).json()[0]["availability"]
            == "unknown"
        )
        assert client.get(f"{ROOT}/admin/experiences", headers=HEADERS).json()[0]["providers"]


def test_import_worker_reports_errors_and_creates_drafts(database_url, api_client):
    settings = catalog_settings(database_url)
    with api_client(settings) as client:
        uri = f"{ROOT}/admin/place-imports"
        place = {
            "destination_id": DESTINATION,
            "category": "landmark",
            "names": NAMES,
            "descriptions": NAMES,
            "coordinates": {"lat": 41.05, "lon": 69.01},
            "identity_source": SOURCE,
            "location_source": SOURCE,
        }
        headers = {
            **HEADERS,
            "Content-Type": "application/octet-stream",
            "Idempotency-Key": "editorial-import-test",
        }
        params = {"license": "Fixture license"}
        body = json.dumps([place, place, {"category": "unknown"}]).encode()
        queued = client.post(uri, headers=headers, params=params, content=body)
        assert queued.status_code == 202, queued.text
        assert (
            client.post(uri, headers=headers, params=params, content=body).json() == queued.json()
        )
        assert client.post(uri, headers=headers, params=params, content=b"[{}]").status_code == 409
        url = queued.headers["location"]
        assert client.get(url, headers=HEADERS).json()["status"] == "queued"
        with asyncio.Runner(loop_factory=asyncio.SelectorEventLoop) as runner:
            runner.run(run_worker(settings, once=True))
        result = client.get(url, headers=HEADERS).json()
        assert result["status"] == "completed", result
        assert [row["status"] for row in result["rows"]] == ["imported", "duplicate", "invalid"]
        place_id = result["rows"][0]["place_id"]
        assert result["rows"][1]["place_id"] == place_id
        assert client.get(f"{ROOT}/places/{place_id}").status_code == 404
        assert any(
            row["id"] == place_id
            for row in client.get(
                f"{ROOT}/admin/places", params={"published": False}, headers=HEADERS
            ).json()["items"]
        )
