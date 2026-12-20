"""End-to-end backend API tests for Nursery and Primary Overall Toppers."""

import io
from uuid import UUID

import pytest
from fastapi.testclient import TestClient
from PIL import Image
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.main import app
from app.models.admin import AdminUser
from app.models.media import Media
from app.services.auth_service import create_access_token, hash_password
from app.services.cloudinary_service import CloudinaryAsset


def _png_bytes(color: str) -> bytes:
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), color=color).save(buf, format="PNG")
    return buf.getvalue()


class _FakeCloudinaryStorage:
    def __init__(self) -> None:
        self.uploaded: list[str] = []
        self.deleted: list[str] = []
        self._counter = 0

    async def upload(
        self,
        data: bytes,
        filename: str,
        resource_type: str = "image",
    ) -> CloudinaryAsset:
        self._counter += 1
        public_id = f"test/toppers/{self._counter}_{filename}"
        self.uploaded.append(public_id)
        return CloudinaryAsset(
            public_id=public_id,
            secure_url=f"https://res.cloudinary.com/test/image/upload/{public_id}.png",
            format="png",
            width=8,
            height=8,
        )

    async def delete(self, public_id: str, resource_type: str = "image") -> None:
        self.deleted.append(public_id)


@pytest.fixture
async def nursery_primary_admin(session: AsyncSession) -> tuple[AdminUser, dict[str, str]]:
    user = AdminUser(
        email="np_topper_admin@example.com",
        password_hash=hash_password("np_topper_pass_123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    await session.refresh(user)
    token = create_access_token(data={"sub": str(user.id)})
    return user, {"Authorization": f"Bearer {token}"}


def _client_for(session: AsyncSession) -> TestClient:
    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    return TestClient(app)


@pytest.mark.asyncio
async def test_nursery_and_primary_full_lifecycle_isolation_and_media_cleanup(
    session: AsyncSession,
    nursery_primary_admin: tuple[AdminUser, dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    _, headers = nursery_primary_admin
    fake_cloud = _FakeCloudinaryStorage()
    monkeypatch.setattr("app.services.media_service.CloudinaryStorage", lambda: fake_cloud)

    client = _client_for(session)
    try:
        # Public endpoints start empty (no hardcoded sample records)
        assert client.get("/api/public/toppers?grade_level=nursery").json() == []
        assert client.get("/api/public/toppers?grade_level=primary").json() == []

        # Seed existing HSC & SSLC toppers to verify they stay untouched & isolated
        for grade_level, score in [("10", "490/500"), ("12", "590/600")]:
            res = client.post(
                "/api/admin/toppers",
                headers=headers,
                json={
                    "student_name": f"Existing Grade {grade_level}",
                    "grade_level": grade_level,
                    "academic_year": "2026",
                    "score": score,
                    "stream": "Bio-Maths" if grade_level == "12" else "",
                    "rank": 1,
                    "is_published": True,
                },
            )
            assert res.status_code == 201

        # 1-2. Upload actual photo payloads & add two Nursery toppers (sharing Rank 1 & Rank 2)
        up_n1 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("n1.png", _png_bytes("red"), "image/png")},
            data={"alt_text": "Nursery Topper 1"},
        )
        assert up_n1.status_code == 201, up_n1.text
        n1_media = up_n1.json()

        up_n2 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("n2.png", _png_bytes("blue"), "image/png")},
            data={"alt_text": "Nursery Topper 2"},
        )
        assert up_n2.status_code == 201, up_n2.text
        n2_media = up_n2.json()

        n1 = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Aarav N",
                "grade_level": "nursery",
                "academic_year": "2026",
                "score": "96%",
                "stream": "",
                "rank": 1,
                "achievement": "UKG Gold Medalist",
                "media_id": n1_media["id"],
                "is_published": True,
            },
        )
        assert n1.status_code == 201, n1.text
        n1_data = n1.json()

        n2 = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Diya N",
                "grade_level": "nursery",
                "academic_year": "2026",
                "score": "99%",
                "stream": "",
                "rank": 1,
                "achievement": "LKG Top Scorer",
                "media_id": n2_media["id"],
                "is_published": True,
            },
        )
        assert n2.status_code == 201, n2.text
        n2_data = n2.json()

        # 3-4. Verify both appear on Nursery (sorted by rank ASC, marks DESC) & NOT on Primary/SSLC/HSC
        nursery_pub = client.get("/api/public/toppers?grade_level=nursery").json()
        assert [(row["rank"], row["student_name"]) for row in nursery_pub] == [
            (1, "Diya N"),
            (1, "Aarav N"),
        ]
        assert nursery_pub[0]["media"]["imageUrl"].startswith("https://res.cloudinary.com/")
        assert client.get("/api/public/toppers?grade_level=primary").json() == []
        assert [r["student_name"] for r in client.get("/api/public/toppers?grade_level=10").json()] == [
            "Existing Grade 10"
        ]
        assert [r["student_name"] for r in client.get("/api/public/toppers?grade_level=12").json()] == [
            "Existing Grade 12"
        ]

        # 5 & 10. Add Primary toppers with dense ranks 1, 1, 2, 3, 3, 4 inserted out of order
        up_p1 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("p1.png", _png_bytes("green"), "image/png")},
            data={"alt_text": "Primary Topper"},
        )
        assert up_p1.status_code == 201
        p1_media = up_p1.json()

        primary_inputs = [
            ("Primary F", 4, "465/500", None),
            ("Primary B", 1, "495/500", None),
            ("Primary E", 3, "475/500", None),
            ("Primary A", 1, "499/500", p1_media["id"]),
            ("Primary C", 2, "488/500", None),
            ("Primary D", 3, "480/500", None),
        ]
        primary_ids: dict[str, str] = {}
        for name, rank, score, media_id in primary_inputs:
            created = client.post(
                "/api/admin/toppers",
                headers=headers,
                json={
                    "student_name": name,
                    "grade_level": "primary",
                    "academic_year": "2026",
                    "score": score,
                    "stream": "",
                    "rank": rank,
                    "achievement": f"Note for {name}",
                    "media_id": media_id,
                    "is_published": True,
                },
            )
            assert created.status_code == 201, created.text
            primary_ids[name] = created.json()["id"]

        primary_pub = client.get("/api/public/toppers?grade_level=primary").json()
        assert [(r["rank"], r["student_name"]) for r in primary_pub] == [
            (1, "Primary A"),
            (1, "Primary B"),
            (2, "Primary C"),
            (3, "Primary D"),
            (3, "Primary E"),
            (4, "Primary F"),
        ]
        # Primary toppers do not bleed into Nursery
        assert len(client.get("/api/public/toppers?grade_level=nursery").json()) == 2

        # 6-7. Edit Nursery topper details & replace photo -> verifies new photo & old Cloudinary deletion
        up_n1_replacement = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("n1_new.png", _png_bytes("yellow"), "image/png")},
            data={"alt_text": "Aarav N Updated"},
        )
        assert up_n1_replacement.status_code == 201
        n1_new_media = up_n1_replacement.json()

        patched_n1 = client.patch(
            f"/api/admin/toppers/{n1_data['id']}",
            headers=headers,
            json={
                "student_name": "Aarav N Edited",
                "rank": 2,
                "score": "97%",
                "achievement": "Updated distinction note",
                "media_id": n1_new_media["id"],
            },
        )
        assert patched_n1.status_code == 200, patched_n1.text
        assert patched_n1.json()["media_id"] == n1_new_media["id"]
        # Old n1 media must have been deleted from Cloudinary and DB
        assert n1_media["cloudinary_public_id"] in fake_cloud.deleted
        assert await session.scalar(select(Media).where(Media.id == UUID(n1_media["id"]))) is None

        nursery_after_edit = client.get("/api/public/toppers?grade_level=nursery").json()
        assert [(r["rank"], r["student_name"], r["achievement"]) for r in nursery_after_edit] == [
            (1, "Diya N", "LKG Top Scorer"),
            (2, "Aarav N Edited", "Updated distinction note"),
        ]
        assert nursery_after_edit[1]["media"]["imageUrl"] == n1_new_media["imageUrl"]

        # 8-9. Delete a Nursery topper -> removed from public endpoint & photo deleted from Cloudinary/DB
        deleted_resp = client.delete(
            f"/api/admin/toppers/{n2_data['id']}",
            headers=headers,
        )
        assert deleted_resp.status_code == 204
        assert n2_media["cloudinary_public_id"] in fake_cloud.deleted
        assert await session.scalar(select(Media).where(Media.id == UUID(n2_media["id"]))) is None

        nursery_after_delete = client.get("/api/public/toppers?grade_level=nursery").json()
        assert [r["student_name"] for r in nursery_after_delete] == ["Aarav N Edited"]
    finally:
        app.dependency_overrides.clear()


@pytest.mark.asyncio
async def test_nursery_primary_toppers_require_admin_auth(session: AsyncSession) -> None:
    client = _client_for(session)
    try:
        res = client.post(
            "/api/admin/toppers",
            json={
                "student_name": "Unauthorized",
                "grade_level": "nursery",
                "score": "99%",
                "rank": 1,
                "is_published": True,
            },
        )
        assert res.status_code in (401, 403)
    finally:
        app.dependency_overrides.clear()
