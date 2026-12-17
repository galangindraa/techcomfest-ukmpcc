"""Add logo_url to tenants and image_url to products.

Revision ID: 20261119_05
Revises: 20261118_04
"""
from typing import Sequence, Union
from alembic import op
import sqlalchemy as sa

revision: str = "20261119_05"
down_revision: Union[str, Sequence[str], None] = "20261118_04"
branch_labels = None
depends_on = None


def upgrade() -> None:
    conn = op.get_bind()
    insp = sa.inspect(conn)
    tenant_cols = [c["name"] for c in insp.get_columns("tenants")]
    if "logo_url" not in tenant_cols:
        op.add_column("tenants", sa.Column("logo_url", sa.String(500), nullable=True))

    product_cols = [c["name"] for c in insp.get_columns("products")]
    if "image_url" not in product_cols:
        op.add_column("products", sa.Column("image_url", sa.String(500), nullable=True))


def downgrade() -> None:
    op.drop_column("products", "image_url")
    op.drop_column("tenants", "logo_url")
