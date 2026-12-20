"""Tests for dynamic Infrastructure (Classes & Laboratories) admin and public APIs."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.models.media import Media
from app.services import infrastructure_service
from app.services.auth_service import create_access_token, hash_password


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_infra@example.com",
        password_hash=hash_password("infra_pass_123"),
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
        cloudinary_public_id=f"test/infra/{name}",
        image_url=f"https://res.cloudinary.com/test/image/upload/infra/{name}.jpg",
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


@pytest.mark.asyncio
async def test_infrastructure_end_to_end_lifecycle(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    deleted_media_ids: list[str] = []

    async def fake_delete_media(db_session: AsyncSession, media_id) -> None:
        media = await db_session.scalar(select(Media).where(Media.id == media_id))
        if media is not None:
            deleted_media_ids.append(str(media.id))
            await db_session.delete(media)
            await db_session.commit()

    monkeypatch.setattr(infrastructure_service, "delete_media", fake_delete_media)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # 0. Empty state returns no hardcoded photos or labs
        empty_pub = client.get("/api/public/infrastructure")
        assert empty_pub.status_code == 200
        assert empty_pub.json() == {
            "classes": {"id": None, "title": "Classes", "description": "", "photos": []},
            "laboratories": [],
        }

        # 0b. Unauthenticated admin mutations are rejected
        assert client.get("/api/admin/infrastructure").status_code == 401
        assert (
            client.post(
                "/api/admin/infrastructure/laboratories",
                json={"name": "Unauthorized Lab"},
            ).status_code
            == 401
        )

        # 1. Configure Classes heading and attach multiple classroom photos
        res_cls_cfg = client.put(
            "/api/admin/infrastructure/classes",
            json={
                "title": "Higher Secondary Classes",
                "description": "Bright and spacious smart classrooms.",
            },
            headers=headers,
        )
        assert res_cls_cfg.status_code == 200
        assert res_cls_cfg.json()["title"] == "Higher Secondary Classes"

        cls_media_1 = await _make_media(session, "class-room-1")
        cls_media_2 = await _make_media(session, "class-room-2")
        res_cls_photos = client.post(
            "/api/admin/infrastructure/classes/photos",
            json={
                "photos": [
                    {"media_id": str(cls_media_1.id), "alt_text": "Room 101"},
                    {"media_id": str(cls_media_2.id), "alt_text": "Room 102"},
                ]
            },
            headers=headers,
        )
        assert res_cls_photos.status_code == 200
        cls_photos = res_cls_photos.json()["photos"]
        assert len(cls_photos) == 2
        assert [p["alt_text"] for p in cls_photos] == ["Room 101", "Room 102"]

        # Reorder classroom photos
        res_cls_reorder = client.post(
            "/api/admin/infrastructure/classes/photos/reorder",
            json={"photo_ids": [cls_photos[1]["id"], cls_photos[0]["id"]]},
            headers=headers,
        )
        assert res_cls_reorder.status_code == 200
        assert [p["id"] for p in res_cls_reorder.json()["photos"]] == [
            cls_photos[1]["id"],
            cls_photos[0]["id"],
        ]

        # Edit individual photo caption
        res_photo_patch = client.patch(
            f"/api/admin/infrastructure/photos/{cls_photos[0]['id']}",
            json={"alt_text": "Updated Room 101"},
            headers=headers,
        )
        assert res_photo_patch.status_code == 200
        assert res_photo_patch.json()["alt_text"] == "Updated Room 101"

        # 2. Create Physics Laboratory and upload multiple photos
        res_phys = client.post(
            "/api/admin/infrastructure/laboratories",
            json={"name": "Physics Laboratory", "description": "Optics and mechanics equipment"},
            headers=headers,
        )
        assert res_phys.status_code == 201
        phys_id = res_phys.json()["id"]

        # Duplicate lab name rejected
        dup_res = client.post(
            "/api/admin/infrastructure/laboratories",
            json={"name": "physics laboratory"},
            headers=headers,
        )
        assert dup_res.status_code == 409

        lab_media_1 = await _make_media(session, "physics-1")
        lab_media_2 = await _make_media(session, "physics-2")
        res_lab_photos = client.post(
            f"/api/admin/infrastructure/laboratories/{phys_id}/photos",
            json={
                "photos": [
                    {"media_id": str(lab_media_1.id), "alt_text": "Optical Bench"},
                    {"media_id": str(lab_media_2.id), "alt_text": "Circuit Lab"},
                ]
            },
            headers=headers,
        )
        assert res_lab_photos.status_code == 200
        phys_photos = res_lab_photos.json()["photos"]
        assert len(phys_photos) == 2

        # 3. Create second laboratory & edit first laboratory name
        res_chem = client.post(
            "/api/admin/infrastructure/laboratories",
            json={"name": "Chemistry Laboratory"},
            headers=headers,
        )
        assert res_chem.status_code == 201
        chem_id = res_chem.json()["id"]
        chem_media = await _make_media(session, "chem-1")
        assert (
            client.post(
                f"/api/admin/infrastructure/laboratories/{chem_id}/photos",
                json={"photos": [{"media_id": str(chem_media.id)}]},
                headers=headers,
            ).status_code
            == 200
        )

        res_rename = client.patch(
            f"/api/admin/infrastructure/laboratories/{phys_id}",
            json={"name": "Senior Physics Laboratory"},
            headers=headers,
        )
        assert res_rename.status_code == 200
        assert res_rename.json()["name"] == "Senior Physics Laboratory"

        # 4. Verify public API returns updated Classes and Laboratories
        pub = client.get("/api/public/infrastructure").json()
        assert pub["classes"]["title"] == "Higher Secondary Classes"
        assert len(pub["classes"]["photos"]) == 2
        assert [lab["name"] for lab in pub["laboratories"]] == [
            "Senior Physics Laboratory",
            "Chemistry Laboratory",
        ]
        assert len(pub["laboratories"][0]["photos"]) == 2

        # 5. Delete an individual photo and verify public removal + media cleanup
        deleted_photo_id = phys_photos[0]["id"]
        res_del_photo = client.delete(
            f"/api/admin/infrastructure/photos/{deleted_photo_id}",
            headers=headers,
        )
        assert res_del_photo.status_code == 204
        assert str(lab_media_1.id) in deleted_media_ids

        pub_after_photo_del = client.get("/api/public/infrastructure").json()
        assert len(pub_after_photo_del["laboratories"][0]["photos"]) == 1
        assert pub_after_photo_del["laboratories"][0]["photos"][0]["id"] == phys_photos[1]["id"]

        # 6. Delete a laboratory and verify its photos disappear publicly + media cleanup
        res_del_lab = client.delete(
            f"/api/admin/infrastructure/laboratories/{phys_id}",
            headers=headers,
        )
        assert res_del_lab.status_code == 204
        assert str(lab_media_2.id) in deleted_media_ids

        pub_after_lab_del = client.get("/api/public/infrastructure").json()
        assert [lab["name"] for lab in pub_after_lab_del["laboratories"]] == [
            "Chemistry Laboratory"
        ]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_public_infrastructure_hides_deletion_pending_media(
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

        visible_media = await _make_media(session, "visible-cls")
        pending_media = await _make_media(session, "pending-cls", deletion_pending=True)

        assert (
            client.post(
                "/api/admin/infrastructure/classes/photos",
                json={"photos": [{"media_id": str(visible_media.id)}]},
                headers=headers,
            ).status_code
            == 200
        )

        # Directly link pending media in DB to simulate in-flight cleanup
        from app.models.content import GalleryCollection, GalleryImage

        col = await session.scalar(
            select(GalleryCollection).where(
                GalleryCollection.collection_key == infrastructure_service.CLASSES_COLLECTION_KEY
            )
        )
        assert col is not None
        session.add(
            GalleryImage(
                collection_id=col.id,
                media_id=pending_media.id,
                display_order=99,
            )
        )
        await session.commit()

        pub = client.get("/api/public/infrastructure").json()
        assert [p["media_id"] for p in pub["classes"]["photos"]] == [str(visible_media.id)]
    finally:
        app.dependency_overrides.clear()


def test_all_infrastructure_admin_routes_require_admin_dependency() -> None:
    from fastapi.routing import APIRoute
    from app.dependencies import require_admin
    from app.routers.admin_infrastructure import router as admin_infrastructure_router

    assert len(admin_infrastructure_router.routes) > 0
    for route in admin_infrastructure_router.routes:
        assert isinstance(route, APIRoute)
        assert any(
            dependency.call is require_admin
            for dependency in route.dependant.dependencies
        ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_infrastructure_with_media_upload_and_cloudinary_cleanup(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    from app.services import media_service
    from app.services.cloudinary_service import CloudinaryAsset
    from tests.conftest import image_upload

    uploaded_ids: list[str] = []
    deleted_ids: list[str] = []

    class FakeCloudinaryStorage:
        async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
            pid = f"school/infra/{len(uploaded_ids) + 1}-{filename}"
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
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # Upload two files via /api/media/upload
        m1 = await media_service.upload_media(session, image_upload("lab1.jpg"), storage=fake_storage)
        m2 = await media_service.upload_media(session, image_upload("lab2.jpg"), storage=fake_storage)

        lab = client.post(
            "/api/admin/infrastructure/laboratories",
            json={"name": "Biology Laboratory"},
            headers=headers,
        ).json()

        attach = client.post(
            f"/api/admin/infrastructure/laboratories/{lab['id']}/photos",
            json={"photos": [{"media_id": str(m1.id)}, {"media_id": str(m2.id)}]},
            headers=headers,
        )
        assert attach.status_code == 200
        assert len(attach.json()["photos"]) == 2

        # Delete lab -> cascades GalleryImage & deletes both Media rows + Cloudinary assets
        del_lab = client.delete(
            f"/api/admin/infrastructure/laboratories/{lab['id']}",
            headers=headers,
        )
        assert del_lab.status_code == 204
        assert set(deleted_ids) == set(uploaded_ids)
        assert await session.scalar(select(Media)) is None

        # Verify public reflects deletion
        pub = client.get("/api/public/infrastructure").json()
        assert pub["laboratories"] == []
    finally:
        app.dependency_overrides.clear()
