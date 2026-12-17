"""Add tenant subscription dates and payment activation guard.

Revision ID: 20261118_04
Revises: 20261118_03
"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "20261118_04"
down_revision: Union[str, Sequence[str], None] = "20261118_03"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("tenants", sa.Column("subscription_started_at", sa.DateTime(), nullable=True))
    op.add_column("tenants", sa.Column("subscription_expires_at", sa.DateTime(), nullable=True))
    op.add_column("midtrans_payments", sa.Column("subscription_applied_at", sa.DateTime(), nullable=True))


def downgrade() -> None:
    op.drop_column("midtrans_payments", "subscription_applied_at")
    op.drop_column("tenants", "subscription_expires_at")
    op.drop_column("tenants", "subscription_started_at")
