"""Add persistent online customer orders.

Revision ID: 20261118_02
Revises: 20261118_01
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261118_02"
down_revision: Union[str, Sequence[str], None] = "20261118_01"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "customer_orders",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("order_number", sa.String(50), nullable=False),
        sa.Column("access_token_hash", sa.String(64), nullable=False),
        sa.Column("customer_name", sa.String(255), nullable=False),
        sa.Column("customer_phone", sa.String(50), nullable=False),
        sa.Column("notes", sa.Text(), nullable=True),
        sa.Column("status", sa.String(30), nullable=False, server_default="PENDING_PAYMENT"),
        sa.Column("payment_status", sa.String(30), nullable=False, server_default="PENDING"),
        sa.Column("total_amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("financial_transaction_id", sa.String(36), sa.ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True, unique=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("tenant_id", "order_number", name="uq_tenant_customer_order_number"),
    )
    op.create_index("ix_customer_orders_tenant_id", "customer_orders", ["tenant_id"])
    op.create_index("ix_customer_orders_order_number", "customer_orders", ["order_number"])
    op.create_table(
        "customer_order_items",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("order_id", sa.String(36), sa.ForeignKey("customer_orders.id", ondelete="CASCADE"), nullable=False),
        sa.Column("product_id", sa.String(36), sa.ForeignKey("products.id", ondelete="SET NULL"), nullable=True),
        sa.Column("product_name", sa.String(255), nullable=False),
        sa.Column("quantity", sa.Numeric(15, 3), nullable=False),
        sa.Column("unit", sa.String(50), nullable=False),
        sa.Column("unit_price", sa.Numeric(15, 2), nullable=False),
        sa.Column("subtotal", sa.Numeric(15, 2), nullable=False),
    )
    op.create_index("ix_customer_order_items_order_id", "customer_order_items", ["order_id"])


def downgrade() -> None:
    op.drop_index("ix_customer_order_items_order_id", table_name="customer_order_items")
    op.drop_table("customer_order_items")
    op.drop_index("ix_customer_orders_order_number", table_name="customer_orders")
    op.drop_index("ix_customer_orders_tenant_id", table_name="customer_orders")
    op.drop_table("customer_orders")
