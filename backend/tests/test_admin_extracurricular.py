"""Tests for Nursery & Primary dynamic Extracurricular Activities admin and public APIs."""

import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.models.media import Media
from app.services import media_service
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset
from tests.conftest import image_upload


class FakeCloudinaryStorage:
    """In-memory Cloudinary storage stub tracking uploads and cleanup deletions."""

    def __init__(self) -> None:
        self.uploaded: list[str] = []
        self.deleted: list[str] = []

    async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
        public_id = f"extracurricular/{uuid.uuid4()}"
        ext = filename.rsplit(".", 1)[-1] if "." in filename else "jpg"
        self.uploaded.append(public_id)
        return CloudinaryAsset(
            public_id=public_id,
            secure_url=f"https://res.cloudinary.com/test/image/upload/{public_id}.{ext}",
            format=ext,
            width=800,
            height=600,
        )

    async def delete(self, public_id: str, **_: object) -> None:
        self.deleted.append(public_id)


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_extra@example.com",
        password_hash=hash_password("extra_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


def _upload_via_api(
    client: TestClient,
    headers: dict[str, str],
    filename: str = "sample.jpg",
    alt_text: str = "Activity photo",
) -> dict:
    raw = image_upload(filename=filename, image_format="JPEG" if filename.endswith(".jpg") else "PNG").file.read()
    content_type = "image/jpeg" if filename.endswith(".jpg") else "image/png"
    response = client.post(
        "/api/media/upload",
        headers=headers,
        files={"file": (filename, raw, content_type)},
        data={"alt_text": alt_text},
    )
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.asyncio
async def test_extracurricular_end_to_end_lifecycle_and_scope_separation(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    storage = FakeCloudinaryStorage()
    monkeypatch.setattr(media_service, "CloudinaryStorage", lambda: storage)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # 0. Empty state returns zero hardcoded activities or photos for both Nursery & Primary
        for scope in ("nursery", "primary"):
            empty_pub = client.get(f"/api/public/extracurricular-activities?page_scope={scope}")
            assert empty_pub.status_code == 200
            assert empty_pub.json() == []

        # 0b. Unauthenticated admin access is rejected; invalid page_scope is 422
        assert client.get("/api/admin/extracurricular-activities?page_scope=nursery").status_code == 401
        assert (
            client.post(
                "/api/admin/extracurricular-activities",
                json={"page_scope": "nursery", "name": "Unauthorized"},
            ).status_code
            == 401
        )
        assert (
            client.get(
                "/api/public/extracurricular-activities?page_scope=higher-secondary"
            ).status_code
            == 422
        )

        # 1. Create Nursery activity via /api/media/upload (cover_photo_index chooses first photo)
        nursery_p1 = _upload_via_api(client, headers, "dance-1.jpg", "Opening Dance")
        nursery_p2 = _upload_via_api(client, headers, "dance-2.jpg", "Group Performance")

        res_n1 = client.post(
            "/api/admin/extracurricular-activities",
            headers=headers,
            json={
                "page_scope": "nursery",
                "name": "Creative Dance & Rhythm",
                "description": "Movement, music, and stage confidence.",
                "is_active": True,
                "cover_photo_index": 0,
                "photos": [
                    {"media_id": nursery_p1["id"], "alt_text": "Warmup"},
                    {"media_id": nursery_p2["id"], "alt_text": "Stage"},
                ],
            },
        )
        assert res_n1.status_code == 201, res_n1.text
        n1 = res_n1.json()
        assert n1["page_scope"] == "nursery"
        assert n1["cover_media_id"] == nursery_p1["id"]
        assert [p["alt_text"] for p in n1["photos"]] == ["Warmup", "Stage"]

        # 2. Create inactive Nursery activity -> visible in Admin, hidden on Public
        res_n_hidden = client.post(
            "/api/admin/extracurricular-activities",
            headers=headers,
            json={
                "page_scope": "nursery",
                "name": "Storytelling Circle",
                "description": "Draft activity",
                "is_active": False,
                "photos": [],
            },
        )
        assert res_n_hidden.status_code == 201
        n_hidden_id = res_n_hidden.json()["id"]

        pub_nursery = client.get("/api/public/extracurricular-activities?page_scope=nursery")
        assert pub_nursery.status_code == 200
        assert [a["id"] for a in pub_nursery.json()] == [n1["id"]]
        assert (
            client.get(
                f"/api/public/extracurricular-activities/nursery/{n_hidden_id}"
            ).status_code
            == 404
        )

        # 3. Same activity name allowed in Primary scope; cross-scope separation enforced
        primary_cover = _upload_via_api(client, headers, "robotics-cover.png", "Robotics Cover")
        res_p1 = client.post(
            "/api/admin/extracurricular-activities",
            headers=headers,
            json={
                "page_scope": "primary",
                "name": "Creative Dance & Rhythm",
                "description": "Primary stage club.",
                "is_active": True,
                "cover_media_id": primary_cover["id"],
                "photos": [],
            },
        )
        assert res_p1.status_code == 201
        p1 = res_p1.json()

        # Duplicate name within SAME scope rejected (case-insensitive)
        assert (
            client.post(
                "/api/admin/extracurricular-activities",
                headers=headers,
                json={"page_scope": "primary", "name": "creative dance & rhythm"},
            ).status_code
            == 409
        )

        # Cross-scope access must return 404 / 422
        assert (
            client.get(
                f"/api/admin/extracurricular-activities/primary/{n1['id']}",
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.get(
                f"/api/public/extracurricular-activities/primary/{n1['id']}"
            ).status_code
            == 404
        )
        assert (
            client.post(
                "/api/admin/extracurricular-activities/reorder",
                headers=headers,
                json={"page_scope": "primary", "ids": [p1["id"], n1["id"]]},
            ).status_code
            == 422
        )

        # 4. Activate Storytelling Circle and reorder Nursery activities
        assert (
            client.patch(
                f"/api/admin/extracurricular-activities/nursery/{n_hidden_id}",
                headers=headers,
                json={"is_active": True, "description": "Interactive puppet storytelling."},
            ).status_code
            == 200
        )
        res_reorder = client.post(
            "/api/admin/extracurricular-activities/reorder",
            headers=headers,
            json={"page_scope": "nursery", "ids": [n_hidden_id, n1["id"]]},
        )
        assert res_reorder.status_code == 200
        assert [a["id"] for a in res_reorder.json()] == [n_hidden_id, n1["id"]]

        pub_nursery_reordered = client.get(
            "/api/public/extracurricular-activities?page_scope=nursery"
        )
        assert [a["name"] for a in pub_nursery_reordered.json()] == [
            "Storytelling Circle",
            "Creative Dance & Rhythm",
        ]

        # 5. Media in-use guard on referenced gallery/cover media
        assert (
            client.delete(f"/api/media/{primary_cover['id']}", headers=headers).status_code
            == 409
        )

        # 6. Replace cover photo on Primary, clear cover, set cover from gallery
        primary_cover_2 = _upload_via_api(client, headers, "primary-cover-2.jpg", "New Cover")
        res_set_cover = client.put(
            f"/api/admin/extracurricular-activities/primary/{p1['id']}/cover",
            headers=headers,
            json={"cover_media_id": primary_cover_2["id"]},
        )
        assert res_set_cover.status_code == 200
        assert res_set_cover.json()["cover_media_id"] == primary_cover_2["id"]
        assert primary_cover["cloudinary_public_id"] in storage.deleted

        res_clear_cover = client.put(
            f"/api/admin/extracurricular-activities/primary/{p1['id']}/cover",
            headers=headers,
            json={"cover_media_id": None},
        )
        assert res_clear_cover.status_code == 200
        assert res_clear_cover.json()["cover_media_id"] is None
        assert primary_cover_2["cloudinary_public_id"] in storage.deleted

        # 7. Add photos, edit caption, reorder photos (two-phase swap), replace photo, delete photo
        nursery_p3 = _upload_via_api(client, headers, "dance-3.jpg", "Finale")
        res_add = client.post(
            f"/api/admin/extracurricular-activities/nursery/{n1['id']}/photos",
            headers=headers,
            json={"photos": [{"media_id": nursery_p3["id"], "alt_text": "Finale"}]},
        )
        assert res_add.status_code == 200
        photos = res_add.json()["photos"]
        assert [p["media_id"] for p in photos] == [
            nursery_p1["id"],
            nursery_p2["id"],
            nursery_p3["id"],
        ]

        # Caption edit preserves media_id
        res_cap = client.patch(
            f"/api/admin/extracurricular-activities/nursery/{n1['id']}/photos/{photos[1]['id']}",
            headers=headers,
            json={"alt_text": "Stage Updated"},
        )
        assert res_cap.status_code == 200
        assert res_cap.json()["alt_text"] == "Stage Updated"
        assert res_cap.json()["media_id"] == nursery_p2["id"]

        # Reorder photos in reverse order
        res_photo_reorder = client.post(
            f"/api/admin/extracurricular-activities/nursery/{n1['id']}/photos/reorder",
            headers=headers,
            json={"photo_ids": [photos[2]["id"], photos[1]["id"], photos[0]["id"]]},
        )
        assert res_photo_reorder.status_code == 200
        assert [p["media_id"] for p in res_photo_reorder.json()["photos"]] == [
            nursery_p3["id"],
            nursery_p2["id"],
            nursery_p1["id"],
        ]

        # Replace individual gallery photo -> cleans up old unreferenced media
        nursery_p2_rep = _upload_via_api(client, headers, "dance-2-new.jpg", "Stage New")
        res_replace_photo = client.patch(
            f"/api/admin/extracurricular-activities/nursery/{n1['id']}/photos/{photos[1]['id']}",
            headers=headers,
            json={"media_id": nursery_p2_rep["id"]},
        )
        assert res_replace_photo.status_code == 200
        assert nursery_p2["cloudinary_public_id"] in storage.deleted

        # Deleting gallery photo whose media_id is still used as activity cover keeps cover safe
        assert (
            client.delete(
                f"/api/admin/extracurricular-activities/nursery/{n1['id']}/photos/{photos[0]['id']}",
                headers=headers,
            ).status_code
            == 204
        )
        assert nursery_p1["cloudinary_public_id"] not in storage.deleted

        # 8. deletion_pending hides media from public API
        pending_media = await session.scalar(
            select(Media).where(Media.id == uuid.UUID(nursery_p3["id"]))
        )
        assert pending_media is not None
        pending_media.deletion_pending = True
        await session.commit()

        detail_after_pending = client.get(
            f"/api/public/extracurricular-activities/nursery/{n1['id']}"
        )
        assert detail_after_pending.status_code == 200
        assert [p["media_id"] for p in detail_after_pending.json()["photos"]] == [
            nursery_p2_rep["id"]
        ]

        # 9. Delete entire activity -> deletes remaining unreferenced media & disappears from public
        assert (
            client.delete(
                f"/api/admin/extracurricular-activities/nursery/{n1['id']}",
                headers=headers,
            ).status_code
            == 204
        )
        assert nursery_p2_rep["cloudinary_public_id"] in storage.deleted
        assert nursery_p1["cloudinary_public_id"] in storage.deleted
        assert (
            client.get(
                f"/api/public/extracurricular-activities/nursery/{n1['id']}"
            ).status_code
            == 404
        )
        # Primary activity remains completely untouched
        pub_primary = client.get("/api/public/extracurricular-activities?page_scope=primary")
        assert [a["id"] for a in pub_primary.json()] == [p1["id"]]
    finally:
        app.dependency_overrides.pop(get_db, None)
