"""Add teachers table for school-section Teacher Directory feature.

Revision ID: 20261208_0017
Revises: 20261206_0016
Create Date: 2026-12-08
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261208_0017"
down_revision: Union[str, None] = "20261206_0016"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "teachers",
        sa.Column("school_section", sa.String(length=32), nullable=False),
        sa.Column("teacher_name", sa.String(length=200), nullable=False),
        sa.Column("qualification", sa.String(length=300), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
        sa.Column("media_id", sa.Uuid(), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "school_section IN ('nursery', 'primary', 'higher-secondary')",
            name="ck_teachers_valid_school_section",
        ),
        sa.CheckConstraint(
            "display_order >= 0",
            name="ck_teachers_nonnegative_order",
        ),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_teachers_section_active_order",
        "teachers",
        ["school_section", "is_active", "display_order"],
    )
    op.create_index(
        "ix_teachers_media_id",
        "teachers",
        ["media_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_teachers_media_id", table_name="teachers")
    op.drop_index("ix_teachers_section_active_order", table_name="teachers")
    op.drop_table("teachers")
