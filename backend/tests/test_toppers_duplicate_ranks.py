"""Tests for SSLC & HSC Overall Toppers dense-rank / duplicate-rank support and sorting."""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.services.auth_service import create_access_token, hash_password


@pytest.fixture
async def topper_admin(session: AsyncSession) -> tuple[AdminUser, dict[str, str]]:
    user = AdminUser(
        email="topper_admin@example.com",
        password_hash=hash_password("topper_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    token = create_access_token(data={"sub": str(user.id)})
    return user, {"Authorization": f"Bearer {token}"}


def _client_for_session(session: AsyncSession) -> TestClient:
    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


@pytest.mark.asyncio
@pytest.mark.parametrize("grade_level,max_marks", [("10", 500), ("12", 600)])
async def test_overall_toppers_allow_two_and_five_rank_one_ties(
    session: AsyncSession,
    topper_admin: tuple[AdminUser, dict[str, str]],
    grade_level: str,
    max_marks: int,
) -> None:
    _, headers = topper_admin
    client = _client_for_session(session)
    try:
        # 1. Add two students with rank 1
        for idx, marks in enumerate([max_marks - 5, max_marks], start=1):
            resp = client.post(
                "/api/admin/toppers",
                headers=headers,
                json={
                    "student_name": f"Rank1 Student {idx}",
                    "grade_level": grade_level,
                    "academic_year": "2026",
                    "score": f"{marks}/{max_marks}",
                    "stream": "Bio-Maths" if grade_level == "12" else "N/A",
                    "rank": 1,
                    "centums_scored": 0,
                    "centum_subjects": [],
                    "is_published": True,
                },
            )
            assert resp.status_code == 201, resp.text
            assert resp.json()["rank"] == 1

        pub_two = client.get(f"/api/public/toppers?grade_level={grade_level}")
        assert pub_two.status_code == 200
        two_rows = pub_two.json()
        assert len(two_rows) == 2
        assert [row["rank"] for row in two_rows] == [1, 1]
        # Marks sorted descending within Rank 1
        assert two_rows[0]["score"] == f"{max_marks}/{max_marks}"
        assert two_rows[1]["score"] == f"{max_marks - 5}/{max_marks}"

        # 2. Add three more students with rank 1 (total 5 students sharing rank 1)
        for idx, marks in enumerate([max_marks - 2, max_marks - 10, max_marks - 1], start=3):
            resp = client.post(
                "/api/admin/toppers",
                headers=headers,
                json={
                    "student_name": f"Rank1 Student {idx}",
                    "grade_level": grade_level,
                    "academic_year": "2026",
                    "score": f"{marks}/{max_marks}",
                    "stream": "Computer Science" if grade_level == "12" else "N/A",
                    "rank": 1,
                    "centums_scored": 0,
                    "centum_subjects": [],
                    "is_published": True,
                },
            )
            assert resp.status_code == 201, resp.text

        admin_five = client.get(f"/api/admin/toppers?grade_level={grade_level}", headers=headers)
        assert admin_five.status_code == 200
        assert [row["rank"] for row in admin_five.json()] == [1, 1, 1, 1, 1]

        pub_five = client.get(f"/api/public/toppers?grade_level={grade_level}")
        assert pub_five.status_code == 200
        five_rows = pub_five.json()
        assert [row["rank"] for row in five_rows] == [1, 1, 1, 1, 1]
        assert [row["score"] for row in five_rows] == [
            f"{max_marks}/{max_marks}",
            f"{max_marks - 1}/{max_marks}",
            f"{max_marks - 2}/{max_marks}",
            f"{max_marks - 5}/{max_marks}",
            f"{max_marks - 10}/{max_marks}",
        ]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("grade_level,max_marks", [("10", 500), ("12", 600)])
async def test_overall_toppers_dense_ranking_sorting_and_edit_to_existing_rank(
    session: AsyncSession,
    topper_admin: tuple[AdminUser, dict[str, str]],
    grade_level: str,
    max_marks: int,
) -> None:
    _, headers = topper_admin
    client = _client_for_session(session)
    try:
        # Insert out of rank and marks order: ranks 4, 1(low), 3(low), 1(high), 2, 3(high), 1(mid)
        entries = [
            ("Student F", 4, max_marks - 30),
            ("Student A3", 1, max_marks - 4),
            ("Student E", 3, max_marks - 22),
            ("Student A1", 1, max_marks),
            ("Student C", 2, max_marks - 10),
            ("Student D", 3, max_marks - 18),
            ("Student A2", 1, max_marks - 2),
        ]
        created_by_name: dict[str, str] = {}
        for name, rank, marks in entries:
            resp = client.post(
                "/api/admin/toppers",
                headers=headers,
                json={
                    "student_name": name,
                    "grade_level": grade_level,
                    "academic_year": "2026",
                    "score": f"{marks}/{max_marks}",
                    "stream": "Commerce" if grade_level == "12" else "N/A",
                    "rank": rank,
                    "centums_scored": 0,
                    "centum_subjects": [],
                    "is_published": True,
                },
            )
            assert resp.status_code == 201, resp.text
            created_by_name[name] = resp.json()["id"]

        # Verify public display order: 1, 1, 1, 2, 3, 3, 4 with marks DESC within shared ranks
        pub_resp = client.get(f"/api/public/toppers?grade_level={grade_level}")
        assert pub_resp.status_code == 200
        rows = pub_resp.json()
        assert [(r["rank"], r["student_name"]) for r in rows] == [
            (1, "Student A1"),
            (1, "Student A2"),
            (1, "Student A3"),
            (2, "Student C"),
            (3, "Student D"),
            (3, "Student E"),
            (4, "Student F"),
        ]

        # Edit Student F's rank from 4 -> 2 (an already-used rank) with higher marks than Student C
        patch_resp = client.patch(
            f"/api/admin/toppers/{created_by_name['Student F']}",
            headers=headers,
            json={
                "rank": 2,
                "score": f"{max_marks - 8}/{max_marks}",
            },
        )
        assert patch_resp.status_code == 200, patch_resp.text
        assert patch_resp.json()["rank"] == 2

        # Re-fetch fresh ("refresh") to verify persistence and updated sorting
        pub_after = client.get(f"/api/public/toppers?grade_level={grade_level}")
        assert pub_after.status_code == 200
        rows_after = pub_after.json()
        assert [(r["rank"], r["student_name"]) for r in rows_after] == [
            (1, "Student A1"),
            (1, "Student A2"),
            (1, "Student A3"),
            (2, "Student F"),
            (2, "Student C"),
            (3, "Student D"),
            (3, "Student E"),
        ]

        # Rank <= 0 still rejected (positive rank constraint preserved)
        bad_rank = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Invalid Rank",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": f"{max_marks}/{max_marks}",
                "stream": "",
                "rank": 0,
                "centums_scored": 0,
                "centum_subjects": [],
                "is_published": True,
            },
        )
        assert bad_rank.status_code == 422
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
@pytest.mark.parametrize("grade_level", ["10", "12"])
async def test_subject_wise_toppers_preserve_original_order_and_validation(
    session: AsyncSession,
    topper_admin: tuple[AdminUser, dict[str, str]],
    grade_level: str,
) -> None:
    _, headers = topper_admin
    client = _client_for_session(session)
    try:
        # Insert two Subject-wise Toppers (lower score inserted first to confirm display_order preserved)
        subj_a = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Subject First",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "95/100",
                "stream": "Bio-Maths" if grade_level == "12" else "",
                "subject": "Mathematics",
                "class_name": "XII" if grade_level == "12" else "X",
                "section": "A",
                "rank": None,
                "centums_scored": 0,
                "centum_subjects": [],
                "media_id": None,
                "is_published": True,
            },
        )
        assert subj_a.status_code == 201, subj_a.text

        subj_b = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Subject Second",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "100/100",
                "stream": "Bio-Maths" if grade_level == "12" else "",
                "subject": "Physics" if grade_level == "12" else "Science",
                "class_name": "XII" if grade_level == "12" else "X",
                "section": "B",
                "rank": None,
                "centums_scored": 0,
                "centum_subjects": [],
                "media_id": None,
                "is_published": True,
            },
        )
        assert subj_b.status_code == 201, subj_b.text

        # Public listing keeps subject-wise toppers in original display_order (NOT sorted by marks DESC)
        pub_resp = client.get(f"/api/public/toppers?grade_level={grade_level}")
        assert pub_resp.status_code == 200
        subj_rows = [row for row in pub_resp.json() if row["subject"] is not None]
        assert [row["student_name"] for row in subj_rows] == [
            "Subject First",
            "Subject Second",
        ]

        # Existing centum validation still applies untouched
        invalid_centum = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Mismatch",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "100/100",
                "stream": "",
                "subject": "English",
                "rank": None,
                "centums_scored": 1,
                "centum_subjects": ["English", "Maths"],
                "is_published": True,
            },
        )
        assert invalid_centum.status_code == 422
    finally:
        app.dependency_overrides.clear()
