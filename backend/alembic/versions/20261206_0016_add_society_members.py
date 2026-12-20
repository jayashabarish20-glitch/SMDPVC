"""Add society_members table for Home Page Society Members section.

Revision ID: 20261206_0016
Revises: 20261206_0015
Create Date: 2026-12-06
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261206_0016"
down_revision: Union[str, None] = "20261206_0015"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "society_members",
        sa.Column("member_name", sa.String(length=200), nullable=False),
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
            "display_order >= 0",
            name="ck_society_members_nonnegative_order",
        ),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_society_members_active_order",
        "society_members",
        ["is_active", "display_order"],
    )
    op.create_index(
        "ix_society_members_media_id",
        "society_members",
        ["media_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_society_members_media_id", table_name="society_members")
    op.drop_index("ix_society_members_active_order", table_name="society_members")
    op.drop_table("society_members")
