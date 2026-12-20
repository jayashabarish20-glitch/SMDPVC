"""Tests for dynamic Higher Secondary Clubs admin and public APIs."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.models.content import Club, ClubPhoto
from app.models.media import Media
from app.services import clubs_service, media_service
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset
from app.services.media_service import MediaInUseError, delete_media
from tests.conftest import image_upload


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_clubs@example.com",
        password_hash=hash_password("clubs_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


async def _make_media(
    session: AsyncSession,
    name: str,
    *,
    deletion_pending: bool = False,
) -> Media:
    media = Media(
        cloudinary_public_id=f"test/clubs/{name}",
        image_url=f"https://res.cloudinary.com/test/image/upload/clubs/{name}.jpg",
        original_filename=f"{name}.jpg",
        file_format="jpg",
        file_size=1024,
        width=1200,
        height=800,
        alt_text=name,
        resource_type="image",
        deletion_pending=deletion_pending,
    )
    session.add(media)
    await session.commit()
    await session.refresh(media)
    return media


def test_all_clubs_admin_routes_require_admin_dependency() -> None:
    from fastapi.routing import APIRoute
    from app.dependencies import require_admin
    from app.routers.admin_clubs import router as admin_clubs_router

    assert len(admin_clubs_router.routes) > 0
    for route in admin_clubs_router.routes:
        assert isinstance(route, APIRoute)
        assert any(
            dependency.call is require_admin
            for dependency in route.dependant.dependencies
        ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_clubs_end_to_end_lifecycle_with_isolation_and_cloudinary_cleanup(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    uploaded_ids: list[str] = []
    deleted_ids: list[str] = []

    class FakeCloudinaryStorage:
        async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
            pid = f"school/clubs/{len(uploaded_ids) + 1}-{filename}"
            uploaded_ids.append(pid)
            return CloudinaryAsset(
                public_id=pid,
                secure_url=f"https://res.cloudinary.com/demo/image/upload/{pid}.jpg",
                format="jpg",
                width=4,
                height=3,
            )

        async def delete(self, public_id: str, **_: object) -> None:
            deleted_ids.append(public_id)

    fake_storage = FakeCloudinaryStorage()
    monkeypatch.setattr(media_service, "CloudinaryStorage", lambda: fake_storage)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer ${token}".replace("$", "")}
        client = TestClient(app)

        # 0. Empty state returns no hardcoded clubs
        empty_pub = client.get("/api/public/clubs")
        assert empty_pub.status_code == 200
        assert empty_pub.json() == []

        # 0b. Unauthenticated admin access rejected
        assert client.get("/api/admin/clubs").status_code == 401
        assert (
            client.post(
                "/api/admin/clubs",
                json={"name": "Unauthorized", "media_id": "00000000-0000-0000-0000-000000000001"},
            ).status_code
            == 401
        )

        # 1. Upload images through /api/media/upload HTTP endpoint (and media_service)
        import io
        from PIL import Image

        def _img_bytes(color: str) -> bytes:
            buf = io.BytesIO()
            Image.new("RGB", (6, 4), color=color).save(buf, format="JPEG")
            return buf.getvalue()

        up_res = client.post(
            "/api/media/upload",
            files={"file": ("c1_cover.jpg", _img_bytes("red"), "image/jpeg")},
            data={"alt_text": "Club 1 cover"},
            headers=headers,
        )
        assert up_res.status_code == 201
        c1_cover_id = clubs_service.UUID(up_res.json()["id"])
        c1_cover_pid = up_res.json()["cloudinary_public_id"]

        c1_p1 = await media_service.upload_media(session, image_upload("c1_p1.jpg"), storage=fake_storage)
        c1_p1_id, c1_p1_pid = c1_p1.id, c1_p1.cloudinary_public_id
        c1_p2 = await media_service.upload_media(session, image_upload("c1_p2.jpg"), storage=fake_storage)
        c1_p2_id, c1_p2_pid = c1_p2.id, c1_p2.cloudinary_public_id
        c1_p3 = await media_service.upload_media(session, image_upload("c1_p3.jpg"), storage=fake_storage)
        c1_p3_id = c1_p3.id
        c1_new_cover = await media_service.upload_media(session, image_upload("c1_new_cover.jpg"), storage=fake_storage)
        c1_new_cover_id = c1_new_cover.id
        c1_p2_replacement = await media_service.upload_media(session, image_upload("c1_p2_rep.jpg"), storage=fake_storage)
        c1_p2_replacement_id = c1_p2_replacement.id

        c2_cover = await media_service.upload_media(session, image_upload("c2_cover.jpg"), storage=fake_storage)
        c2_cover_id, c2_cover_pid = c2_cover.id, c2_cover.cloudinary_public_id
        c2_p1 = await media_service.upload_media(session, image_upload("c2_p1.jpg"), storage=fake_storage)
        c2_p1_id, c2_p1_pid = c2_p1.id, c2_p1.cloudinary_public_id

        # Missing cover photo fails validation (422)
        bad_create = client.post(
            "/api/admin/clubs",
            json={"name": "No Cover Club"},
            headers=headers,
        )
        assert bad_create.status_code == 422

        # 2. Create Club 1 with cover photo and 2 gallery photos
        res_c1 = client.post(
            "/api/admin/clubs",
            json={
                "name": "Science Club",
                "description": "Experiments and robotics.",
                "display_order": 0,
                "media_id": str(c1_cover_id),
                "photos": [
                    {"media_id": str(c1_p1_id), "alt_text": "Lab Session"},
                    {"media_id": str(c1_p2_id), "alt_text": "Robot Demo"},
                ],
            },
            headers=headers,
        )
        assert res_c1.status_code == 201
        club1 = res_c1.json()
        club1_id = club1["id"]
        assert club1["name"] == "Science Club"
        assert club1["media"]["id"] == str(c1_cover_id)
        assert [p["alt_text"] for p in club1["photos"]] == ["Lab Session", "Robot Demo"]

        # 3. Create Club 2 with cover photo and 1 gallery photo
        res_c2 = client.post(
            "/api/admin/clubs",
            json={
                "name": "Eco Club",
                "description": "Campus greenery.",
                "display_order": 1,
                "media_id": str(c2_cover_id),
                "photos": [{"media_id": str(c2_p1_id), "alt_text": "Tree Planting"}],
            },
            headers=headers,
        )
        assert res_c2.status_code == 201
        club2 = res_c2.json()
        club2_id = club2["id"]

        # Verify media reference protection refuses deleting in-use cover or gallery media
        with pytest.raises(MediaInUseError):
            await delete_media(session, c1_cover_id, storage=fake_storage)
        with pytest.raises(MediaInUseError):
            await delete_media(session, c1_p1_id, storage=fake_storage)

        # 4. Verify public API returns both clubs with strictly separated photos
        pub_list = client.get("/api/public/clubs").json()
        assert [c["name"] for c in pub_list] == ["Science Club", "Eco Club"]
        assert len(pub_list[0]["photos"]) == 2
        assert len(pub_list[1]["photos"]) == 1

        pub_c1 = client.get(f"/api/public/clubs/{club1_id}").json()
        pub_c2 = client.get(f"/api/public/clubs/{club2_id}").json()
        assert {p["media_id"] for p in pub_c1["photos"]} == {str(c1_p1_id), str(c1_p2_id)}
        assert {p["media_id"] for p in pub_c2["photos"]} == {str(c2_p1_id)}

        # Cross-club isolation: cannot modify or delete Club 2 photo via Club 1 URL
        c2_photo_id = pub_c2["photos"][0]["id"]
        assert (
            client.delete(
                f"/api/admin/clubs/{club1_id}/photos/{c2_photo_id}",
                headers=headers,
            ).status_code
            == 404
        )
        assert (
            client.post(
                f"/api/admin/clubs/{club1_id}/photos/reorder",
                json={"photo_ids": [c2_photo_id]},
                headers=headers,
            ).status_code
            == 422
        )

        # 5. Edit Club 1 name, description, and replace cover photo
        res_edit_c1 = client.patch(
            f"/api/admin/clubs/{club1_id}",
            json={
                "name": "Science & Innovation Club",
                "description": "Updated STEM and robotics activities.",
                "media_id": str(c1_new_cover_id),
            },
            headers=headers,
        )
        assert res_edit_c1.status_code == 200
        edited_c1 = res_edit_c1.json()
        assert edited_c1["name"] == "Science & Innovation Club"
        assert edited_c1["description"] == "Updated STEM and robotics activities."
        assert edited_c1["media"]["id"] == str(c1_new_cover_id)
        # Old cover asset cleaned up from Cloudinary & Media table
        assert c1_cover_pid in deleted_ids
        assert await session.get(Media, c1_cover_id) is None

        # 6. Add more gallery photos to Club 1
        res_add_p3 = client.post(
            f"/api/admin/clubs/{club1_id}/photos",
            json={"photos": [{"media_id": str(c1_p3_id), "alt_text": "Science Fair"}]},
            headers=headers,
        )
        assert res_add_p3.status_code == 200
        c1_photos = res_add_p3.json()["photos"]
        assert len(c1_photos) == 3

        # 7. Replace individual gallery photo (c1_p2 -> c1_p2_replacement) and edit caption
        p2_id = c1_photos[1]["id"]
        res_rep_photo = client.patch(
            f"/api/admin/clubs/{club1_id}/photos/{p2_id}",
            json={"media_id": str(c1_p2_replacement_id), "alt_text": "AI Rover Demo"},
            headers=headers,
        )
        assert res_rep_photo.status_code == 200
        assert res_rep_photo.json()["media"]["id"] == str(c1_p2_replacement_id)
        assert res_rep_photo.json()["alt_text"] == "AI Rover Demo"
        assert c1_p2_pid in deleted_ids
        assert await session.get(Media, c1_p2_id) is None

        # 8. Reorder Club 1 gallery photos (reverse order)
        reordered_photo_ids = [c1_photos[2]["id"], c1_photos[1]["id"], c1_photos[0]["id"]]
        res_reorder_photos = client.post(
            f"/api/admin/clubs/{club1_id}/photos/reorder",
            json={"photo_ids": reordered_photo_ids},
            headers=headers,
        )
        assert res_reorder_photos.status_code == 200
        assert [p["id"] for p in res_reorder_photos.json()["photos"]] == reordered_photo_ids

        # 9. Delete individual gallery photo (c1_p1)
        p1_id = c1_photos[0]["id"]
        res_del_photo = client.delete(
            f"/api/admin/clubs/{club1_id}/photos/{p1_id}",
            headers=headers,
        )
        assert res_del_photo.status_code == 204
        assert c1_p1_pid in deleted_ids
        assert await session.get(Media, c1_p1_id) is None

        # Verify public detail reflects photo deletion and reordering
        pub_c1_after = client.get(f"/api/public/clubs/{club1_id}").json()
        assert [p["id"] for p in pub_c1_after["photos"]] == [c1_photos[2]["id"], c1_photos[1]["id"]]

        # 10. Reorder clubs (Eco Club first, Science & Innovation Club second)
        res_reorder_clubs = client.post(
            "/api/admin/clubs/reorder",
            json={"ids": [club2_id, club1_id]},
            headers=headers,
        )
        assert res_reorder_clubs.status_code == 200
        pub_reordered = client.get("/api/public/clubs").json()
        assert [c["name"] for c in pub_reordered] == ["Eco Club", "Science & Innovation Club"]

        # 11. Delete Club 2 -> cascades its ClubPhoto and removes both cover & gallery media
        res_del_c2 = client.delete(f"/api/admin/clubs/{club2_id}", headers=headers)
        assert res_del_c2.status_code == 204
        assert c2_cover_pid in deleted_ids
        assert c2_p1_pid in deleted_ids
        assert await session.get(Media, c2_cover_id) is None
        assert await session.get(Media, c2_p1_id) is None

        assert client.get(f"/api/public/clubs/{club2_id}").status_code == 404
        pub_final = client.get("/api/public/clubs").json()
        assert [c["name"] for c in pub_final] == ["Science & Innovation Club"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_public_clubs_hides_inactive_clubs_and_deletion_pending_media(
    session: AsyncSession,
    admin_user: AdminUser,
) -> None:
    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        cover = await _make_media(session, "club-cover")
        visible_photo = await _make_media(session, "club-visible")
        pending_photo = await _make_media(session, "club-pending", deletion_pending=True)

        created = client.post(
            "/api/admin/clubs",
            json={
                "name": "Active Club",
                "media_id": str(cover.id),
                "photos": [{"media_id": str(visible_photo.id)}],
            },
            headers=headers,
        ).json()

        # Attach pending photo directly in DB
        session.add(
            ClubPhoto(
                club_id=clubs_service.UUID(created["id"]),
                media_id=pending_photo.id,
                display_order=99,
            )
        )
        # Create an inactive club
        inactive_cover = await _make_media(session, "inactive-cover")
        inactive_res = client.post(
            "/api/admin/clubs",
            json={
                "name": "Draft Club",
                "is_active": False,
                "media_id": str(inactive_cover.id),
            },
            headers=headers,
        )
        assert inactive_res.status_code == 201
        inactive_id = inactive_res.json()["id"]
        await session.commit()

        pub_list = client.get("/api/public/clubs").json()
        assert [c["name"] for c in pub_list] == ["Active Club"]
        assert [p["media_id"] for p in pub_list[0]["photos"]] == [str(visible_photo.id)]
        assert client.get(f"/api/public/clubs/{inactive_id}").status_code == 404
    finally:
        app.dependency_overrides.clear()
