"""Test admin and public image gallery endpoints."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession
from uuid import UUID

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.models.media import Media
from app.services.auth_service import create_access_token, hash_password


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    """Create a test admin user."""
    user = AdminUser(
        email="admin_gallery@example.com",
        password_hash=hash_password("admin_pass"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


@pytest.fixture
async def test_media(session: AsyncSession) -> Media:
    """Create a test media file."""
    media = Media(
        cloudinary_public_id="test/gallery-photo",
        image_url="https://res.cloudinary.com/test/image/upload/gallery-photo.jpg",
        original_filename="gallery-photo.jpg",
        file_format="jpg",
        file_size=2048,
        width=1200,
        height=800,
        alt_text="Campus Annual Day",
        resource_type="image",
    )
    session.add(media)
    await session.commit()
    await session.refresh(media)
    return media


@pytest.mark.asyncio
async def test_gallery_crud_lifecycle(
    session: AsyncSession,
    admin_user: AdminUser,
    test_media: Media,
) -> None:
    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # 1. Create first gallery item
        res1 = client.post(
            "/api/admin/gallery",
            json={
                "title": "Annual Science Exhibition",
                "description": "Students presenting innovative STEM models.",
                "is_active": True,
                "media_id": str(test_media.id),
            },
            headers=headers,
        )
        assert res1.status_code == 201
        data1 = res1.json()
        item1_id = data1["id"]
        assert data1["title"] == "Annual Science Exhibition"
        assert data1["media"]["id"] == str(test_media.id)

        # 2. Create second item (inactive)
        res2 = client.post(
            "/api/admin/gallery",
            json={
                "title": "Sports Day March Past",
                "description": "Houses marching in unity.",
                "is_active": False,
            },
            headers=headers,
        )
        assert res2.status_code == 201
        data2 = res2.json()
        item2_id = data2["id"]
        assert data2["is_active"] is False

        # 3. Admin list shows both
        res_list = client.get("/api/admin/gallery", headers=headers)
        assert res_list.status_code == 200
        admin_items = res_list.json()
        assert len(admin_items) >= 2

        # 4. Public endpoint only returns active items
        res_pub = client.get("/api/public/gallery")
        assert res_pub.status_code == 200
        pub_items = res_pub.json()
        pub_ids = [item["id"] for item in pub_items]
        assert item1_id in pub_ids
        assert item2_id not in pub_ids

        # 5. Patch: activate item 2 and update title
        res_patch = client.patch(
            f"/api/admin/gallery/{item2_id}",
            json={"title": "Grand Sports Meet", "is_active": True},
            headers=headers,
        )
        assert res_patch.status_code == 200
        assert res_patch.json()["title"] == "Grand Sports Meet"
        assert res_patch.json()["is_active"] is True

        # Now public endpoint shows both
        res_pub2 = client.get("/api/public/gallery")
        pub_ids2 = [item["id"] for item in res_pub2.json()]
        assert item2_id in pub_ids2

        # 6. Reorder
        res_reorder = client.post(
            "/api/admin/gallery/reorder",
            json={"ids": [item2_id, item1_id]},
            headers=headers,
        )
        assert res_reorder.status_code == 200
        reordered = res_reorder.json()
        assert reordered[0]["id"] == item2_id

        # 7. Delete item 1
        res_del = client.delete(f"/api/admin/gallery/{item1_id}", headers=headers)
        assert res_del.status_code == 204

        # Verify deletion
        res_get_del = client.get(f"/api/admin/gallery/{item1_id}", headers=headers)
        assert res_get_del.status_code == 404
    finally:
        app.dependency_overrides.clear()
