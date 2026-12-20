"""Add club_photos table for Higher Secondary dynamic club galleries.

Revision ID: 20261206_0013
Revises: 20261128_0012
Create Date: 2026-12-06
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261206_0013"
down_revision: Union[str, None] = "20261128_0012"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "club_photos",
        sa.Column("club_id", sa.Uuid(), nullable=False),
        sa.Column("media_id", sa.Uuid(), nullable=False),
        sa.Column("alt_text", sa.String(length=500), nullable=True),
        sa.Column("display_order", sa.Integer(), server_default="0", nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("display_order >= 0", name="nonnegative_club_photo_display_order"),
        sa.ForeignKeyConstraint(["club_id"], ["clubs.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("club_id", "display_order", name="uq_club_photos_club_order"),
    )
    op.create_index("ix_club_photos_club_id", "club_photos", ["club_id"])
    op.create_index("ix_club_photos_media_id", "club_photos", ["media_id"])


def downgrade() -> None:
    op.drop_index("ix_club_photos_media_id", table_name="club_photos")
    op.drop_index("ix_club_photos_club_id", table_name="club_photos")
    op.drop_table("club_photos")
