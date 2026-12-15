"""Legacy runs cover all stored data and have no recorded period."""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op

from aidss_trader.db.base import SCHEMA

revision = "0014_backtest_window"
down_revision = "0013_builder_review"
branch_labels = None
depends_on = None


def upgrade() -> None:
    bind = op.get_bind()
    schema = SCHEMA if bind.dialect.name == "postgresql" else None
    columns = {c["name"] for c in sa.inspect(bind).get_columns("backtest_run", schema=schema)}
    for column in (
        sa.Column("window", sa.String(12), nullable=True),
        sa.Column("period_start", sa.DateTime(timezone=True), nullable=True),
        sa.Column("period_end", sa.DateTime(timezone=True), nullable=True),
    ):
        if column.name not in columns:
            op.add_column("backtest_run", column, schema=schema)


def downgrade() -> None:
    # Older versions ignore the columns. Keep the evidence on rollback.
    pass
