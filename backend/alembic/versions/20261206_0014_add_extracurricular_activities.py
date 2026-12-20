"""Add extracurricular_activities and extracurricular_activity_photos tables.

Revision ID: 20261206_0014
Revises: 20261206_0013
Create Date: 2026-12-06
"""

import json
import uuid
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261206_0014"
down_revision: Union[str, None] = "20261206_0013"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _migrate_existing_extracurricular(bind: sa.Connection) -> None:
    """Copy existing keyed extracurricular photos/descriptions into new tables without deleting originals."""
    photo_configs = sa.table(
        "photo_configurations",
        sa.column("config_key", sa.String),
        sa.column("media_id", sa.Uuid),
        sa.column("display_order", sa.Integer),
    )
    media_table = sa.table(
        "media",
        sa.column("id", sa.Uuid),
        sa.column("alt_text", sa.String),
        sa.column("deletion_pending", sa.Boolean),
    )
    content_records = sa.table(
        "content_records",
        sa.column("record_key", sa.String),
        sa.column("payload", sa.Text),
    )
    activities_table = sa.table(
        "extracurricular_activities",
        sa.column("id", sa.Uuid),
        sa.column("page_scope", sa.String),
        sa.column("name", sa.String),
        sa.column("description", sa.Text),
        sa.column("display_order", sa.Integer),
        sa.column("is_active", sa.Boolean),
        sa.column("cover_media_id", sa.Uuid),
    )
    activity_photos_table = sa.table(
        "extracurricular_activity_photos",
        sa.column("id", sa.Uuid),
        sa.column("activity_id", sa.Uuid),
        sa.column("media_id", sa.Uuid),
        sa.column("alt_text", sa.String),
        sa.column("display_order", sa.Integer),
    )

    for scope in ("nursery", "primary"):
        key = f"{scope}.extracurricular.gallery"
        photos = bind.execute(
            sa.select(photo_configs.c.media_id, media_table.c.alt_text)
            .select_from(
                photo_configs.join(
                    media_table, photo_configs.c.media_id == media_table.c.id
                )
            )
            .where(
                photo_configs.c.config_key == key,
                media_table.c.deletion_pending.is_(False),
            )
            .order_by(photo_configs.c.display_order.asc())
        ).fetchall()

        raw_payload = bind.scalar(
            sa.select(content_records.c.payload).where(
                content_records.c.record_key == key
            )
        )
        description = ""
        if isinstance(raw_payload, str) and raw_payload.strip():
            try:
                parsed = json.loads(raw_payload)
                if isinstance(parsed, dict) and isinstance(parsed.get("description"), str):
                    description = parsed["description"].strip()
            except ValueError:
                pass

        if not photos and not description:
            continue

        activity_id = uuid.uuid4()
        cover_media_id = photos[0][0] if photos else None
        bind.execute(
            activities_table.insert().values(
                id=activity_id,
                page_scope=scope,
                name="Extracurricular Activities",
                description=description,
                display_order=0,
                is_active=True,
                cover_media_id=cover_media_id,
            )
        )
        for idx, (media_id, alt_text) in enumerate(photos):
            bind.execute(
                activity_photos_table.insert().values(
                    id=uuid.uuid4(),
                    activity_id=activity_id,
                    media_id=media_id,
                    alt_text=(alt_text.strip() if isinstance(alt_text, str) and alt_text.strip() else None),
                    display_order=idx,
                )
            )


def upgrade() -> None:
    op.create_table(
        "extracurricular_activities",
        sa.Column("page_scope", sa.String(length=32), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("description", sa.Text(), server_default="", nullable=False),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("cover_media_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "page_scope IN ('nursery', 'primary')",
            name="ck_extracurricular_activities_valid_page_scope",
        ),
        sa.CheckConstraint(
            "display_order >= 0",
            name="ck_extracurricular_activities_nonnegative_order",
        ),
        sa.ForeignKeyConstraint(["cover_media_id"], ["media.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_extracurricular_activities_scope_active_order",
        "extracurricular_activities",
        ["page_scope", "is_active", "display_order"],
    )
    op.create_index(
        "ix_extracurricular_activities_cover_media_id",
        "extracurricular_activities",
        ["cover_media_id"],
    )

    op.create_table(
        "extracurricular_activity_photos",
        sa.Column("activity_id", sa.Uuid(), nullable=False),
        sa.Column("media_id", sa.Uuid(), nullable=False),
        sa.Column("alt_text", sa.String(length=500), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "display_order >= 0",
            name="ck_extracurricular_activity_photos_nonnegative_order",
        ),
        sa.ForeignKeyConstraint(
            ["activity_id"],
            ["extracurricular_activities.id"],
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "activity_id",
            "display_order",
            name="uq_extracurricular_activity_photos_order",
        ),
    )
    op.create_index(
        "ix_extracurricular_activity_photos_activity_id",
        "extracurricular_activity_photos",
        ["activity_id"],
    )
    op.create_index(
        "ix_extracurricular_activity_photos_media_id",
        "extracurricular_activity_photos",
        ["media_id"],
    )

    _migrate_existing_extracurricular(op.get_bind())


def downgrade() -> None:
    op.drop_index(
        "ix_extracurricular_activity_photos_media_id",
        table_name="extracurricular_activity_photos",
    )
    op.drop_index(
        "ix_extracurricular_activity_photos_activity_id",
        table_name="extracurricular_activity_photos",
    )
    op.drop_table("extracurricular_activity_photos")
    op.drop_index(
        "ix_extracurricular_activities_cover_media_id",
        table_name="extracurricular_activities",
    )
    op.drop_index(
        "ix_extracurricular_activities_scope_active_order",
        table_name="extracurricular_activities",
    )
    op.drop_table("extracurricular_activities")
