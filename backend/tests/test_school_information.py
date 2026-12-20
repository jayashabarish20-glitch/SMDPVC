"""Tests for School Information seeding, validation, persistence, and public/admin APIs."""

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import (
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.database import get_db
from app.main import app
from app.models import Base
from app.models.admin import AdminUser
from app.models.content_record import ContentRecord
from app.services.auth_service import create_access_token, hash_password
from app.services.school_information_seed import (
    INITIAL_SCHOOL_INFORMATION,
    seed_school_information_in_session,
)


@pytest.fixture
async def admin_user(session: AsyncSession) -> AdminUser:
    user = AdminUser(
        email="admin_info@example.com",
        password_hash=hash_password("info_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    return user


@pytest.mark.asyncio
async def test_seed_populates_nursery_and_higher_secondary_without_primary_or_overwrites(
    session: AsyncSession,
) -> None:
    await seed_school_information_in_session(session)

    nursery_row = await session.scalar(
        select(ContentRecord).where(ContentRecord.record_key == "school-info.nursery")
    )
    hs_row = await session.scalar(
        select(ContentRecord).where(
            ContentRecord.record_key == "school-info.higher-secondary"
        )
    )
    primary_row = await session.scalar(
        select(ContentRecord).where(ContentRecord.record_key == "school-info.primary")
    )

    assert nursery_row is not None
    assert hs_row is not None
    assert primary_row is None

    nursery_payload = json.loads(nursery_row.payload)
    assert nursery_payload["timings"] == [
        {"id": "np-t-1", "classLabel": "LKG & UKG", "timings": "8:45 AM – 2:00 PM"},
        {"id": "np-t-2", "classLabel": "I to V", "timings": "8:45 AM – 2:45 PM"},
    ]
    assert nursery_payload["timingsNote"] == ""
    assert len(nursery_payload["uniforms"]) == 2
    assert nursery_payload["uniforms"][0]["day"] == "MONDAY"
    assert nursery_payload["uniforms"][1]["day"] == "TUESDAY TO FRIDAY"
    assert nursery_payload["rules"] == []

    hs_payload = json.loads(hs_row.payload)
    assert hs_payload["timings"] == [
        {"id": "hs-t-1", "classLabel": "6–9 & 11", "timings": "8:45 AM – 3:45 PM"},
        {"id": "hs-t-2", "classLabel": "10 & 12", "timings": "7:45 AM – 5:00 PM"},
    ]
    assert (
        hs_payload["timingsNote"]
        == "10 & 12 will have classes on all Saturdays except 2nd Saturday."
    )
    assert len(hs_payload["uniforms"]) == 6
    assert len(hs_payload["rules"]) == 5

    # Simulate an admin edit and re-run seed: existing customized data must not be overwritten.
    nursery_payload["rules"] = [{"id": "custom-1", "text": "Arrive by 8:40 AM."}]
    nursery_row.payload = json.dumps(nursery_payload, ensure_ascii=False)
    await session.commit()

    await seed_school_information_in_session(session)

    refreshed = await session.scalar(
        select(ContentRecord).where(ContentRecord.record_key == "school-info.nursery")
    )
    assert refreshed is not None
    assert json.loads(refreshed.payload)["rules"] == [
        {"id": "custom-1", "text": "Arrive by 8:40 AM."}
    ]


@pytest.mark.asyncio
async def test_school_information_api_auth_validation_isolation_and_cache_control(
    session: AsyncSession,
    admin_user: AdminUser,
) -> None:
    await seed_school_information_in_session(session)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    try:
        token = create_access_token(data={"sub": str(admin_user.id)})
        headers = {"Authorization": f"Bearer {token}"}
        client = TestClient(app)

        # Unauthenticated admin requests are rejected
        assert client.get("/api/admin/content-records/school-info.nursery").status_code == 401
        assert (
            client.put(
                "/api/admin/content-records/school-info.nursery",
                json={"payload": INITIAL_SCHOOL_INFORMATION["school-info.nursery"], "media": []},
            ).status_code
            == 401
        )

        # Public endpoints return exact initial data with Cache-Control: no-store
        pub_n = client.get("/api/public/content-records/school-info.nursery")
        assert pub_n.status_code == 200
        assert pub_n.headers.get("cache-control") == "no-store"
        assert len(pub_n.json()["payload"]["uniforms"]) == 2

        pub_hs = client.get("/api/public/content-records/school-info.higher-secondary")
        assert pub_hs.status_code == 200
        assert pub_hs.headers.get("cache-control") == "no-store"
        assert len(pub_hs.json()["payload"]["uniforms"]) == 6
        assert len(pub_hs.json()["payload"]["rules"]) == 5

        pub_p = client.get("/api/public/content-records/school-info.primary")
        assert pub_p.status_code == 200
        assert pub_p.json() is None

        # Invalid payload rejected with 422
        for bad_payload in (
            {"timings": [{"id": "t1", "classLabel": "", "timings": "9 AM"}], "timingsNote": "", "uniforms": [], "rules": []},
            {"timings": [], "timingsNote": "", "uniforms": [{"id": "u1", "classLabel": "VI", "day": "Mon", "boys": [], "girls": ["Salwar"]}], "rules": []},
            {"timings": [], "timingsNote": "", "uniforms": [], "rules": [{"id": "r1", "text": "   "}]},
        ):
            res = client.put(
                "/api/admin/content-records/school-info.nursery",
                json={"payload": bad_payload, "media": []},
                headers=headers,
            )
            assert res.status_code == 422

        # Update Nursery only and verify Higher Secondary remains untouched
        updated_nursery = {
            **INITIAL_SCHOOL_INFORMATION["school-info.nursery"],
            "rules": [{"id": "np-r-1", "text": "Bring water bottle daily."}],
        }
        put_res = client.put(
            "/api/admin/content-records/school-info.nursery",
            json={"payload": updated_nursery, "media": []},
            headers=headers,
        )
        assert put_res.status_code == 200

        assert client.get("/api/public/content-records/school-info.nursery").json()["payload"]["rules"] == [
            {"id": "np-r-1", "text": "Bring water bottle daily."}
        ]
        assert len(
            client.get("/api/public/content-records/school-info.higher-secondary").json()["payload"]["rules"]
        ) == 5
        assert client.get("/api/public/content-records/school-info.primary").json() is None
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_school_information_persists_across_engine_restart(
    tmp_path: Path,
) -> None:
    db_file = tmp_path / "school_info_restart.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"

    engine1 = create_async_engine(db_url)
    async with engine1.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory1 = async_sessionmaker(engine1, expire_on_commit=False)

    async with factory1() as s1:
        await seed_school_information_in_session(s1)
    await engine1.dispose()

    engine2 = create_async_engine(db_url)
    factory2 = async_sessionmaker(engine2, expire_on_commit=False)
    async with factory2() as s2:
        row = await s2.scalar(
            select(ContentRecord).where(
                ContentRecord.record_key == "school-info.higher-secondary"
            )
        )
        assert row is not None
        payload = json.loads(row.payload)
        assert (
            payload["timingsNote"]
            == "10 & 12 will have classes on all Saturdays except 2nd Saturday."
        )
        assert len(payload["uniforms"]) == 6
    await engine2.dispose()
