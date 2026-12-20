"""Add school_land_donors table for Group of Schools land donors section.

Revision ID: 20261206_0015
Revises: 20261206_0014
Create Date: 2026-12-06
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261206_0015"
down_revision: Union[str, None] = "20261206_0014"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "school_land_donors",
        sa.Column("donor_name", sa.String(length=200), nullable=False),
        sa.Column("donor_details", sa.Text(), nullable=False, server_default=""),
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
            name="ck_school_land_donors_nonnegative_order",
        ),
        sa.ForeignKeyConstraint(["media_id"], ["media.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_school_land_donors_active_order",
        "school_land_donors",
        ["is_active", "display_order"],
    )
    op.create_index(
        "ix_school_land_donors_media_id",
        "school_land_donors",
        ["media_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_school_land_donors_media_id", table_name="school_land_donors")
    op.drop_index("ix_school_land_donors_active_order", table_name="school_land_donors")
    op.drop_table("school_land_donors")
