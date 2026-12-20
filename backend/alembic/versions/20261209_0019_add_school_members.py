"""Add school_members table for Home Page Members section.

Revision ID: 20261209_0019
Revises: 20261208_0018
Create Date: 2026-12-09
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261209_0019"
down_revision: Union[str, None] = "20261208_0018"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "school_members",
        sa.Column("member_details", sa.String(length=500), nullable=False),
        sa.Column("display_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default="true"),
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
            "display_order >= 0",
            name="ck_school_members_nonnegative_order",
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_school_members_active_order",
        "school_members",
        ["is_active", "display_order"],
    )


def downgrade() -> None:
    op.drop_index("ix_school_members_active_order", table_name="school_members")
    op.drop_table("school_members")
