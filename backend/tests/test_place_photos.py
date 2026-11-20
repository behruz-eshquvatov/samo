from datetime import date
from hashlib import sha256
from io import BytesIO
from uuid import uuid4

from PIL import Image

from samo.core.config import Settings
from samo.modules.platform.catalog import DESTINATIONS


def test_staff_manages_place_gallery_and_public_access(database_url, api_client):
    token = "photo-editor-test"
    settings = Settings(
        database_url=database_url,
        admin_token_hashes={"photo_editor": sha256(token.encode()).hexdigest()},
    )
    staff = {"Authorization": f"Bearer {token}"}
    upload = {**staff, "Content-Type": "application/octet-stream"}
    image_bytes = BytesIO()
    with Image.new("RGB", (8, 6), "blue") as image:
        image.save(image_bytes, format="PNG")
    image = image_bytes.getvalue()
    with api_client(settings) as client:
        source = {
            "name": "Test",
            "url": "https://example.test/test",
            "checked_on": date.today().isoformat(),
            "data_status": "verified",
        }
        localized = dict.fromkeys(("en", "ru", "uz"), "Photo gallery fixture")
        created = client.post(
            "/api/v1/admin/places",
            headers=staff,
            json={
                "destination_id": str(DESTINATIONS[0].id),
                "category": "landmark",
                "names": localized,
                "descriptions": localized,
                "coordinates": {"lat": 41.3, "lon": 69.2},
                "identity_source": source,
                "location_source": source,
            },
        )
        assert created.status_code == 201, created.text
        place_id = created.json()["place_id"]
        admin_place = f"/api/v1/admin/places/{place_id}"
        editor = f"{admin_place}/photos"
        public = f"/api/v1/places/{place_id}/photos"
        assert client.get(public).json() == []
        metadata = {
            "author": "Test photographer",
            "license": "Permission on file",
            "caption": "Gate",
        }
        assert client.post(editor, content=image, params=metadata).status_code == 401
        assert (
            client.post(editor, headers=upload, content=b"fake", params=metadata).status_code == 422
        )
        assert (
            client.post(
                editor, headers=upload, content=image, params={**metadata, "license": "  "}
            ).status_code
            == 422
        )
        first = client.post(editor, headers=upload, content=image, params=metadata)
        second = client.post(editor, headers=upload, content=image, params=metadata)
        assert first.status_code == second.status_code == 201, (first.text, second.text)
        first, second = first.json(), second.json()
        assert (first["is_cover"], second["is_cover"]) == (True, False)
        assert (first["width"], first["height"]) == (8, 6)
        updated = client.put(
            f"{editor}/{second['photo_id']}",
            headers=staff,
            json={**metadata, "caption": "Main entrance", "make_cover": True},
        )
        assert updated.status_code == 200, updated.text
        listing = client.get(public).json()
        assert [p["photo_id"] for p in listing] == [second["photo_id"], first["photo_id"]]
        assert [p["is_cover"] for p in listing] == [True, False]
        assert (
            listing[0]["caption"] == "Main entrance" and listing[0]["author"] == metadata["author"]
        )
        downloaded = client.get(listing[0]["url"])
        assert downloaded.content == image and downloaded.headers["Content-Type"] == "image/png"
        assert client.get(listing[0]["url"].replace(place_id, str(uuid4()))).status_code == 404

        assert (
            client.patch(
                admin_place,
                headers=staff,
                json={
                    "expected_version": 1,
                    "published": False,
                },
            ).status_code
            == 200
        )
        assert client.get(public).status_code == 404
        assert client.get(second["url"]).status_code == 404
        assert client.get(second["url"], headers=staff).content == image
        assert len(client.get(editor, headers=staff).json()) == 2
        assert client.delete(f"{editor}/{second['photo_id']}", headers=staff).status_code == 204
        assert client.get(editor, headers=staff).json()[0]["is_cover"]
        assert client.get(second["url"], headers=staff).status_code == 404

        paths = client.get("/openapi.json").json()["paths"]
        operation = paths["/api/v1/admin/places/{place_id}/photos"]["post"]
        assert {"StaffBearer": []} in operation["security"]
        assert operation["requestBody"]["content"]["application/octet-stream"]["schema"] == {
            "type": "string",
            "format": "binary",
        }
