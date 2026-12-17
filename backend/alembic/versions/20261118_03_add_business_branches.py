"""Add tenant-scoped business branch records.

Revision ID: 20261118_03
Revises: 20261118_02
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261118_03"
down_revision: Union[str, Sequence[str], None] = "20261118_02"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "branches",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("name", sa.String(160), nullable=False),
        sa.Column("code", sa.String(50), nullable=True),
        sa.Column("address", sa.Text(), nullable=True),
        sa.Column("phone_number", sa.String(50), nullable=True),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("tenant_id", "name", name="uq_tenant_branch_name"),
    )
    op.create_index("ix_branches_tenant_id", "branches", ["tenant_id"])


def downgrade() -> None:
    op.drop_index("ix_branches_tenant_id", table_name="branches")
    op.drop_table("branches")
