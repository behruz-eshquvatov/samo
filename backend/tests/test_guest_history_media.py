from datetime import date
from hashlib import sha256
from io import BytesIO
from zipfile import ZipFile

import psycopg
from test_trips import guest_credentials

from samo.core.config import Settings
from samo.modules.platform.catalog import DESTINATIONS

PREFIX = "/api/v1"


def test_conversations_require_opt_in_and_are_owner_only(client):
    owner, other = guest_credentials(client), guest_credentials(client)
    messages = f"{PREFIX}/assistant/messages"
    chats = f"{PREFIX}/assistant/conversations"

    async def classify(_instruction, _data, output):
        return output(intent="clarify")

    client.app.state.language_provider.complete = classify
    reply = client.post(messages, headers=owner, json={"text": "private"})
    assert reply.status_code == 200 and reply.json()["conversation_id"] is None
    assert client.get(chats, headers=owner).json() == []
    response = client.post(
        messages,
        headers=owner,
        json={"text": "Где поесть?", "language": "ru", "save_history": True},
    )
    assert response.status_code == 200, response.text
    conversation_id = response.json()["conversation_id"]
    path = f"{chats}/{conversation_id}"
    payload = {"text": "А в Самарканде?", "conversation_id": conversation_id}
    assert client.post(messages, headers=owner, json=payload).status_code == 422
    assert (
        client.post(messages, headers=other, json={**payload, "save_history": True}).status_code
        == 404
    )
    assert (
        client.post(messages, headers=owner, json={**payload, "save_history": True}).status_code
        == 200
    )
    assert client.get(path, headers=other).status_code == 404
    assert client.delete(path, headers=other).status_code == 404
    detail = client.get(path, headers=owner)
    assert detail.headers["Cache-Control"] == "no-store"
    assert [turn["user_text"] for turn in detail.json()["turns"]] == [
        "Где поесть?",
        "А в Самарканде?",
    ]
    assert client.delete(path, headers=owner).status_code == 204
    assert client.get(chats, headers=owner).json() == []


def test_push_registration_is_idempotent_and_tokens_stay_private(client):
    owner, other = guest_credentials(client), guest_credentials(client)
    path = f"{PREFIX}/devices"
    payload = {
        "platform": "android",
        "provider": "expo",
        "push_token": "fixture-registration-token",
    }
    first = client.post(path, headers=owner, json=payload)
    assert first.status_code == 200, first.text
    assert payload["push_token"] not in first.text
    device_id = first.json()["device_id"]
    again = client.post(path, headers=owner, json={**payload, "app_version": "1.2"})
    assert again.json()["device_id"] == device_id
    assert again.json()["app_version"] == "1.2"
    assert client.delete(f"{path}/{device_id}", headers=other).status_code == 204
    assert client.post(path, headers=other, json=payload).status_code == 409
    assert client.delete(f"{path}/{device_id}", headers=owner).status_code == 204
    assert client.post(path, headers=other, json=payload).status_code == 200


def test_push_token_can_move_from_an_expired_session(client, database_url):
    owner, other = guest_credentials(client), guest_credentials(client)
    path = f"{PREFIX}/devices"
    payload = {"platform": "ios", "provider": "expo", "push_token": "fixture-expired-token"}
    first = client.post(path, headers=owner, json=payload).json()["device_id"]
    dsn = database_url.replace("postgresql+psycopg://", "postgresql://", 1)
    with psycopg.connect(dsn) as connection:
        connection.execute(
            "UPDATE guest_sessions SET expires_at = now() - interval '1 second' "
            "WHERE id = (SELECT guest_id FROM push_devices WHERE id = %s)",
            (first,),
        )
    result = client.post(path, headers=other, json=payload)
    assert result.status_code == 200, result.text
    assert result.json()["device_id"] != first


def test_staff_uploads_and_guests_download_verified_bytes(database_url, api_client):
    token = "test-content-staff"
    settings = Settings(
        database_url=database_url,
        admin_token_hashes={"editor": sha256(token.encode()).hexdigest()},
        media_upload_max_bytes=1024,
    )
    zip_buffer = BytesIO()
    with ZipFile(zip_buffer, "w") as archive:
        archive.writestr("places.json", "[]")
    content = zip_buffer.getvalue()
    with api_client(settings) as client:
        guest = guest_credentials(client)
        staff = {"Authorization": f"Bearer {token}"}
        upload = {**staff, "Content-Type": "application/octet-stream"}
        pack_path = f"{PREFIX}/admin/offline/packs"
        params = {"destination_id": str(DESTINATIONS[0].id), "version": "test-media.1"}
        assert (
            client.post(pack_path, headers=guest, content=content, params=params).status_code == 401
        )
        assert (
            client.post(pack_path, headers=upload, content=b"x" * 1025, params=params).status_code
            == 413
        )
        assert (
            client.post(pack_path, headers=upload, content=b"invalid", params=params).status_code
            == 422
        )
        created = client.post(pack_path, headers=upload, content=content, params=params)
        assert created.status_code == 201, created.text
        pack = created.json()
        assert (
            client.post(pack_path, headers=upload, content=content, params=params).status_code
            == 409
        )
        manifest = f"{PREFIX}/offline/packs/{pack['pack_id']}/manifest"
        assert client.get(manifest).status_code == 401
        assert client.get(manifest, headers=guest).json() == pack
        assert any(
            row["pack_id"] == pack["pack_id"]
            for row in client.get(f"{PREFIX}/offline/packs").json()
        )
        artifact = pack["files"][0]
        assert artifact["sha256"] == sha256(content).hexdigest()
        assert client.get(artifact["download_url"], headers=guest).content == content
        partial = client.get(artifact["download_url"], headers={**guest, "Range": "bytes=1-4"})
        assert partial.status_code == 206 and partial.content == content[1:5]

        place = client.get(f"{PREFIX}/places").json()["items"][0]
        localized = {lang: "Test narration" for lang in ("en", "ru", "uz")}
        guide = client.post(
            f"{PREFIX}/admin/guides",
            headers=staff,
            json={
                "place_id": place["place_id"],
                "titles": localized,
                "stories": localized,
                "sources": [
                    {
                        "name": "Fixture",
                        "url": "https://example.test",
                        "checked_on": date.today().isoformat(),
                        "data_status": "verified",
                    }
                ],
            },
        )
        assert guide.status_code == 201, guide.text
        guide_id = guide.json()["guide_id"]
        audio_path = f"{PREFIX}/guides/{guide_id}/audio"
        admin_audio = f"{PREFIX}/admin/guides/{guide_id}/audio/ru"
        assert client.get(audio_path, headers=guest, params={"language": "ru"}).status_code == 404
        audio = b"ID3" + b"\x00" * 10
        added = client.put(admin_audio, headers=upload, params={"format": "mp3"}, content=audio)
        assert added.status_code == 200, added.text
        audio_url = added.json()["download_url"]
        assert client.get(audio_url).status_code == 401
        assert (
            client.get(audio_path, headers=guest, params={"language": "ru"}).json() == added.json()
        )
        downloaded = client.get(audio_url, headers=guest)
        assert downloaded.content == audio and downloaded.headers["Content-Type"] == "audio/mpeg"
        assert (
            client.patch(
                f"{PREFIX}/admin/guides/{guide_id}",
                headers=staff,
                json={"expected_version": 1, "published": False},
            ).status_code
            == 200
        )
        assert client.get(audio_url, headers=guest).status_code == 404
        assert (
            client.delete(f"{PREFIX}/admin/media/{artifact['asset_id']}", headers=staff).status_code
            == 204
        )
        assert client.get(manifest, headers=guest).status_code == 404


def test_swagger_documents_binary_uploads_and_staff_credentials(api_client):
    with api_client() as client:
        assert client.get("/docs").status_code == 200
        paths = client.get("/openapi.json").json()["paths"]
    for path, method in (
        ("/admin/guides/{guide_id}/audio/{language}", "put"),
        ("/admin/offline/packs", "post"),
    ):
        operation = paths[f"{PREFIX}{path}"][method]
        schema = operation["requestBody"]["content"]["application/octet-stream"]["schema"]
        assert schema == {"type": "string", "format": "binary"}
        assert {"StaffBearer": []} in operation["security"]
