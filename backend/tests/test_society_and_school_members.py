"""Tests for dynamic Society Members and Members admin and public APIs."""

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
from app.models.content import SchoolMember, SocietyMember
from app.models.media import Media
from app.routers.admin_school_members import router as admin_members_router
from app.routers.admin_society_members import router as admin_society_router
from app.services import media_service
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_members@example.com",
        password_hash=hash_password("members_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


def _img_bytes(width: int = 120, height: int = 150, color: str = "navy") -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (width, height), color=color).save(buf, format="JPEG")
    return buf.getvalue()


def test_all_society_and_member_admin_routes_require_admin_dependency() -> None:
    for router in (admin_society_router, admin_members_router):
        assert len(router.routes) > 0
        for route in router.routes:
            assert isinstance(route, APIRoute)
            assert any(
                dependency.call is require_admin
                for dependency in route.dependant.dependencies
            ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_society_members_full_lifecycle_and_cloudinary_cleanup(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    uploaded_ids: list[str] = []
    deleted_ids: list[str] = []

    class FakeCloudinaryStorage:
        async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
            pid = f"school/society-members/{len(uploaded_ids) + 1}-{filename}"
            uploaded_ids.append(pid)
            return CloudinaryAsset(
                public_id=pid,
                secure_url=f"https://res.cloudinary.com/demo/image/upload/{pid}.jpg",
                format="jpg",
                width=400,
                height=500,
            )

        async def delete(self, public_id: str, **_: object) -> None:
            deleted_ids.append(public_id)

    monkeypatch.setattr(media_service, "CloudinaryStorage", lambda: FakeCloudinaryStorage())

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # 0. Empty state returns no hardcoded records
        pub_empty = client.get("/api/public/society-members")
        assert pub_empty.status_code == 200
        assert pub_empty.json() == []
        assert pub_empty.headers.get("cache-control") == "no-store"

        # 1. Unauthenticated access rejected
        assert client.get("/api/admin/society-members").status_code == 401
        assert (
            client.post(
                "/api/admin/society-members",
                json={"member_name": "Unauth", "media_id": "00000000-0000-0000-0000-000000000001"},
            ).status_code
            == 401
        )

        # 2. Validation rejects blank name or missing photo
        bad_blank = client.post(
            "/api/admin/society-members",
            json={
                "member_name": "   ",
                "media_id": "00000000-0000-0000-0000-000000000001",
            },
            headers=headers,
        )
        assert bad_blank.status_code == 422

        # 3. Upload photos and create 7 members (verifying no fixed 6-member limit)
        created_ids: list[str] = []
        media_ids: list[str] = []
        media_pids: list[str] = []
        for idx in range(7):
            up = client.post(
                "/api/media/upload",
                files={"file": (f"society-{idx}.jpg", _img_bytes(), "image/jpeg")},
                data={"alt_text": f"Society Member {idx + 1}"},
                headers=headers,
            )
            assert up.status_code == 201
            mid = up.json()["id"]
            media_ids.append(mid)
            media_pids.append(up.json()["cloudinary_public_id"])

            res = client.post(
                "/api/admin/society-members",
                json={"member_name": f"Member {idx + 1}", "media_id": mid},
                headers=headers,
            )
            assert res.status_code == 201
            created_ids.append(res.json()["id"])

        pub_list = client.get("/api/public/society-members").json()
        assert len(pub_list) == 7
        assert [m["member_name"] for m in pub_list] == [f"Member {i + 1}" for i in range(7)]

        # 4. Edit name & replace photo for first member -> cleans up old photo
        up_rep = client.post(
            "/api/media/upload",
            files={"file": ("society-0-rep.jpg", _img_bytes(color="gold"), "image/jpeg")},
            data={"alt_text": "Updated Society Member 1"},
            headers=headers,
        )
        assert up_rep.status_code == 201
        rep_mid = up_rep.json()["id"]
        rep_pid = up_rep.json()["cloudinary_public_id"]

        patch_res = client.patch(
            f"/api/admin/society-members/{created_ids[0]}",
            json={"member_name": "Updated Member 1", "media_id": rep_mid},
            headers=headers,
        )
        assert patch_res.status_code == 200
        assert patch_res.json()["member_name"] == "Updated Member 1"
        assert media_pids[0] in deleted_ids
        assert await session.scalar(select(Media).where(Media.id == UUID(media_ids[0]))) is None

        # 5. Reorder members (reverse order)
        reversed_ids = list(reversed(created_ids))
        reorder_res = client.post(
            "/api/admin/society-members/reorder",
            json={"ids": reversed_ids},
            headers=headers,
        )
        assert reorder_res.status_code == 200
        assert [m["id"] for m in reorder_res.json()] == reversed_ids

        pub_reordered = client.get("/api/public/society-members").json()
        assert [m["id"] for m in pub_reordered] == reversed_ids
        assert pub_reordered[-1]["member_name"] == "Updated Member 1"

        # 6. Delete first member and confirm DB + Cloudinary cleanup
        del_res = client.delete(
            f"/api/admin/society-members/{created_ids[0]}",
            headers=headers,
        )
        assert del_res.status_code == 204
        assert rep_pid in deleted_ids
        assert (
            await session.scalar(
                select(SocietyMember).where(SocietyMember.id == UUID(created_ids[0]))
            )
            is None
        )
        assert len(client.get("/api/public/society-members").json()) == 6
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_school_members_single_field_lifecycle_and_reorder(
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

        # 0. Empty state returns []
        pub_empty = client.get("/api/public/members")
        assert pub_empty.status_code == 200
        assert pub_empty.json() == []
        assert pub_empty.headers.get("cache-control") == "no-store"

        # 1. Unauthenticated access rejected
        assert client.get("/api/admin/members").status_code == 401
        assert (
            client.post(
                "/api/admin/members",
                json={"member_details": "Dr. Rajesh Kumar — M.Sc., B.Ed."},
            ).status_code
            == 401
        )

        # 2. Validation rejects blank member_details or negative display_order
        assert (
            client.post(
                "/api/admin/members",
                json={"member_details": "   "},
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/members",
                json={"member_details": "Mrs. Priya — M.A., B.Ed.", "display_order": -1},
                headers=headers,
            ).status_code
            == 422
        )

        # 3. Create multiple members with single combined Member Details field
        entries = [
            "Dr. Rajesh Kumar — M.Sc., B.Ed.",
            "Mrs. Priya — M.A., B.Ed.",
            "Mr. S. Arun — M.E., Ph.D.",
            "Mrs. K. Lakshmi — M.Com., M.Phil.",
            "Mr. V. Natarajan — B.Sc., B.Ed.",
        ]
        created: list[dict] = []
        for details in entries:
            res = client.post(
                "/api/admin/members",
                json={"member_details": f"  {details}  "},
                headers=headers,
            )
            assert res.status_code == 201
            assert res.json()["member_details"] == details
            created.append(res.json())

        pub_list = client.get("/api/public/members").json()
        assert [m["member_details"] for m in pub_list] == entries

        # 4. Edit combined details
        patch_res = client.patch(
            f"/api/admin/members/{created[1]['id']}",
            json={"member_details": "Mrs. Priya Sundar — M.A., M.Phil., B.Ed."},
            headers=headers,
        )
        assert patch_res.status_code == 200
        assert (
            patch_res.json()["member_details"]
            == "Mrs. Priya Sundar — M.A., M.Phil., B.Ed."
        )

        # 5. Reorder
        new_order = [
            created[2]["id"],
            created[0]["id"],
            created[1]["id"],
            created[4]["id"],
            created[3]["id"],
        ]
        reorder_res = client.post(
            "/api/admin/members/reorder",
            json={"ids": new_order},
            headers=headers,
        )
        assert reorder_res.status_code == 200
        assert [m["id"] for m in reorder_res.json()] == new_order

        pub_reordered = client.get("/api/public/members").json()
        assert [m["id"] for m in pub_reordered] == new_order
        assert (
            pub_reordered[2]["member_details"]
            == "Mrs. Priya Sundar — M.A., M.Phil., B.Ed."
        )

        # 6. Delete member
        del_res = client.delete(
            f"/api/admin/members/{created[0]['id']}",
            headers=headers,
        )
        assert del_res.status_code == 204
        assert (
            await session.scalar(
                select(SchoolMember).where(SchoolMember.id == UUID(created[0]["id"]))
            )
            is None
        )
        assert len(client.get("/api/public/members").json()) == 4
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_society_and_school_members_persist_across_engine_restart(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "members_restart.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    engine1 = create_async_engine(db_url)
    async with engine1.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory1 = async_sessionmaker(engine1, expire_on_commit=False)

    async with factory1() as s1:
        media = Media(
            cloudinary_public_id="school/society-members/persist-1",
            image_url="https://res.cloudinary.com/demo/image/upload/persist-1.jpg",
            original_filename="persist-1.jpg",
            file_format="jpg",
            file_size=512,
            width=400,
            height=500,
            alt_text="Society Member",
            resource_type="image",
        )
        s1.add(media)
        await s1.flush()
        sm = SocietyMember(
            member_name="Sri R. Venkatesh",
            display_order=0,
            is_active=True,
            media_id=media.id,
        )
        m = SchoolMember(
            member_details="Dr. Rajesh Kumar — M.Sc., B.Ed.",
            display_order=0,
            is_active=True,
        )
        s1.add_all([sm, m])
        await s1.commit()
    await engine1.dispose()

    engine2 = create_async_engine(db_url)
    factory2 = async_sessionmaker(engine2, expire_on_commit=False)
    async with factory2() as s2:
        from app.services import school_member_service, society_member_service

        loaded_society = await society_member_service.list_public_members(s2)
        loaded_members = await school_member_service.list_public_members(s2)
        assert len(loaded_society) == 1
        assert loaded_society[0].member_name == "Sri R. Venkatesh"
        assert len(loaded_members) == 1
        assert loaded_members[0].member_details == "Dr. Rajesh Kumar — M.Sc., B.Ed."
    await engine2.dispose()
