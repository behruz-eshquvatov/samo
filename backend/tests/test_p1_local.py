from test_trips import completed_plan, guest_credentials, save_payload


def test_local_trip_edits_completion_and_delete(client, database_url):
    owner = guest_credentials(client)
    plan = completed_plan(client, owner, database_url)
    saved = client.post(
        "/api/v1/trips",
        json=save_payload(plan),
        headers={
            **owner,
            "Idempotency-Key": "p1-save",
        },
    )
    assert saved.status_code == 201, saved.text
    trip = saved.json()
    path = saved.headers["Location"]
    first = trip["days"][0]
    choices = client.get(
        "/api/v1/places", params={"destination_id": first["destination_id"]}
    ).json()["items"]
    existing = {item["place"]["place_id"] for item in first["stops"]}
    place = next(item for item in choices if item["place_id"] not in existing)
    added = client.post(
        f"{path}/stops",
        headers=owner,
        json={
            "day_id": first["day_id"],
            "place_id": place["place_id"],
            "expected_trip_version": trip["version"],
        },
    )
    assert added.status_code == 201, added.text
    version = added.json()["version"]
    new_stop = added.json()["days"][0]["stops"][-1]
    assert new_stop["place"]["place_id"] == place["place_id"]
    removed = client.delete(
        f"{path}/stops/{new_stop['stop_id']}",
        params={"expected_trip_version": version},
        headers=owner,
    )
    assert removed.status_code == 200, removed.text
    assert removed.json()["days"][0]["stops"] == first["stops"]
    assert client.get(f"{path}/budget/forecast", headers=owner).status_code == 200
    version = removed.json()["version"]
    completed = client.post(
        f"{path}/complete", headers=owner, json={"expected_trip_version": version}
    )
    assert completed.status_code == 200, completed.text
    assert client.get(f"{path}/summary", headers=owner).json() == completed.json()
    assert client.get(f"{path}/summary", headers=guest_credentials(client)).status_code == 404
    assert (
        client.delete(path, headers=owner, params={"expected_trip_version": version}).status_code
        == 409
    )
    assert (
        client.delete(
            path, headers=owner, params={"expected_trip_version": completed.json()["version"]}
        ).status_code
        == 204
    )


def test_local_catalog_and_consent_work_without_provider(client):
    owner = guest_credentials(client)
    venue = client.get("/api/v1/places").json()["items"][0]
    assert client.get(f"/api/v1/places/{venue['place_id']}/menu").status_code == 200
    assert (
        client.get(f"/api/v1/places/{venue['place_id']}/similar", headers=owner).status_code == 200
    )
    nearby = client.get(
        "/api/v1/stays/nearby",
        params={
            "lat": 41.3,
            "lon": 69.2,
            "consent_location": "true",
        },
        headers=owner,
    )
    assert nearby.status_code == 200, nearby.text
    assert (
        client.put(
            "/api/v1/consents", json={"personalization_enabled": True}, headers=owner
        ).status_code
        == 200
    )
    event = {"event_type": "place_saved", "place_id": venue["place_id"]}
    assert (
        client.post("/api/v1/recommendation-events", json=event, headers=owner).status_code == 204
    )
    assert client.put("/api/v1/consents", json={}, headers=owner).status_code == 200
    assert (
        client.post("/api/v1/recommendation-events", json=event, headers=owner).status_code == 403
    )
    assert (
        client.post(
            "/api/v1/translations/feedback",
            json={
                "source_language": "ru",
                "target_language": "uz",
                "correction": "Toshkent",
            },
            headers=owner,
        ).status_code
        == 204
    )
    assert client.get("/api/v1/notifications", headers=owner).json() == []
