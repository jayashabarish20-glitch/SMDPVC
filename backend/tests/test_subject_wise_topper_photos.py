"""End-to-end backend API tests for SSLC & HSC Subject-wise Topper individual photos."""

import io
from uuid import UUID, uuid4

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
        public_id = f"test/subject_toppers/{self._counter}_{filename}"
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
async def subject_topper_admin(
    session: AsyncSession,
) -> tuple[AdminUser, dict[str, str]]:
    user = AdminUser(
        email="subject_topper_admin@example.com",
        password_hash=hash_password("subject_pass_123"),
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
@pytest.mark.parametrize(
    "grade_level,stream,class_label",
    [("10", "", "SSLC / X"), ("12", "Computer Science", "HSC / XII")],
)
async def test_subject_wise_topper_photo_upload_replace_remove_and_isolation(
    session: AsyncSession,
    subject_topper_admin: tuple[AdminUser, dict[str, str]],
    monkeypatch: pytest.MonkeyPatch,
    grade_level: str,
    stream: str,
    class_label: str,
) -> None:
    _, headers = subject_topper_admin
    fake_cloud = _FakeCloudinaryStorage()
    monkeypatch.setattr("app.services.media_service.CloudinaryStorage", lambda: fake_cloud)

    client = _client_for(session)
    try:
        # Seed an Overall Topper (Main Topper) and an existing Subject-wise Topper without a photo
        overall_photo = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("overall.png", _png_bytes("gold"), "image/png")},
            data={"alt_text": "Overall Rank 1"},
        ).json()

        overall_resp = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Main Topper One",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "495/500" if grade_level == "10" else "595/600",
                "stream": stream or "N/A",
                "rank": 1,
                "media_id": overall_photo["id"],
                "is_published": True,
            },
        )
        assert overall_resp.status_code == 201, overall_resp.text

        legacy_subj_resp = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Legacy No Photo",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "99/100",
                "stream": stream,
                "subject": "English",
                "class_name": class_label,
                "section": "A",
                "rank": None,
                "media_id": None,
                "is_published": True,
            },
        )
        assert legacy_subj_resp.status_code == 201, legacy_subj_resp.text

        # 1. Upload two distinct individual photos and create two Subject-wise Toppers
        m1 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("topper_a.png", _png_bytes("red"), "image/png")},
            data={"alt_text": "Topper A"},
        )
        assert m1.status_code == 201, m1.text
        m1_data = m1.json()

        m2 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("topper_b.png", _png_bytes("blue"), "image/png")},
            data={"alt_text": "Topper B"},
        )
        assert m2.status_code == 201, m2.text
        m2_data = m2.json()

        subj_a = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Topper A",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "100/100",
                "stream": stream,
                "subject": "Mathematics",
                "class_name": class_label,
                "section": "B",
                "rank": None,
                "media_id": m1_data["id"],
                "is_published": True,
            },
        )
        assert subj_a.status_code == 201, subj_a.text
        subj_a_id = subj_a.json()["id"]

        subj_b = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Topper B",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "98/100",
                "stream": stream,
                "subject": "Science" if grade_level == "10" else "Physics",
                "class_name": class_label,
                "section": "C",
                "rank": None,
                "media_id": m2_data["id"],
                "is_published": True,
            },
        )
        assert subj_b.status_code == 201, subj_b.text
        subj_b_id = subj_b.json()["id"]

        # 2. Verify public & admin GET APIs return each topper's exact individual photo
        pub_rows = client.get(f"/api/public/toppers?grade_level={grade_level}").json()
        by_name = {row["student_name"]: row for row in pub_rows}
        assert by_name["Main Topper One"]["media"]["imageUrl"] == overall_photo["imageUrl"]
        assert by_name["Legacy No Photo"]["media"] is None
        assert by_name["Legacy No Photo"]["media_id"] is None
        assert by_name["Topper A"]["media"]["imageUrl"] == m1_data["imageUrl"]
        assert by_name["Topper B"]["media"]["imageUrl"] == m2_data["imageUrl"]

        admin_rows = client.get(
            f"/api/admin/toppers?grade_level={grade_level}",
            headers=headers,
        ).json()
        admin_by_name = {row["student_name"]: row for row in admin_rows}
        assert admin_by_name["Topper A"]["media_id"] == m1_data["id"]
        assert admin_by_name["Topper B"]["media_id"] == m2_data["id"]

        # Verify grade isolation (opposite grade has no bleed-over)
        other_grade = "12" if grade_level == "10" else "10"
        assert client.get(f"/api/public/toppers?grade_level={other_grade}").json() == []

        # 3. Edit Topper A details without changing photo -> preserves existing photo
        edit_text = client.patch(
            f"/api/admin/toppers/{subj_a_id}",
            headers=headers,
            json={
                "student_name": "Topper A Edited",
                "score": "100/100",
                "media_id": m1_data["id"],
            },
        )
        assert edit_text.status_code == 200, edit_text.text
        assert edit_text.json()["media"]["imageUrl"] == m1_data["imageUrl"]
        assert m1_data["cloudinary_public_id"] not in fake_cloud.deleted

        # 4. Replace Topper A's photo with m3 -> updates photo & deletes old m1
        m3 = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("topper_a_new.png", _png_bytes("green"), "image/png")},
            data={"alt_text": "Topper A Edited"},
        )
        assert m3.status_code == 201, m3.text
        m3_data = m3.json()

        replaced = client.patch(
            f"/api/admin/toppers/{subj_a_id}",
            headers=headers,
            json={"media_id": m3_data["id"]},
        )
        assert replaced.status_code == 200, replaced.text
        assert replaced.json()["media_id"] == m3_data["id"]
        assert replaced.json()["media"]["imageUrl"] == m3_data["imageUrl"]
        assert m1_data["cloudinary_public_id"] in fake_cloud.deleted
        assert await session.scalar(select(Media).where(Media.id == UUID(m1_data["id"]))) is None

        # Topper B's photo must still be untouched
        pub_after_replace = {
            row["student_name"]: row
            for row in client.get(f"/api/public/toppers?grade_level={grade_level}").json()
        }
        assert pub_after_replace["Topper A Edited"]["media"]["imageUrl"] == m3_data["imageUrl"]
        assert pub_after_replace["Topper B"]["media"]["imageUrl"] == m2_data["imageUrl"]

        # 5. Remove Topper B's photo (media_id: None) -> record remains intact without photo
        removed = client.patch(
            f"/api/admin/toppers/{subj_b_id}",
            headers=headers,
            json={"media_id": None},
        )
        assert removed.status_code == 200, removed.text
        assert removed.json()["media_id"] is None
        assert removed.json()["media"] is None
        assert m2_data["cloudinary_public_id"] in fake_cloud.deleted
        assert await session.scalar(select(Media).where(Media.id == UUID(m2_data["id"]))) is None

        pub_after_remove = {
            row["student_name"]: row
            for row in client.get(f"/api/public/toppers?grade_level={grade_level}").json()
        }
        assert pub_after_remove["Topper B"]["media"] is None
        assert pub_after_remove["Topper B"]["subject"] == (
            "Science" if grade_level == "10" else "Physics"
        )
        assert pub_after_remove["Topper B"]["score"] == "98/100"

        # 6. Invalid upload & nonexistent media_id fail safely
        invalid_upload = client.post(
            "/api/media/upload",
            headers=headers,
            files={"file": ("not_image.txt", b"plain text", "text/plain")},
            data={"alt_text": "Invalid"},
        )
        assert invalid_upload.status_code == 422

        missing_media = client.post(
            "/api/admin/toppers",
            headers=headers,
            json={
                "student_name": "Bad Media Topper",
                "grade_level": grade_level,
                "academic_year": "2026",
                "score": "95/100",
                "stream": stream,
                "subject": "Chemistry",
                "rank": None,
                "media_id": str(uuid4()),
                "is_published": True,
            },
        )
        assert missing_media.status_code == 422

        # 7. Delete Topper A -> cleans up m3 and leaves Main Topper + Legacy + Topper B intact
        del_resp = client.delete(f"/api/admin/toppers/{subj_a_id}", headers=headers)
        assert del_resp.status_code == 204
        assert m3_data["cloudinary_public_id"] in fake_cloud.deleted

        final_names = [
            row["student_name"]
            for row in client.get(f"/api/public/toppers?grade_level={grade_level}").json()
        ]
        assert final_names == ["Main Topper One", "Legacy No Photo", "Topper B"]
    finally:
        app.dependency_overrides.clear()
