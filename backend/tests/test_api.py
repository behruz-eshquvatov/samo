from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta
from uuid import uuid4
from zoneinfo import ZoneInfo

import psycopg
from psycopg.types.json import Jsonb

from samo.core.config import Settings


def bearer(credentials):
    return {"Authorization": f"Bearer {credentials['access_token']}"}


def test_platform_and_openapi(api_client):
    with api_client() as api:
        assert api.get("/health/live").json() == {"status": "ok"}
        cors_resp = api.options(
            "/health/live",
            headers={
                "Origin": "http://127.0.0.1:5173",
                "Access-Control-Request-Method": "GET",
            },
        )
        assert cors_resp.status_code == 200
        assert cors_resp.headers.get("access-control-allow-origin") == "http://127.0.0.1:5173"
        assert cors_resp.headers.get("access-control-allow-credentials") == "true"
        assert api.get("/api/v1/config").json()["features"]["trip_planning"] is False
        languages = api.get("/api/v1/languages").json()
        assert {language["code"] for language in languages["supported"]} == {"uz", "ru", "en"}
        first = api.get("/api/v1/destinations", params={"limit": 1}).json()
        second = api.get("/api/v1/destinations", params={"cursor": first["next_cursor"]}).json()
        assert [first["items"][0]["slug"], second["items"][0]["slug"]] == ["tashkent", "samarkand"]
        assert second["next_cursor"] is None
        destination = first["items"][0]
        assert api.get(f"/api/v1/destinations/{destination['id']}").json() == destination
        assert api.get(f"/api/v1/destinations/{uuid4()}").status_code == 404
        assert api.get("/api/v1/destinations", params={"cursor": str(uuid4())}).status_code == 400
        schema = api.get("/openapi.json").json()
        assert "Problem" in schema["components"]["schemas"]
        assert "FieldError" in schema["components"]["schemas"]
        assert "422" in schema["paths"]["/api/v1/onboarding"]["put"]["responses"]


def test_public_phrasebook_is_localized_and_paginates_by_category(api_client):
    path = "/api/v1/phrasebook"
    with api_client() as api:
        assert api.get("/api/v1/config").json()["features"]["phrasebook"] is True
        categories = api.get(f"{path}/categories", params={"language": "ru"}).json()
        assert categories["language"] == "ru"
        names = {item["code"]: item["name"] for item in categories["items"]}
        assert names["food"] == "Еда и кафе"
        catalog = api.get(path).json()
        ids = [phrase["phrase_id"] for phrase in catalog["items"]]
        assert catalog["version"] == categories["version"]
        assert len(ids) == len(set(ids)) and catalog["next_cursor"] is None
        assert set(names) == {phrase["category"] for phrase in catalog["items"]}
        assert all(set(phrase["texts"]) == {"uz", "ru", "en"} for phrase in catalog["items"])

        params = {"category": "food", "limit": 2}
        first = api.get(path, params=params).json()
        cursor = first["next_cursor"]
        assert cursor == first["items"][-1]["phrase_id"]
        second = api.get(path, params={**params, "cursor": cursor}).json()
        assert first["items"] + second["items"] == [
            phrase for phrase in catalog["items"] if phrase["category"] == "food"
        ]
        assert second["next_cursor"] is None
        bad_cursor = api.get(path, params={"category": "help", "cursor": cursor})
        assert bad_cursor.status_code == 400 and bad_cursor.json()["code"] == "invalid_cursor"
        assert api.get(f"{path}/categories", params={"language": "de"}).status_code == 422


def test_saved_places_are_private_and_retry_safe(client, database_url):
    path = "/api/v1/saved-places"
    owner = client.post("/api/v1/guest-sessions").json()
    headers = bearer(owner)
    other = bearer(client.post("/api/v1/guest-sessions").json())
    first, second = client.get("/api/v1/places", params={"limit": 2}).json()["items"]
    first_id, second_id = first["place_id"], second["place_id"]
    assert client.get(path).status_code == 401
    assert client.get(path, headers=headers).json() == {"items": [], "next_cursor": None}
    assert client.post(path, headers=headers, json={"place_id": str(uuid4())}).status_code == 404

    def save(_):
        return client.post(path, headers=headers, json={"place_id": first_id})

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(save, range(2)))
    assert sorted(result.status_code for result in results) == [200, 201]
    item = results[0].json()
    assert item == results[1].json() and item["place"] == first
    assert results[0].headers["Cache-Control"] == "no-store"
    assert client.get(path, headers=other).json()["items"] == []

    newest = client.post(path, headers=headers, json={"place_id": second_id})
    assert newest.status_code == 201
    page = client.get(path, params={"limit": 1, "language": "uz"}, headers=headers).json()
    localized = client.get(f"/api/v1/places/{second_id}", params={"language": "uz"}).json()
    assert page["items"][0]["place"]["name"] == localized["name"]
    assert page["next_cursor"] == second_id
    last = client.get(path, params={"limit": 1, "cursor": second_id}, headers=headers).json()
    assert last == {"items": [item], "next_cursor": None}
    invalid = client.get(path, params={"cursor": second_id}, headers=other)
    assert invalid.status_code == 400 and invalid.json()["code"] == "invalid_cursor"

    assert client.delete(f"{path}/{first_id}", headers=other).status_code == 204
    assert len(client.get(path, headers=headers).json()["items"]) == 2
    for _ in range(2):
        assert client.delete(f"{path}/{first_id}", headers=headers).status_code == 204
    assert client.get(path, headers=headers).json()["items"] == [newest.json()]

    assert client.delete("/api/v1/guest-sessions/current", headers=headers).status_code == 204
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as connection:
        count = connection.execute(
            "SELECT count(*) FROM saved_places WHERE guest_id = %s", (owner["guest_id"],)
        ).fetchone()
        assert count == (0,)


def test_guest_onboarding_and_deletion(client):
    assert client.get("/health/ready").status_code == 200
    created = client.post("/api/v1/guest-sessions")
    assert created.status_code == 201
    assert created.headers["Cache-Control"] == "no-store"
    credentials = created.json()
    headers = bearer(credentials)
    assert client.get("/api/v1/onboarding", headers=headers).json() is None
    destination = client.get("/api/v1/destinations").json()["items"][0]
    payload = {
        "language": "uz",
        "nickname": "Lena",
        "arrival_date": "2027-01-05",
        "departure_date": "2027-01-06",
        "duration_days": 2,
        "starting_destination_id": destination["id"],
        "budget": {"amount": "600.00", "currency": "USD"},
    }
    saved = client.put("/api/v1/onboarding", json=payload, headers=headers)
    assert saved.status_code == 200
    assert "nickname" not in saved.json()
    assert saved.json()["budget"]["amount"] == "600.00"
    assert client.get("/api/v1/onboarding", headers=headers).json() == saved.json()
    other_guest = client.post("/api/v1/guest-sessions").json()
    assert client.get("/api/v1/onboarding", headers=bearer(other_guest)).json() is None
    invalid = client.put(
        "/api/v1/onboarding", json={**payload, "duration_days": 3}, headers=headers
    )
    assert invalid.status_code == 422
    assert invalid.headers["content-type"] == "application/problem+json"
    assert "nickname" not in invalid.text
    assert client.delete("/api/v1/guest-sessions/current", headers=headers).status_code == 204
    assert client.get("/api/v1/onboarding", headers=headers).status_code == 401
    refresh_payload = {"refresh_token": credentials["refresh_token"]}
    assert client.post("/api/v1/guest-sessions/refresh", json=refresh_payload).status_code == 401


def test_refresh_can_only_be_used_once(client):
    original = client.post("/api/v1/guest-sessions").json()
    payload = {"refresh_token": original["refresh_token"]}

    def refresh(_):
        return client.post("/api/v1/guest-sessions/refresh", json=payload)

    with ThreadPoolExecutor(max_workers=2) as executor:
        results = list(executor.map(refresh, range(2)))

    rejected, accepted = sorted(results, key=lambda result: -result.status_code)
    assert rejected.status_code == 401
    assert accepted.status_code == 200
    rotated = accepted.json()
    assert rotated["guest_id"] == original["guest_id"]
    assert rotated["expires_at"] == original["expires_at"]
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(original)).status_code == 401
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(rotated)).status_code == 200


def test_expired_access_can_refresh_but_expired_session_cannot(client, database_url):
    original = client.post("/api/v1/guest-sessions").json()
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "UPDATE guest_sessions SET access_expires_at = now() WHERE id = %s",
            [original["guest_id"]],
        )
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(original)).status_code == 401
    refreshed = client.post(
        "/api/v1/guest-sessions/refresh", json={"refresh_token": original["refresh_token"]}
    )
    assert refreshed.status_code == 200
    with psycopg.connect(dsn) as conn:
        conn.execute(
            "UPDATE guest_sessions SET expires_at = now() WHERE id = %s", [original["guest_id"]]
        )
    rotated = refreshed.json()
    assert client.get("/api/v1/guest-sessions/current", headers=bearer(rotated)).status_code == 401
    assert (
        client.post(
            "/api/v1/guest-sessions/refresh", json={"refresh_token": rotated["refresh_token"]}
        ).status_code
        == 401
    )


def test_place_catalog_filters_and_detail(client):
    categories = client.get("/api/v1/place-categories")
    assert categories.status_code == 200
    assert {item["code"] for item in categories.json()} == {
        "landmark",
        "market",
        "museum",
        "religious_site",
        "restaurant",
    }
    tashkent, samarkand = client.get("/api/v1/destinations").json()["items"]
    assert tashkent["coverage"]["places"] and samarkand["coverage"]["places"]
    params = {"destination_id": samarkand["id"], "limit": 2}
    first = client.get("/api/v1/places", params=params).json()
    second = client.get("/api/v1/places", params={**params, "cursor": first["next_cursor"]}).json()
    assert len({item["place_id"] for item in first["items"] + second["items"]}) == 4
    assert second["next_cursor"] is None
    assert (
        client.get("/api/v1/places", params={**params, "cursor": str(uuid4())}).status_code == 400
    )

    market = client.get(
        "/api/v1/places",
        params={"destination_id": tashkent["id"], "category": "market", "language": "uz"},
    ).json()["items"][0]
    assert market["name"] == "Chorsu bozori"
    assert market["price_range"] is None
    detail = client.get(f"/api/v1/places/{market['place_id']}")
    assert detail.status_code == 200
    assert detail.json()["opening_hours"]["source"]["data_status"] == "published_hours"
    assert client.get(f"/api/v1/places/{uuid4()}").status_code == 404

    plov = client.get("/api/v1/places", params={"dish": "plov"}).json()["items"]
    assert [item["name"] for item in plov] == ["Besh Qozon"]
    assert plov[0]["dishes"]["plov"]["url"].startswith("https://visit.tashkent.uz/")
    accessible = client.get("/api/v1/places", params={"wheelchair_accessible": True}).json()[
        "items"
    ]
    assert [item["name"] for item in accessible] == ["Registan Square"]
    assert accessible[0]["accessibility_source"]["url"]
    assert client.get("/api/v1/places", params={"max_price": 30000}).status_code == 422
    budget = client.get("/api/v1/places", params={"max_price": 30000, "currency": "UZS"})
    assert budget.status_code == 200
    assert budget.json()["items"] == []


def test_nearby_requires_consent_and_orders_by_distance(client):
    endpoint = "/api/v1/places/nearby"
    position = {"lat": 41.32677, "lon": 69.23506, "radius_m": 2000}
    opt_in = {**position, "consent_location": "true"}
    assert client.get(endpoint, params=opt_in).status_code == 401
    credentials = client.post("/api/v1/guest-sessions").json()
    headers = bearer(credentials)
    assert client.get(endpoint, params=position, headers=headers).status_code == 422
    assert client.get(endpoint, params={**opt_in, "lat": 91}, headers=headers).status_code == 422
    assert (
        client.get(endpoint, params={**opt_in, "radius_m": 20001}, headers=headers).status_code
        == 422
    )

    first_response = client.get(endpoint, params={**opt_in, "limit": 1}, headers=headers)
    assert first_response.status_code == 200
    assert first_response.headers["Cache-Control"] == "no-store"
    first = first_response.json()
    assert first["items"][0]["name"] == "Chorsu Bazaar"
    assert first["items"][0]["distance_m"] == 0
    assert first["next_cursor"] is not None

    second_response = client.get(
        endpoint, params={**opt_in, "cursor": first["next_cursor"]}, headers=headers
    )
    assert second_response.status_code == 200
    second = second_response.json()
    assert [item["name"] for item in second["items"]] == ["Hazrati Imam Complex"]
    assert 1000 < second["items"][0]["distance_m"] < 2000
    assert second["next_cursor"] is None


def test_transport_uses_operator_link_without_a_timetable(client):
    cities = client.get("/api/v1/destinations").json()["items"]
    modes = client.get("/api/v1/transport/modes").json()
    assert modes["corridors"][0]["data_status"] == "operator_link"
    assert modes["directions_modes"] == []
    route = {
        "origin_id": cities[0]["id"],
        "destination_id": cities[1]["id"],
        "date": "2027-01-10",
        "mode": "train",
    }
    assert client.get("/api/v1/transport/search", params=route).status_code == 401
    headers = bearer(client.post("/api/v1/guest-sessions").json())
    search = client.get("/api/v1/transport/search", params=route, headers=headers)
    assert search.status_code == 200
    assert search.json()["status"] == "unavailable"
    assert search.json()["items"] == []
    assert search.json()["operator_links"][0]["url"] == "https://eticket.railway.uz/en/"
    missing = client.get(f"/api/v1/transport/options/{uuid4()}", headers=headers)
    assert missing.status_code == 404
    directions = client.get(
        "/api/v1/routes/directions",
        params={
            "origin_lat": 41.32677,
            "origin_lon": 69.23506,
            "destination_lat": 41.3375,
            "destination_lon": 69.2411,
        },
        headers=headers,
    )
    assert directions.status_code == 503
    assert directions.headers["Cache-Control"] == "no-store"
    assert directions.json()["code"] == "routing_unavailable"


def test_demo_transport_search_and_option_detail(database_url, api_client):
    settings = Settings(
        database_url=database_url, transport_demo_enabled=True, rail_timetable_path=None
    )
    with api_client(settings) as demo:
        cities = demo.get("/api/v1/destinations").json()["items"]
        headers = bearer(demo.post("/api/v1/guest-sessions").json())
        tomorrow = datetime.now(ZoneInfo("Asia/Tashkent")).date() + timedelta(days=1)
        params = {
            "origin_id": cities[1]["id"],
            "destination_id": cities[0]["id"],
            "date": tomorrow.isoformat(),
            "mode": "train",
            "limit": 1,
        }
        search = demo.get("/api/v1/transport/search", params=params, headers=headers)
        assert search.status_code == 200
        result = search.json()
        assert result["status"] == "illustrative"
        assert len(result["items"]) == 1
        option = result["items"][0]
        assert option["availability"] == "unknown"
        assert option["fare"] is None
        leg = option["legs"][0]
        assert leg["origin_id"] == cities[1]["id"]
        departure = datetime.fromisoformat(leg["departure_at"])
        arrival = datetime.fromisoformat(leg["arrival_at"])
        assert departure.date() == tomorrow
        assert departure.utcoffset() == timedelta(hours=5)
        assert arrival - departure == timedelta(minutes=option["duration_minutes"])
        detail = demo.get(f"/api/v1/transport/options/{option['option_id']}", headers=headers)
        assert detail.json() == option

        same_city = {**params, "destination_id": cities[1]["id"]}
        assert (
            demo.get("/api/v1/transport/search", params=same_city, headers=headers).status_code
            == 422
        )
        bus = demo.get(
            "/api/v1/transport/search", params={**params, "mode": "bus"}, headers=headers
        )
        assert bus.json()["items"] == []


def test_stays_lists_filters_and_localizes_directory(client):
    tashkent, samarkand = client.get("/api/v1/destinations").json()["items"]
    assert tashkent["coverage"]["accommodation"] and samarkand["coverage"]["accommodation"]
    endpoint = "/api/v1/stays"
    params = {"destination_id": samarkand["id"], "limit": 1}
    assert client.get(endpoint, params=params).status_code == 401
    headers = bearer(client.post("/api/v1/guest-sessions").json())
    response = client.get(endpoint, params=params, headers=headers)
    assert response.status_code == 200
    assert response.headers["Cache-Control"] == "no-store"
    page = response.json()
    second = client.get(
        endpoint, params={**params, "cursor": page["next_cursor"]}, headers=headers
    ).json()
    assert {item["name"] for item in page["items"] + second["items"]} == {
        "Hilton Samarkand Regency",
        "Jahongir Guest House",
    }
    assert second["next_cursor"] is None
    cross_city = {"destination_id": tashkent["id"], "cursor": page["next_cursor"]}
    assert client.get(endpoint, params=cross_city, headers=headers).status_code == 400

    hostel = client.get(
        endpoint,
        params={
            "destination_id": tashkent["id"],
            "kind": "hostel",
            "amenities": ["wifi", "shared_kitchen"],
            "check_in": "2027-02-01",
            "check_out": "2027-02-03",
        },
        headers=headers,
    ).json()
    assert hostel["nights"] == 2
    assert hostel["warnings"] == ["room_availability_unknown"]
    assert [item["name"] for item in hostel["items"]] == ["BeShic Hostel"]
    stay = hostel["items"][0]
    assert stay["availability"] == "unknown"
    assert stay["nightly_estimate"] is None
    stay_url = f"{endpoint}/{stay['stay_id']}"
    assert client.get(stay_url).status_code == 401
    detail = client.get(stay_url, params={"language": "uz"}, headers=headers).json()
    assert detail["language"] == "uz"
    assert "oshxonaga" in detail["description"]
    assert detail["sources"][0]["url"] == stay["website_url"]
    assert client.get(f"{endpoint}/{uuid4()}", headers=headers).status_code == 404


def test_stay_budget_validation_and_estimates(client, database_url):
    city = client.get("/api/v1/destinations").json()["items"][0]
    headers = bearer(client.post("/api/v1/guest-sessions").json())
    endpoint = "/api/v1/stays"
    base = {"destination_id": city["id"], "kind": "hostel"}
    budget = {**base, "nights": 2, "max_total_price": "400000", "currency": "UZS"}
    assert client.get(endpoint, params=budget, headers=headers).json()["items"] == []
    for invalid in (
        {**base, "check_in": "2027-02-01"},
        {**base, "check_in": "2027-02-02", "check_out": "2027-02-01"},
        {**base, "check_in": "2027-02-01", "check_out": "2027-02-02", "nights": 2},
        {**base, "max_total_price": "400000", "currency": "UZS"},
    ):
        assert client.get(endpoint, params=invalid, headers=headers).status_code == 422

    stay = client.get(endpoint, params=base, headers=headers).json()["items"][0]
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn, autocommit=True) as db:
        source = Jsonb(
            {
                "name": "Test estimate",
                "url": "https://example.com/test-rate",
                "checked_on": "2027-02-01",
            }
        )
        db.execute(
            "UPDATE stay_listings SET nightly_amount=200000, currency='UZS', price_source=%s "
            "WHERE id=%s",
            [source, stay["stay_id"]],
        )
        try:
            matching = client.get(endpoint, params=budget, headers=headers).json()["items"]
            assert [item["stay_id"] for item in matching] == [stay["stay_id"]]
            assert matching[0]["nightly_estimate"]["price"] == {
                "amount": "200000.00",
                "currency": "UZS",
            }
            for excluded in ({**budget, "nights": 3}, {**budget, "currency": "USD"}):
                assert client.get(endpoint, params=excluded, headers=headers).json()["items"] == []
        finally:
            db.execute(
                "UPDATE stay_listings SET nightly_amount=NULL, currency=NULL, price_source=NULL "
                "WHERE id=%s",
                [stay["stay_id"]],
            )
