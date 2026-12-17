"""Sync missing tables and columns added after 20261120_07.

Revision ID: 20261208_08
Revises: 20261120_07
Create Date: 2026-12-08
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261208_08"
down_revision: Union[str, Sequence[str], None] = "20261120_07"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def _add_column_if_missing(table_name: str, column: sa.Column) -> None:
    conn = op.get_bind()
    existing = {c["name"] for c in sa.inspect(conn).get_columns(table_name)}
    if column.name not in existing:
        op.add_column(table_name, column)


def upgrade() -> None:
    conn = op.get_bind()
    existing_tables = set(sa.inspect(conn).get_table_names())

    # 1. Columns on users
    if "users" in existing_tables:
        _add_column_if_missing(
            "users",
            sa.Column("is_email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
        )
        _add_column_if_missing("users", sa.Column("email_verified_at", sa.DateTime(), nullable=True))
        _add_column_if_missing(
            "users",
            sa.Column("token_version", sa.Integer(), nullable=False, server_default="1"),
        )

    # 2. Columns on tenants
    if "tenants" in existing_tables:
        _add_column_if_missing("tenants", sa.Column("promo_banner_url", sa.String(500), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_description", sa.Text(), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_hours", sa.String(100), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_accent_color", sa.String(20), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_text_color", sa.String(20), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_header_bg", sa.String(50), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_page_bg", sa.String(50), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_layout", sa.String(50), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_whatsapp", sa.String(50), nullable=True))
        _add_column_if_missing("tenants", sa.Column("store_tables", sa.Text(), nullable=True))

    # 3. Columns on products
    if "products" in existing_tables:
        _add_column_if_missing(
            "products",
            sa.Column("is_delivery_available", sa.Boolean(), nullable=False, server_default=sa.true()),
        )

    # 4. Columns on customer_orders (points & Biteship delivery fields)
    if "customer_orders" in existing_tables:
        _add_column_if_missing(
            "customer_orders",
            sa.Column("points_redeemed", sa.Integer(), nullable=False, server_default="0"),
        )
        _add_column_if_missing(
            "customer_orders",
            sa.Column("points_discount", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        )
        _add_column_if_missing("customer_orders", sa.Column("delivery_address", sa.Text(), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_area_id", sa.String(120), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_postal_code", sa.String(20), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_latitude", sa.Float(), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_longitude", sa.Float(), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_note", sa.Text(), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("courier_company", sa.String(60), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("courier_type", sa.String(60), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("courier_service_name", sa.String(120), nullable=True))
        _add_column_if_missing(
            "customer_orders",
            sa.Column("shipping_fee", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
        )
        _add_column_if_missing("customer_orders", sa.Column("biteship_order_id", sa.String(120), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("biteship_tracking_id", sa.String(120), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("biteship_waybill_id", sa.String(120), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("delivery_status", sa.String(50), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("driver_name", sa.String(150), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("driver_phone", sa.String(50), nullable=True))
        _add_column_if_missing("customer_orders", sa.Column("tracking_url", sa.String(500), nullable=True))

    # 5. Missing tables
    if "auth_verification_tokens" not in existing_tables:
        op.create_table(
            "auth_verification_tokens",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("user_id", sa.String(36), sa.ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("email", sa.String(255), nullable=False, index=True),
            sa.Column("purpose", sa.String(50), nullable=False, index=True),
            sa.Column("token_hash", sa.String(128), nullable=False, unique=True, index=True),
            sa.Column("otp_code", sa.String(128), nullable=False),
            sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "attendances" not in existing_tables:
        op.create_table(
            "attendances",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("employee_name", sa.String(255), nullable=False),
            sa.Column("attendance_date", sa.Date(), nullable=False),
            sa.Column("clock_in", sa.DateTime(), nullable=True),
            sa.Column("clock_out", sa.DateTime(), nullable=True),
            sa.Column("status", sa.String(20), nullable=False, server_default="Hadir"),
            sa.Column("notes", sa.Text(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "store_customers" not in existing_tables:
        op.create_table(
            "store_customers",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("name", sa.String(255), nullable=False),
            sa.Column("phone_number", sa.String(50), nullable=False, index=True),
            sa.Column("email", sa.String(255), nullable=True),
            sa.Column("is_email_verified", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("password_hash", sa.String(255), nullable=True),
            sa.Column("membership_tier", sa.String(50), nullable=False, server_default="Silver Member"),
            sa.Column("points", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("total_orders", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("total_spent", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
            sa.Column("saved_address", sa.Text(), nullable=True),
            sa.Column("saved_area_id", sa.String(120), nullable=True),
            sa.Column("saved_postal_code", sa.String(20), nullable=True),
            sa.Column("saved_latitude", sa.Float(), nullable=True),
            sa.Column("saved_longitude", sa.Float(), nullable=True),
            sa.Column("saved_delivery_note", sa.String(500), nullable=True),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "store_customer_otps" not in existing_tables:
        op.create_table(
            "store_customer_otps",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("phone_number", sa.String(50), nullable=False, index=True),
            sa.Column("name", sa.String(255), nullable=False),
            sa.Column("email", sa.String(255), nullable=True),
            sa.Column("password_hash", sa.String(255), nullable=False),
            sa.Column("otp_hash", sa.String(128), nullable=False, index=True),
            sa.Column("auth_source", sa.String(30), nullable=False, server_default="whatsapp"),
            sa.Column("failed_attempts", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("expires_at", sa.DateTime(), nullable=False),
            sa.Column("used_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "tenant_vouchers" not in existing_tables:
        op.create_table(
            "tenant_vouchers",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("code", sa.String(50), nullable=False, index=True),
            sa.Column("title", sa.String(255), nullable=False),
            sa.Column("description", sa.Text(), nullable=True),
            sa.Column("discount_type", sa.String(20), nullable=False, server_default="PERCENT"),
            sa.Column("discount_value", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
            sa.Column("min_order", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
            sa.Column("max_discount", sa.Numeric(15, 2), nullable=True),
            sa.Column("usage_limit", sa.Integer(), nullable=True),
            sa.Column("usage_count", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("is_active", sa.Boolean(), nullable=False, server_default=sa.true()),
            sa.Column("expires_at", sa.DateTime(), nullable=True),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "customer_voucher_usages" not in existing_tables:
        op.create_table(
            "customer_voucher_usages",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("customer_id", sa.String(36), sa.ForeignKey("store_customers.id", ondelete="SET NULL"), nullable=True, index=True),
            sa.Column("customer_phone", sa.String(50), nullable=False, index=True),
            sa.Column("voucher_id", sa.String(36), sa.ForeignKey("tenant_vouchers.id", ondelete="SET NULL"), nullable=True),
            sa.Column("voucher_code", sa.String(50), nullable=False, index=True),
            sa.Column("order_id", sa.String(36), sa.ForeignKey("customer_orders.id", ondelete="SET NULL"), nullable=True),
            sa.Column("discount_amount", sa.Numeric(15, 2), nullable=False, server_default="0.00"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )

    if "tenant_delivery_configs" not in existing_tables:
        op.create_table(
            "tenant_delivery_configs",
            sa.Column("id", sa.String(36), primary_key=True),
            sa.Column("tenant_id", sa.String(36), sa.ForeignKey("tenants.id", ondelete="CASCADE"), nullable=False, index=True),
            sa.Column("provider", sa.String(40), nullable=False, server_default="biteship"),
            sa.Column("is_enabled", sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column("environment", sa.String(20), nullable=False, server_default="sandbox"),
            sa.Column("api_key_encrypted", sa.Text(), nullable=False),
            sa.Column("api_key_masked", sa.String(64), nullable=False),
            sa.Column("origin_contact_name", sa.String(150), nullable=False),
            sa.Column("origin_contact_phone", sa.String(50), nullable=False),
            sa.Column("origin_address", sa.Text(), nullable=False),
            sa.Column("origin_area_id", sa.String(120), nullable=True),
            sa.Column("origin_area_name", sa.String(255), nullable=True),
            sa.Column("origin_postal_code", sa.String(20), nullable=True),
            sa.Column("origin_latitude", sa.Float(), nullable=True),
            sa.Column("origin_longitude", sa.Float(), nullable=True),
            sa.Column("enabled_couriers", sa.String(255), nullable=False, server_default="gojek,grab"),
            sa.Column("created_at", sa.DateTime(), nullable=False),
            sa.Column("updated_at", sa.DateTime(), nullable=False),
        )


def downgrade() -> None:
    conn = op.get_bind()
    existing_tables = set(sa.inspect(conn).get_table_names())
    for table_name in (
        "tenant_delivery_configs",
        "customer_voucher_usages",
        "tenant_vouchers",
        "store_customer_otps",
        "store_customers",
        "attendances",
        "auth_verification_tokens",
    ):
        if table_name in existing_tables:
            op.drop_table(table_name)
