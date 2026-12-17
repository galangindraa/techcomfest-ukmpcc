"""Add tenant Midtrans connections, payments, and durable webhook events.

Revision ID: 20261118_01
Revises: abd62faf405f
Create Date: 2026-11-18
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "20261118_01"
down_revision: Union[str, Sequence[str], None] = "abd62faf405f"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "tenant_payment_gateways",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("provider", sa.String(30), nullable=False, server_default="midtrans"),
        sa.Column("merchant_id", sa.String(100), nullable=False),
        sa.Column("client_key", sa.String(255), nullable=False),
        sa.Column("encrypted_server_key", sa.Text(), nullable=False),
        sa.Column("environment", sa.String(20), nullable=False, server_default="SANDBOX"),
        sa.Column("connection_status", sa.String(20), nullable=False, server_default="PENDING"),
        sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("verified_at", sa.DateTime(), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("tenant_id", "provider", name="uq_tenant_payment_provider"),
    )
    op.create_index("ix_tenant_payment_gateways_tenant_id", "tenant_payment_gateways", ["tenant_id"])

    op.create_table(
        "midtrans_payments",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False),
        sa.Column("payment_type", sa.String(30), nullable=False),
        sa.Column("business_reference_id", sa.String(100), nullable=True),
        sa.Column("order_id", sa.String(50), nullable=False),
        sa.Column("gateway_id", sa.String(36), sa.ForeignKey("tenant_payment_gateways.id", ondelete="SET NULL"), nullable=True),
        sa.Column("merchant_id_used", sa.String(100), nullable=False),
        sa.Column("client_key_used", sa.String(255), nullable=False),
        sa.Column("encrypted_server_key_snapshot", sa.Text(), nullable=False),
        sa.Column("environment", sa.String(20), nullable=False),
        sa.Column("amount", sa.Numeric(15, 2), nullable=False),
        sa.Column("currency", sa.String(3), nullable=False, server_default="IDR"),
        sa.Column("snap_token", sa.String(255), nullable=True),
        sa.Column("redirect_url", sa.Text(), nullable=True),
        sa.Column("status", sa.String(20), nullable=False, server_default="PENDING"),
        sa.Column("midtrans_transaction_id", sa.String(100), nullable=True),
        sa.Column("fraud_status", sa.String(30), nullable=True),
        sa.Column("refunded_amount", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("pending_refund_amount", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("order_id", name="uq_midtrans_payment_order_id"),
    )
    op.create_index("ix_midtrans_payments_tenant_id", "midtrans_payments", ["tenant_id"])
    op.create_index("ix_midtrans_payments_business_reference_id", "midtrans_payments", ["business_reference_id"])
    op.create_index("ix_midtrans_payment_tenant_status", "midtrans_payments", ["tenant_id", "status"])

    op.create_table(
        "midtrans_webhook_events",
        sa.Column("id", sa.String(36), primary_key=True),
        sa.Column("payment_id", sa.String(36), sa.ForeignKey("midtrans_payments.id", ondelete="CASCADE"), nullable=False),
        sa.Column("event_key", sa.String(64), nullable=False, unique=True),
        sa.Column("transaction_status", sa.String(30), nullable=True),
        sa.Column("status_code", sa.String(10), nullable=True),
        sa.Column("gross_amount", sa.String(40), nullable=True),
        sa.Column("fraud_status", sa.String(30), nullable=True),
        sa.Column("received_at", sa.DateTime(), nullable=False),
        sa.Column("processed_at", sa.DateTime(), nullable=True),
        sa.Column("result", sa.JSON(), nullable=True),
    )
    op.create_index("ix_midtrans_webhook_events_payment_id", "midtrans_webhook_events", ["payment_id"])


def downgrade() -> None:
    op.drop_index("ix_midtrans_webhook_events_payment_id", table_name="midtrans_webhook_events")
    op.drop_table("midtrans_webhook_events")
    op.drop_index("ix_midtrans_payment_tenant_status", table_name="midtrans_payments")
    op.drop_index("ix_midtrans_payments_business_reference_id", table_name="midtrans_payments")
    op.drop_index("ix_midtrans_payments_tenant_id", table_name="midtrans_payments")
    op.drop_table("midtrans_payments")
    op.drop_index("ix_tenant_payment_gateways_tenant_id", table_name="tenant_payment_gateways")
    op.drop_table("tenant_payment_gateways")
