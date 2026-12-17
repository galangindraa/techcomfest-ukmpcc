"""Add per-store order handoff SOP setting.

Revision ID: 20261120_07
Revises: 20261120_06
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261120_07"
down_revision: Union[str, Sequence[str], None] = "20261120_06"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    columns = {column["name"] for column in sa.inspect(conn).get_columns("tenants")}
    if "store_fulfillment_method" not in columns:
        op.add_column(
            "tenants",
            sa.Column("store_fulfillment_method", sa.String(30), nullable=False, server_default="COUNTER_PICKUP"),
        )


def downgrade() -> None:
    op.drop_column("tenants", "store_fulfillment_method")
