import json
from hashlib import sha256
from types import SimpleNamespace
from uuid import uuid4

import httpx
import psycopg
import pytest

from samo.core.config import Settings
from samo.modules.guests.router import require_read_only_guest
from samo.modules.language import router as language_routes
from samo.modules.language.provider import LanguageProvider

P0_ROUTES = {
    ("get", "/api/v1/recommendations"),
    ("get", "/api/v1/guides/nearby"),
    ("get", "/api/v1/guides/{guide_id}"),
    ("post", "/api/v1/admin/places"),
    ("post", "/api/v1/admin/guides"),
    ("post", "/api/v1/assistant/messages"),
    ("post", "/api/v1/translations/turns"),
}


def test_p0_routes_and_access(api_client):
    with api_client() as client:
        schema = client.get("/openapi.json").json()
        for method, path in P0_ROUTES:
            assert method in schema["paths"][path]
        assert client.get("/api/v1/recommendations").status_code == 401
        assert (
            client.get(
                "/api/v1/guides/nearby",
                params={"lat": 41, "lon": 69, "consent_location": "true"},
            ).status_code
            == 401
        )
        for path in (
            "/admin/places",
            "/admin/guides",
            "/assistant/messages",
            "/translations/turns",
        ):
            assert client.post(f"/api/v1{path}", json={}).status_code == 401


@pytest.mark.parametrize(
    ("translated", "expected_status"),
    [("Это стоит 250 000 сум?", 200), ("Это стоит 350 000 сум?", 502)],
)
def test_translation_validates_numeric_spans(api_client, translated, expected_status):
    settings = Settings(
        language_provider_url="https://text.example.test/v1/chat/completions",
        language_provider_key="mock-key",
        language_provider_model="mock-model",
    )

    def provider_response(request):
        assert request.headers["Authorization"] == "Bearer mock-key"
        payload = json.loads(request.content)
        assert payload["model"] == "mock-model"
        assert json.loads(payload["messages"][-1]["content"])["text"] == "Is it 250 000 som?"
        content = json.dumps({"translated_text": translated, "uncertainty_flags": []})
        return httpx.Response(200, json={"choices": [{"message": {"content": content}}]})

    with api_client(settings) as client:
        client.app.dependency_overrides[require_read_only_guest] = lambda: SimpleNamespace()
        http = httpx.AsyncClient(transport=httpx.MockTransport(provider_response))
        client.portal.call(client.app.state.language_provider.client.aclose)
        client.app.state.language_provider = LanguageProvider(http, settings)
        try:
            response = client.post(
                "/api/v1/translations/turns",
                json={
                    "source_language": "en",
                    "target_language": "ru",
                    "text": "Is it 250 000 som?",
                },
            )
        finally:
            client.portal.call(http.aclose)
        assert response.status_code == expected_status
        assert response.headers["Cache-Control"] == "no-store"
        if expected_status == 200:
            assert response.json()["numeric_spans"] == ["250 000"]
        else:
            assert response.json()["code"] == "translation_numeric_mismatch"


def test_assistant_dispatches_only_typed_catalog_search(api_client, monkeypatch):
    guest = SimpleNamespace()
    candidate_id = uuid4()

    async def classify(instruction, data, output):
        assert data == {"text": "Find plov in Samarkand", "language": "en"}
        return output(intent="discover_places", dish="plov", destination_slug="samarkand")

    async def search(filters, db, principal):
        assert principal is guest
        assert filters.dish == "plov"
        assert str(filters.destination_id) == "22222222-2222-4222-8222-222222222222"
        candidate = {
            "place_id": candidate_id,
            "destination_id": filters.destination_id,
            "category": "restaurant",
            "name": "Catalog fixture",
            "coordinates": {"lat": 39.65, "lon": 66.96},
            "location_source": {
                "name": "Fixture catalog",
                "url": "https://example.test/place",
                "checked_on": "2026-01-01",
                "data_status": "verified",
            },
            "wheelchair_accessible": None,
            "accessibility_source": None,
            "price_range": None,
            "dishes": {},
            "reasons": ["matches_dish"],
        }
        return SimpleNamespace(items=[language_routes.RecommendedPlace.model_validate(candidate)])

    monkeypatch.setattr(language_routes, "recommend", search)
    with api_client() as client:
        client.app.dependency_overrides[require_read_only_guest] = lambda: guest
        monkeypatch.setattr(client.app.state.language_provider, "complete", classify)
        response = client.post(
            "/api/v1/assistant/messages", json={"text": "Find plov in Samarkand"}
        )
        assert response.status_code == 200, response.text
        assert response.json()["actions"] == [{"type": "open_place", "place_id": str(candidate_id)}]


def test_staff_publish_guides_and_guest_find_them(database_url, api_client):
    token = "test-staff-api-token"
    settings = Settings(
        database_url=database_url,
        admin_token_hashes={"reviewer": sha256(token.encode()).hexdigest()},
    )
    headers = {"Authorization": f"Bearer {token}"}
    source = {
        "name": "Fixture source",
        "url": "https://example.test/source",
        "checked_on": "2026-01-01",
        "data_status": "verified",
    }
    localized = {"en": "Fixture EN", "ru": "Fixture RU", "uz": "Fixture UZ"}
    with api_client(settings) as client:
        created = client.post(
            "/api/v1/admin/places",
            headers=headers,
            json={
                "destination_id": "11111111-1111-4111-8111-111111111111",
                "category": "landmark",
                "names": localized,
                "descriptions": localized,
                "coordinates": {"lat": 41.3, "lon": 69.2},
                "identity_source": source,
                "location_source": source,
            },
        )
        assert created.status_code == 201, created.text
        guide_payload = {
            "place_id": created.json()["place_id"],
            "titles": localized,
            "stories": localized,
            "sources": [source],
        }
        guest = client.post("/api/v1/guest-sessions").json()["access_token"]
        authorization = {"Authorization": f"Bearer {guest}"}
        assert (
            client.post(
                "/api/v1/admin/guides", headers=authorization, json=guide_payload
            ).status_code
            == 401
        )
        missing_place = client.post(
            "/api/v1/admin/guides",
            headers=headers,
            json={**guide_payload, "place_id": str(uuid4())},
        )
        assert missing_place.status_code == 404
        posted = client.post("/api/v1/admin/guides", headers=headers, json=guide_payload)
        assert posted.status_code == 201, posted.text
        found = client.get(
            "/api/v1/guides/nearby",
            params={"lat": 41.3, "lon": 69.2, "consent_location": "true", "language": "ru"},
            headers=authorization,
        )
        assert found.status_code == 200, found.text
        assert found.json()["items"][0]["guide_id"] == posted.json()["guide_id"]
        assert found.json()["items"][0]["title"] == localized["ru"]
        story = client.get(posted.headers["Location"], params={"language": "uz"})
        assert story.json()["story"] == localized["uz"]
        suggestions = client.get("/api/v1/recommendations", headers=authorization)
        assert suggestions.status_code == 200, suggestions.text
        revision = client.patch(
            posted.headers["Location"].replace("/guides/", "/admin/guides/"),
            headers=headers,
            json={"expected_version": 1, "published": False},
        )
        assert revision.status_code == 200, revision.text
        assert revision.json()["version"] == 2
        assert client.get(posted.headers["Location"]).status_code == 404
        stale = client.patch(
            posted.headers["Location"].replace("/guides/", "/admin/guides/"),
            headers=headers,
            json={"expected_version": 1, "published": True},
        )
        assert stale.status_code == 409
        with psycopg.connect(
            database_url.replace("postgresql+psycopg://", "postgresql://", 1)
        ) as db:
            stored = db.execute(
                "SELECT version, staff_id, previous FROM content_revisions "
                "WHERE resource_type = 'guide' AND resource_id = %s",
                (posted.json()["guide_id"],),
            ).fetchone()
            assert stored[:2] == (1, "reviewer")
            assert stored[2]["published"] is True
            assert stored[2]["stories"] == localized
