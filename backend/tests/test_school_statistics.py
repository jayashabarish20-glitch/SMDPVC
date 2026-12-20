"""Tests for School Section Statistics admin and public APIs."""

from pathlib import Path

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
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
from app.models.content import SchoolSectionStatistics
from app.routers.admin_school_statistics import router as admin_stats_router
from app.services.auth_service import create_access_token, hash_password


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_stats@example.com",
        password_hash=hash_password("stats_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


def test_all_school_statistics_admin_routes_require_admin_dependency() -> None:
    assert len(admin_stats_router.routes) > 0
    for route in admin_stats_router.routes:
        assert isinstance(route, APIRoute)
        assert any(
            dependency.call is require_admin
            for dependency in route.dependant.dependencies
        ), f"Route {route.path} missing require_admin dependency"


@pytest.mark.asyncio
async def test_school_statistics_lifecycle_validation_and_section_isolation(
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

        # 0. Unconfigured state returns null with no-store for all 3 sections
        for sec in ("nursery", "primary", "higher-secondary"):
            pub_res = client.get(f"/api/public/school-statistics?school_section={sec}")
            assert pub_res.status_code == 200
            assert pub_res.json() is None
            assert pub_res.headers.get("cache-control") == "no-store"

        # 1. Unauthenticated requests rejected
        assert client.get("/api/admin/school-statistics").status_code == 401
        assert client.get("/api/admin/school-statistics/nursery").status_code == 401
        assert (
            client.put(
                "/api/admin/school-statistics/nursery",
                json={"total_students": 100, "total_teachers": 10, "total_classes": 5},
            ).status_code
            == 401
        )
        assert client.delete("/api/admin/school-statistics/nursery").status_code == 401

        # 2. Validation rejects negatives, floats, booleans, strings, invalid section
        for bad_payload in (
            {"total_students": -1, "total_teachers": 10, "total_classes": 5},
            {"total_students": 100, "total_teachers": -2, "total_classes": 5},
            {"total_students": 100, "total_teachers": 10, "total_classes": -1},
            {"total_students": 12.5, "total_teachers": 10, "total_classes": 5},
            {"total_students": "100", "total_teachers": 10, "total_classes": 5},
            {"total_students": True, "total_teachers": 10, "total_classes": 5},
        ):
            res = client.put(
                "/api/admin/school-statistics/nursery",
                json=bad_payload,
                headers=headers,
            )
            assert res.status_code == 422

        assert (
            client.put(
                "/api/admin/school-statistics/invalid-section",
                json={"total_students": 100, "total_teachers": 10, "total_classes": 5},
                headers=headers,
            ).status_code
            == 422
        )

        # 3. Save independent statistics for all three sections (including 0 as valid non-negative count)
        put_n = client.put(
            "/api/admin/school-statistics/nursery",
            json={"total_students": 320, "total_teachers": 14, "total_classes": 10},
            headers=headers,
        )
        assert put_n.status_code == 200
        assert put_n.json()["school_section"] == "nursery"

        put_p = client.put(
            "/api/admin/school-statistics/primary",
            json={"total_students": 480, "total_teachers": 22, "total_classes": 15},
            headers=headers,
        )
        assert put_p.status_code == 200

        put_hs = client.put(
            "/api/admin/school-statistics/higher-secondary",
            json={"total_students": 0, "total_teachers": 38, "total_classes": 24},
            headers=headers,
        )
        assert put_hs.status_code == 200
        assert put_hs.json()["total_students"] == 0

        # 4. Verify section isolation on public API
        assert client.get("/api/public/school-statistics?school_section=nursery").json() == {
            "school_section": "nursery",
            "total_students": 320,
            "total_teachers": 14,
            "total_classes": 10,
        }
        assert client.get("/api/public/school-statistics?school_section=primary").json() == {
            "school_section": "primary",
            "total_students": 480,
            "total_teachers": 22,
            "total_classes": 15,
        }
        assert client.get("/api/public/school-statistics?school_section=higher-secondary").json() == {
            "school_section": "higher-secondary",
            "total_students": 0,
            "total_teachers": 38,
            "total_classes": 24,
        }

        # 5. Update Primary only and verify Nursery and Higher Secondary remain unchanged
        upd_p = client.put(
            "/api/admin/school-statistics/primary",
            json={"total_students": 505, "total_teachers": 24, "total_classes": 16},
            headers=headers,
        )
        assert upd_p.status_code == 200
        assert client.get("/api/public/school-statistics?school_section=primary").json() == {
            "school_section": "primary",
            "total_students": 505,
            "total_teachers": 24,
            "total_classes": 16,
        }
        assert client.get("/api/public/school-statistics?school_section=nursery").json()["total_students"] == 320
        assert client.get("/api/public/school-statistics?school_section=higher-secondary").json()["total_classes"] == 24

        # 6. Delete/clear one section -> returns null only for that section
        del_n = client.delete("/api/admin/school-statistics/nursery", headers=headers)
        assert del_n.status_code == 204
        assert client.get("/api/public/school-statistics?school_section=nursery").json() is None
        assert client.get("/api/public/school-statistics?school_section=primary").json()["total_students"] == 505
        assert client.get("/api/public/school-statistics?school_section=higher-secondary").json()["total_teachers"] == 38
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_school_statistics_persist_across_engine_restart(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "stats_restart.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    engine1 = create_async_engine(db_url)
    async with engine1.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory1 = async_sessionmaker(engine1, expire_on_commit=False)

    async with factory1() as s1:
        s1.add(
            SchoolSectionStatistics(
                school_section="primary",
                total_students=412,
                total_teachers=19,
                total_classes=14,
            )
        )
        await s1.commit()
    await engine1.dispose()

    engine2 = create_async_engine(db_url)
    factory2 = async_sessionmaker(engine2, expire_on_commit=False)
    async with factory2() as s2:
        from app.services import school_statistics_service

        loaded = await school_statistics_service.get_public_statistics(s2, "primary")
        assert loaded is not None
        assert loaded.total_students == 412
        assert loaded.total_teachers == 19
        assert loaded.total_classes == 14
        assert await school_statistics_service.get_public_statistics(s2, "nursery") is None
        assert await school_statistics_service.get_public_statistics(s2, "higher-secondary") is None
        row = await s2.scalar(
            select(SchoolSectionStatistics).where(SchoolSectionStatistics.school_section == "primary")
        )
        assert row is not None
    await engine2.dispose()
