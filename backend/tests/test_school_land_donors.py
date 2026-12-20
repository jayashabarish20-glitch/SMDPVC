"""Tests for dynamic School Land Donors admin and public APIs."""

import io
from pathlib import Path
from uuid import UUID

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.database import get_db
from app.dependencies import require_admin
from app.main import app
from app.models import Base
from app.models.admin import AdminUser
from app.models.content import SchoolLandDonor
from app.models.media import Media
from app.routers.admin_school_land_donors import router as admin_donors_router
from app.services import media_service
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset
from app.services.media_service import MediaInUseError, delete_media


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_donors@example.com",
        password_hash=hash_password("donors_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


def _img_bytes(width: int = 160, height: int = 90, color: str = "navy") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buf, format="JPEG")
    return buf.getvalue()


def test_all_donor_admin_routes_require_admin_dependency() -> None:
    assert len(admin_donors_router.routes) > 0
    for route in admin_donors_router.routes:
        assert isinstance(route, APIRoute)
        assert any(
            dependency.call is require_admin
            for dependency in route.dependant.dependencies
        ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_school_land_donors_full_lifecycle_and_cloudinary_cleanup(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    uploaded_ids: list[str] = []
    deleted_ids: list[str] = []

    class FakeCloudinaryStorage:
        async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
            pid = f"school/land-donors/{len(uploaded_ids) + 1}-{filename}"
            uploaded_ids.append(pid)
            return CloudinaryAsset(
                public_id=pid,
                secure_url=f"https://res.cloudinary.com/demo/image/upload/{pid}.jpg",
                format="jpg",
                width=1600,
                height=900,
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

        # 0. Public empty state returns no hardcoded donors
        pub_empty = client.get("/api/public/school-land-donors")
        assert pub_empty.status_code == 200
        assert pub_empty.json() == []
        assert pub_empty.headers.get("cache-control") == "no-store"

        # 1. Unauthenticated access rejected on all admin routes
        assert client.get("/api/admin/school-land-donors").status_code == 401
        assert (
            client.post(
                "/api/admin/school-land-donors",
                json={"donor_name": "Unauth", "donor_details": "Details"},
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/admin/school-land-donors/reorder",
                json={"ids": ["00000000-0000-0000-0000-000000000001"]},
            ).status_code
            == 401
        )

        # 2. Validation rejects blank donor_name / donor_details / negative display_order
        assert (
            client.post(
                "/api/admin/school-land-donors",
                json={"donor_name": "   ", "donor_details": "Valid details"},
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/school-land-donors",
                json={"donor_name": "Valid Name", "donor_details": "   "},
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/school-land-donors",
                json={
                    "donor_name": "Valid Name",
                    "donor_details": "Valid details",
                    "display_order": -1,
                },
                headers=headers,
            ).status_code
            == 422
        )

        # 3. Upload horizontal photo 1 via /api/media/upload
        up1 = client.post(
            "/api/media/upload",
            files={"file": ("donor1.jpg", _img_bytes(160, 90, "blue"), "image/jpeg")},
            data={"alt_text": "Donor 1"},
            headers=headers,
        )
        assert up1.status_code == 201
        media1_id = up1.json()["id"]
        media1_pid = up1.json()["cloudinary_public_id"]

        # Create donor 1 with multiple paragraphs
        details1 = "First paragraph describing the family's gift.\n\nSecond paragraph with line 1.\nSecond paragraph line 2."
        create1 = client.post(
            "/api/admin/school-land-donors",
            json={
                "donor_name": "Sri S. Natarajan",
                "donor_details": details1,
                "display_order": 0,
                "is_active": True,
                "media_id": media1_id,
            },
            headers=headers,
        )
        assert create1.status_code == 201
        donor1 = create1.json()
        assert donor1["donor_name"] == "Sri S. Natarajan"
        assert donor1["donor_details"] == details1
        assert donor1["media"]["imageUrl"].startswith("https://res.cloudinary.com/")

        # Referenced media cannot be directly deleted via DELETE /api/media/{id}
        with pytest.raises(MediaInUseError):
            await delete_media(session, UUID(media1_id), storage=fake_storage)

        # 4. Upload photo 2 and create donor 2
        up2 = client.post(
            "/api/media/upload",
            files={"file": ("donor2.jpg", _img_bytes(160, 90, "green"), "image/jpeg")},
            data={"alt_text": "Donor 2"},
            headers=headers,
        )
        assert up2.status_code == 201
        media2_id = up2.json()["id"]
        media2_pid = up2.json()["cloudinary_public_id"]

        create2 = client.post(
            "/api/admin/school-land-donors",
            json={
                "donor_name": "Smt. Meenakshi Ammal",
                "donor_details": "Donated agricultural land for the school playground.",
                "display_order": 1,
                "is_active": True,
                "media_id": media2_id,
            },
            headers=headers,
        )
        assert create2.status_code == 201
        donor2 = create2.json()

        # Verify public API returns both in order and omits internal fields
        pub_list = client.get("/api/public/school-land-donors")
        assert pub_list.status_code == 200
        pub_items = pub_list.json()
        assert [d["id"] for d in pub_items] == [donor1["id"], donor2["id"]]
        assert "cloudinary_public_id" not in pub_items[0]["media"]
        assert "is_active" not in pub_items[0]
        assert pub_items[0]["donor_details"] == details1

        # 5. Edit donor 1: update name, details, and replace photo
        up1_rep = client.post(
            "/api/media/upload",
            files={"file": ("donor1_rep.jpg", _img_bytes(160, 90, "gold"), "image/jpeg")},
            data={"alt_text": "Donor 1 Updated"},
            headers=headers,
        )
        assert up1_rep.status_code == 201
        media1_rep_id = up1_rep.json()["id"]
        media1_rep_pid = up1_rep.json()["cloudinary_public_id"]

        updated1_details = "Updated paragraph one.\n\nUpdated paragraph two."
        patch1 = client.patch(
            f"/api/admin/school-land-donors/{donor1['id']}",
            json={
                "donor_name": "Sri S. Natarajan & Family",
                "donor_details": updated1_details,
                "media_id": media1_rep_id,
            },
            headers=headers,
        )
        assert patch1.status_code == 200
        assert patch1.json()["donor_name"] == "Sri S. Natarajan & Family"
        assert patch1.json()["media_id"] == media1_rep_id
        # Old photo must have been deleted from Cloudinary and Media table
        assert media1_pid in deleted_ids
        assert (
            await session.scalar(select(Media).where(Media.id == UUID(media1_id)))
            is None
        )

        # 6. Reorder donors (donor2 first, donor1 second)
        reorder_res = client.post(
            "/api/admin/school-land-donors/reorder",
            json={"ids": [donor2["id"], donor1["id"]]},
            headers=headers,
        )
        assert reorder_res.status_code == 200
        assert [d["id"] for d in reorder_res.json()] == [donor2["id"], donor1["id"]]

        pub_reordered = client.get("/api/public/school-land-donors").json()
        assert [d["id"] for d in pub_reordered] == [donor2["id"], donor1["id"]]
        assert pub_reordered[1]["donor_name"] == "Sri S. Natarajan & Family"
        assert pub_reordered[1]["media"]["id"] == media1_rep_id

        # 7. Deactivate donor2 -> excluded from public API, still visible in Admin API
        deact = client.patch(
            f"/api/admin/school-land-donors/{donor2['id']}",
            json={"is_active": False},
            headers=headers,
        )
        assert deact.status_code == 200
        pub_active_only = client.get("/api/public/school-land-donors").json()
        assert [d["id"] for d in pub_active_only] == [donor1["id"]]
        assert len(client.get("/api/admin/school-land-donors", headers=headers).json()) == 2

        # 8. Delete donor1 and verify DB row + Media + Cloudinary cleaned up
        del1 = client.delete(
            f"/api/admin/school-land-donors/{donor1['id']}",
            headers=headers,
        )
        assert del1.status_code == 204
        assert media1_rep_pid in deleted_ids
        assert (
            await session.scalar(
                select(SchoolLandDonor).where(SchoolLandDonor.id == UUID(donor1["id"]))
            )
            is None
        )
        assert (
            await session.scalar(select(Media).where(Media.id == UUID(media1_rep_id)))
            is None
        )
        assert client.get("/api/public/school-land-donors").json() == []

        # Delete donor2 as well
        del2 = client.delete(
            f"/api/admin/school-land-donors/{donor2['id']}",
            headers=headers,
        )
        assert del2.status_code == 204
        assert media2_pid in deleted_ids
        assert client.get("/api/admin/school-land-donors", headers=headers).json() == []
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_school_land_donors_persist_across_engine_restart(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "restart_persistence.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    engine1 = create_async_engine(db_url)
    async with engine1.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory1 = async_sessionmaker(engine1, expire_on_commit=False)

    async with factory1() as s1:
        media = Media(
            cloudinary_public_id="school/donors/persist-1",
            image_url="https://res.cloudinary.com/demo/image/upload/persist-1.jpg",
            original_filename="persist-1.jpg",
            file_format="jpg",
            file_size=512,
            width=1600,
            height=900,
            alt_text="Persist Donor",
            resource_type="image",
        )
        s1.add(media)
        await s1.flush()
        donor = SchoolLandDonor(
            donor_name="Persistent Donor",
            donor_details="Paragraph A\n\nParagraph B",
            display_order=0,
            is_active=True,
            media_id=media.id,
        )
        s1.add(donor)
        await s1.commit()
        donor_id = donor.id
    await engine1.dispose()

    # Simulate fresh process / engine restart
    engine2 = create_async_engine(db_url)
    factory2 = async_sessionmaker(engine2, expire_on_commit=False)
    async with factory2() as s2:
        from app.services import school_land_donor_service

        loaded = await school_land_donor_service.list_public_donors(s2)
        assert len(loaded) == 1
        assert loaded[0].id == donor_id
        assert loaded[0].donor_name == "Persistent Donor"
        assert loaded[0].donor_details == "Paragraph A\n\nParagraph B"
        assert loaded[0].media is not None
        assert str(loaded[0].media.image_url) == "https://res.cloudinary.com/demo/image/upload/persist-1.jpg"
    await engine2.dispose()
