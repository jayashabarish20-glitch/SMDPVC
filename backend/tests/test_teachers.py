"""Tests for Teacher Directory admin and public APIs."""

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
from app.models.content import Teacher
from app.models.media import Media
from app.routers.admin_teachers import router as admin_teachers_router
from app.services import media_service
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset
from app.services.media_service import MediaInUseError, delete_media


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_teachers@example.com",
        password_hash=hash_password("teachers_pass_123"),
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


def test_all_teacher_admin_routes_require_admin_dependency() -> None:
    assert len(admin_teachers_router.routes) > 0
    for route in admin_teachers_router.routes:
        assert isinstance(route, APIRoute)
        assert any(
            dependency.call is require_admin
            for dependency in route.dependant.dependencies
        ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_teachers_full_lifecycle_section_isolation_and_unlimited_count(
    session: AsyncSession,
    admin_user: AdminUser,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    uploaded_ids: list[str] = []
    deleted_ids: list[str] = []

    class FakeCloudinaryStorage:
        async def upload(self, data: bytes, filename: str, **_: object) -> CloudinaryAsset:
            pid = f"school/teachers/{len(uploaded_ids) + 1}-{filename}"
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

    fake_storage = FakeCloudinaryStorage()
    monkeypatch.setattr(media_service, "CloudinaryStorage", lambda: fake_storage)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # 0. Empty state for all 3 sections returns no hardcoded/default teachers
        for sec in ("nursery", "primary", "higher-secondary"):
            pub_empty = client.get(f"/api/public/teachers?school_section={sec}")
            assert pub_empty.status_code == 200
            assert pub_empty.json() == []
            assert pub_empty.headers.get("cache-control") == "no-store"

        # 1. Unauthenticated access rejected on all admin routes
        assert client.get("/api/admin/teachers").status_code == 401
        assert (
            client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "nursery",
                    "teacher_name": "Unauth Teacher",
                    "qualification": "B.Ed.",
                },
            ).status_code
            == 401
        )
        assert (
            client.post(
                "/api/admin/teachers/reorder",
                json={
                    "school_section": "nursery",
                    "ids": ["00000000-0000-0000-0000-000000000001"],
                },
            ).status_code
            == 401
        )

        # 2. Validation rejects blank fields / invalid section / negative order
        assert (
            client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "nursery",
                    "teacher_name": "   ",
                    "qualification": "M.Sc., B.Ed.",
                },
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "nursery",
                    "teacher_name": "Smt. Anitha",
                    "qualification": "   ",
                },
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "invalid-section",
                    "teacher_name": "Smt. Anitha",
                    "qualification": "B.Ed.",
                },
                headers=headers,
            ).status_code
            == 422
        )
        assert (
            client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "primary",
                    "teacher_name": "Smt. Anitha",
                    "qualification": "B.Ed.",
                    "display_order": -1,
                },
                headers=headers,
            ).status_code
            == 422
        )

        # 3. Upload photo & create teacher in each of the 3 sections
        def upload_photo(name: str, color: str) -> tuple[str, str]:
            res = client.post(
                "/api/media/upload",
                files={"file": (name, _img_bytes(120, 150, color), "image/jpeg")},
                data={"alt_text": name},
                headers=headers,
            )
            assert res.status_code == 201
            body = res.json()
            return body["id"], body["cloudinary_public_id"]

        m_nursery_id, m_nursery_pid = upload_photo("nursery_t1.jpg", "blue")
        m_primary_id, m_primary_pid = upload_photo("primary_t1.jpg", "green")
        m_hs_id, m_hs_pid = upload_photo("hs_t1.jpg", "red")

        t_nursery = client.post(
            "/api/admin/teachers",
            json={
                "school_section": "nursery",
                "teacher_name": "Smt. Lakshmi Devi",
                "qualification": "B.A., Montessori Trained",
                "media_id": m_nursery_id,
            },
            headers=headers,
        )
        assert t_nursery.status_code == 201
        nursery_teacher = t_nursery.json()

        t_primary = client.post(
            "/api/admin/teachers",
            json={
                "school_section": "primary",
                "teacher_name": "Sri Rajesh Kumar",
                "qualification": "B.Sc., B.Ed.",
                "media_id": m_primary_id,
            },
            headers=headers,
        )
        assert t_primary.status_code == 201
        primary_teacher = t_primary.json()

        t_hs = client.post(
            "/api/admin/teachers",
            json={
                "school_section": "higher-secondary",
                "teacher_name": "Dr. Meenakshi S.",
                "qualification": "M.Sc., M.Phil., Ph.D.",
                "media_id": m_hs_id,
            },
            headers=headers,
        )
        assert t_hs.status_code == 201
        hs_teacher = t_hs.json()

        # Referenced media cannot be directly deleted via delete_media
        with pytest.raises(MediaInUseError):
            await delete_media(session, UUID(m_nursery_id), storage=fake_storage)

        # 4. Strict section isolation on public & admin endpoints
        pub_n = client.get("/api/public/teachers?school_section=nursery").json()
        pub_p = client.get("/api/public/teachers?school_section=primary").json()
        pub_h = client.get("/api/public/teachers?school_section=higher-secondary").json()

        assert [t["id"] for t in pub_n] == [nursery_teacher["id"]]
        assert [t["id"] for t in pub_p] == [primary_teacher["id"]]
        assert [t["id"] for t in pub_h] == [hs_teacher["id"]]
        assert "cloudinary_public_id" not in pub_n[0]["media"]
        assert "is_active" not in pub_n[0]

        assert len(client.get("/api/admin/teachers?school_section=nursery", headers=headers).json()) == 1
        assert len(client.get("/api/admin/teachers?school_section=primary", headers=headers).json()) == 1
        assert len(client.get("/api/admin/teachers?school_section=higher-secondary", headers=headers).json()) == 1

        # 5. Edit teacher details and replace photo
        m_nursery_rep_id, m_nursery_rep_pid = upload_photo("nursery_t1_new.jpg", "gold")
        patch_res = client.patch(
            f"/api/admin/teachers/{nursery_teacher['id']}",
            json={
                "teacher_name": "Smt. Lakshmi Devi R.",
                "qualification": "M.A., B.Ed., Montessori",
                "media_id": m_nursery_rep_id,
            },
            headers=headers,
        )
        assert patch_res.status_code == 200
        patched = patch_res.json()
        assert patched["teacher_name"] == "Smt. Lakshmi Devi R."
        assert patched["qualification"] == "M.A., B.Ed., Montessori"
        assert patched["media_id"] == m_nursery_rep_id
        assert m_nursery_pid in deleted_ids
        assert (
            await session.scalar(select(Media).where(Media.id == UUID(m_nursery_id)))
            is None
        )

        pub_n_after_edit = client.get("/api/public/teachers?school_section=nursery").json()
        assert pub_n_after_edit[0]["teacher_name"] == "Smt. Lakshmi Devi R."
        assert pub_n_after_edit[0]["qualification"] == "M.A., B.Ed., Montessori"
        assert pub_n_after_edit[0]["media"]["id"] == m_nursery_rep_id

        # 6. Delete teacher & clean up unreferenced media
        del_res = client.delete(
            f"/api/admin/teachers/{nursery_teacher['id']}",
            headers=headers,
        )
        assert del_res.status_code == 204
        assert m_nursery_rep_pid in deleted_ids
        assert (
            await session.scalar(
                select(Teacher).where(Teacher.id == UUID(nursery_teacher["id"]))
            )
            is None
        )
        assert client.get("/api/public/teachers?school_section=nursery").json() == []

        # 7. Unlimited teacher records: create 45 teachers in primary (no cap) and reorder all
        created_primary_ids = [primary_teacher["id"]]
        for i in range(2, 46):
            res = client.post(
                "/api/admin/teachers",
                json={
                    "school_section": "primary",
                    "teacher_name": f"Primary Teacher {i}",
                    "qualification": f"B.Ed. Subject {i}",
                },
                headers=headers,
            )
            assert res.status_code == 201
            created_primary_ids.append(res.json()["id"])

        pub_p_45 = client.get("/api/public/teachers?school_section=primary").json()
        assert len(pub_p_45) == 45
        assert len(client.get("/api/public/teachers?school_section=nursery").json()) == 0
        assert len(client.get("/api/public/teachers?school_section=higher-secondary").json()) == 1

        reversed_ids = list(reversed(created_primary_ids))
        reorder_res = client.post(
            "/api/admin/teachers/reorder",
            json={"school_section": "primary", "ids": reversed_ids},
            headers=headers,
        )
        assert reorder_res.status_code == 200
        assert [t["id"] for t in reorder_res.json()] == reversed_ids

        pub_p_reordered = client.get("/api/public/teachers?school_section=primary").json()
        assert [t["id"] for t in pub_p_reordered] == reversed_ids

        # Cleanup remaining photos created in test
        del_p = client.delete(f"/api/admin/teachers/{primary_teacher['id']}", headers=headers)
        assert del_p.status_code == 204
        assert m_primary_pid in deleted_ids
        del_h = client.delete(f"/api/admin/teachers/{hs_teacher['id']}", headers=headers)
        assert del_h.status_code == 204
        assert m_hs_pid in deleted_ids
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_teachers_persist_across_engine_restart(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "teachers_restart.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    engine1 = create_async_engine(db_url)
    async with engine1.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory1 = async_sessionmaker(engine1, expire_on_commit=False)

    async with factory1() as s1:
        media = Media(
            cloudinary_public_id="school/teachers/persist-1",
            image_url="https://res.cloudinary.com/demo/image/upload/teacher-1.jpg",
            original_filename="teacher-1.jpg",
            file_format="jpg",
            file_size=512,
            width=400,
            height=500,
            alt_text="Persist Teacher",
            resource_type="image",
        )
        s1.add(media)
        await s1.flush()
        teacher = Teacher(
            school_section="higher-secondary",
            teacher_name="Prof. Sundaram",
            qualification="M.Sc., M.Ed.",
            display_order=0,
            is_active=True,
            media_id=media.id,
        )
        s1.add(teacher)
        await s1.commit()
        teacher_id = teacher.id
    await engine1.dispose()

    engine2 = create_async_engine(db_url)
    factory2 = async_sessionmaker(engine2, expire_on_commit=False)
    async with factory2() as s2:
        from app.services import teacher_service

        hs_loaded = await teacher_service.list_public_teachers(s2, "higher-secondary")
        assert len(hs_loaded) == 1
        assert hs_loaded[0].id == teacher_id
        assert hs_loaded[0].teacher_name == "Prof. Sundaram"
        assert hs_loaded[0].qualification == "M.Sc., M.Ed."
        assert hs_loaded[0].media is not None
        assert (
            str(hs_loaded[0].media.image_url)
            == "https://res.cloudinary.com/demo/image/upload/teacher-1.jpg"
        )
        assert await teacher_service.list_public_teachers(s2, "nursery") == []
        assert await teacher_service.list_public_teachers(s2, "primary") == []
    await engine2.dispose()
