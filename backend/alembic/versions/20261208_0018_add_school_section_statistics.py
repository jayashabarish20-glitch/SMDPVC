"""Add school_section_statistics table for school section summary counts.

Revision ID: 20261208_0018
Revises: 20261208_0017
Create Date: 2026-12-08
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261208_0018"
down_revision: Union[str, None] = "20261208_0017"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "school_section_statistics",
        sa.Column("school_section", sa.String(length=32), nullable=False),
        sa.Column("total_students", sa.Integer(), nullable=False),
        sa.Column("total_teachers", sa.Integer(), nullable=False),
        sa.Column("total_classes", sa.Integer(), nullable=False),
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
            name="ck_school_stats_valid_section",
        ),
        sa.CheckConstraint(
            "total_students >= 0",
            name="ck_school_stats_nonnegative_students",
        ),
        sa.CheckConstraint(
            "total_teachers >= 0",
            name="ck_school_stats_nonnegative_teachers",
        ),
        sa.CheckConstraint(
            "total_classes >= 0",
            name="ck_school_stats_nonnegative_classes",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "school_section",
            name="uq_school_section_statistics_school_section",
        ),
    )


def downgrade() -> None:
    op.drop_table("school_section_statistics")
