"""Add customer order fulfillment method.

Revision ID: 20261120_06
Revises: 20261119_05
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261120_06"
down_revision: Union[str, Sequence[str], None] = "20261119_05"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    columns = {column["name"] for column in sa.inspect(conn).get_columns("customer_orders")}
    if "fulfillment_method" not in columns:
        op.add_column(
            "customer_orders",
            sa.Column("fulfillment_method", sa.String(30), nullable=False, server_default="COUNTER_PICKUP"),
        )


def downgrade() -> None:
    op.drop_column("customer_orders", "fulfillment_method")
