"""stock_pick_* shadow tracking tables (Spec D1 / Task P2-A)

Revision ID: b7e4c2a91f03
Revises: a1b2c3d4e5f6
Create Date: 2026-12-16 17:10:00.000000
"""

from __future__ import annotations

from collections.abc import Sequence

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

import aidss.db.base

revision: str = "b7e4c2a91f03"
down_revision: str | None = "a1b2c3d4e5f6"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _json_variant() -> sa.types.TypeEngine:
    return sa.JSON().with_variant(postgresql.JSONB(astext_type=sa.Text()), "postgresql")


def upgrade() -> None:
    op.create_table(
        "stock_pick_runs",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column(
            "mode",
            sa.Enum(
                "replay",
                "forward",
                name="stockpickrunmode",
                native_enum=False,
                length=16,
            ),
            nullable=False,
        ),
        sa.Column("request_key", sa.String(length=200), nullable=False),
        sa.Column("analysis_version", sa.String(length=120), nullable=False),
        sa.Column("source_snapshot_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("source_snapshot_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("registration_config", _json_variant(), nullable=False),
        sa.Column("registration_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("code_version", sa.String(length=120), nullable=False),
        sa.Column("criteria_version", sa.String(length=120), nullable=False),
        sa.Column("outcome_version", sa.String(length=120), nullable=False),
        sa.Column("guard_version", sa.String(length=120), nullable=False),
        sa.Column("band_rules_version", sa.String(length=120), nullable=False),
        sa.Column("range_start", sa.Date(), nullable=True),
        sa.Column("range_end", sa.Date(), nullable=True),
        sa.Column("source_cutoff_date", sa.Date(), nullable=True),
        sa.Column(
            "status",
            sa.Enum(
                "pending",
                "running",
                "paused",
                "completed",
                "failed",
                name="stockpickrunstatus",
                native_enum=False,
                length=20,
            ),
            nullable=False,
        ),
        sa.Column("checkpoint", _json_variant(), nullable=True),
        sa.Column("worker_lease_owner", sa.String(length=120), nullable=True),
        sa.Column(
            "worker_lease_expires_at",
            aidss.db.base.UTCDateTime(timezone=True),
            nullable=True,
        ),
        sa.Column("considered_count", sa.Integer(), nullable=False),
        sa.Column("completed_count", sa.Integer(), nullable=False),
        sa.Column("unresolved_count", sa.Integer(), nullable=False),
        sa.Column("excluded_count", sa.Integer(), nullable=False),
        sa.Column("started_at", aidss.db.base.UTCDateTime(timezone=True), nullable=True),
        sa.Column("finished_at", aidss.db.base.UTCDateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.Column("updated_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_runs_origin",
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("request_key", name="uq_stock_pick_runs_request_key"),
    )
    op.create_index("ix_stock_pick_runs_mode_status", "stock_pick_runs", ["mode", "status"])
    op.create_index(op.f("ix_stock_pick_runs_mode"), "stock_pick_runs", ["mode"])
    op.create_index(
        op.f("ix_stock_pick_runs_analysis_version"),
        "stock_pick_runs",
        ["analysis_version"],
    )
    op.create_index(
        op.f("ix_stock_pick_runs_source_snapshot_id"),
        "stock_pick_runs",
        ["source_snapshot_id"],
    )
    op.create_index(op.f("ix_stock_pick_runs_status"), "stock_pick_runs", ["status"])
    op.create_index(
        op.f("ix_stock_pick_runs_worker_lease_expires_at"),
        "stock_pick_runs",
        ["worker_lease_expires_at"],
    )

    op.create_table(
        "stock_pick_source_bars",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column("run_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("source_snapshot_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("ticker", sa.String(length=20), nullable=False),
        sa.Column("session_date", sa.Date(), nullable=False),
        sa.Column("open_price", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("high", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("low", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("close", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("previous_close", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("volume", sa.Numeric(precision=28, scale=2), nullable=True),
        sa.Column("value", sa.Numeric(precision=28, scale=2), nullable=True),
        sa.Column(
            "source_fetched_at",
            aidss.db.base.UTCDateTime(timezone=True),
            nullable=True,
        ),
        sa.Column("is_missing_row", sa.Boolean(), nullable=False),
        sa.Column("validation_flags", _json_variant(), nullable=False),
        sa.Column("input_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_source_bars_origin",
        ),
        sa.ForeignKeyConstraint(["run_id"], ["stock_pick_runs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "source_snapshot_id",
            "ticker",
            "session_date",
            name="uq_stock_pick_source_bars_identity",
        ),
    )
    op.create_index(
        "ix_stock_pick_source_bars_snapshot_date",
        "stock_pick_source_bars",
        ["source_snapshot_id", "session_date"],
    )
    op.create_index(
        op.f("ix_stock_pick_source_bars_run_id"),
        "stock_pick_source_bars",
        ["run_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_source_bars_source_snapshot_id"),
        "stock_pick_source_bars",
        ["source_snapshot_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_source_bars_ticker"),
        "stock_pick_source_bars",
        ["ticker"],
    )
    op.create_index(
        op.f("ix_stock_pick_source_bars_session_date"),
        "stock_pick_source_bars",
        ["session_date"],
    )

    op.create_table(
        "stock_pick_observations",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column("run_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("analysis_version", sa.String(length=120), nullable=False),
        sa.Column("source_snapshot_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("session_date", sa.Date(), nullable=False),
        sa.Column("ticker", sa.String(length=20), nullable=False),
        sa.Column("screener_horizon", sa.String(length=16), nullable=False),
        sa.Column("eligibility_reason", sa.String(length=64), nullable=False),
        sa.Column("met_keys", _json_variant(), nullable=False),
        sa.Column("unmet_keys", _json_variant(), nullable=False),
        sa.Column("unevaluable_keys", _json_variant(), nullable=False),
        sa.Column("frozen_weights", _json_variant(), nullable=False),
        sa.Column("score", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("reachable_ceiling", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("ratio", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("score_band", sa.String(length=32), nullable=True),
        sa.Column("deterministic_rank", sa.Integer(), nullable=True),
        sa.Column("in_top_n", sa.Boolean(), nullable=False),
        sa.Column("pick_close", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("criteria_version", sa.String(length=120), nullable=False),
        sa.Column("guard_flags", _json_variant(), nullable=False),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_observations_origin",
        ),
        sa.ForeignKeyConstraint(["run_id"], ["stock_pick_runs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "analysis_version",
            "source_snapshot_id",
            "session_date",
            "ticker",
            "screener_horizon",
            name="uq_stock_pick_observations_identity",
        ),
    )
    op.create_index(
        "ix_stock_pick_obs_version_session_horizon",
        "stock_pick_observations",
        ["analysis_version", "session_date", "screener_horizon"],
    )
    op.create_index(
        op.f("ix_stock_pick_observations_run_id"),
        "stock_pick_observations",
        ["run_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_observations_analysis_version"),
        "stock_pick_observations",
        ["analysis_version"],
    )
    op.create_index(
        op.f("ix_stock_pick_observations_source_snapshot_id"),
        "stock_pick_observations",
        ["source_snapshot_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_observations_session_date"),
        "stock_pick_observations",
        ["session_date"],
    )
    op.create_index(
        op.f("ix_stock_pick_observations_ticker"),
        "stock_pick_observations",
        ["ticker"],
    )

    op.create_table(
        "stock_pick_benchmarks",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column("run_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("analysis_version", sa.String(length=120), nullable=False),
        sa.Column("source_snapshot_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("entry_session_date", sa.Date(), nullable=False),
        sa.Column("exit_session_date", sa.Date(), nullable=False),
        sa.Column("horizon_sessions", sa.Integer(), nullable=False),
        sa.Column("benchmark_label", sa.String(length=120), nullable=False),
        sa.Column("buy_fee_pct", sa.Numeric(precision=12, scale=6), nullable=False),
        sa.Column("sell_fee_pct", sa.Numeric(precision=12, scale=6), nullable=False),
        sa.Column("outcome_version", sa.String(length=120), nullable=False),
        sa.Column("guard_version", sa.String(length=120), nullable=False),
        sa.Column("component_tickers", _json_variant(), nullable=False),
        sa.Column("component_returns", _json_variant(), nullable=False),
        sa.Column("components_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("eligible_count", sa.Integer(), nullable=False),
        sa.Column("excluded_count", sa.Integer(), nullable=False),
        sa.Column("exclusion_reasons", _json_variant(), nullable=False),
        sa.Column("coverage", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("proxy_return_pct", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("availability_reason", sa.String(length=64), nullable=False),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_benchmarks_origin",
        ),
        sa.CheckConstraint(
            "horizon_sessions >= 1",
            name="ck_stock_pick_benchmarks_horizon_positive",
        ),
        sa.ForeignKeyConstraint(["run_id"], ["stock_pick_runs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "analysis_version",
            "source_snapshot_id",
            "entry_session_date",
            "exit_session_date",
            "horizon_sessions",
            name="uq_stock_pick_benchmarks_identity",
        ),
    )
    op.create_index(
        op.f("ix_stock_pick_benchmarks_run_id"),
        "stock_pick_benchmarks",
        ["run_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_benchmarks_analysis_version"),
        "stock_pick_benchmarks",
        ["analysis_version"],
    )
    op.create_index(
        op.f("ix_stock_pick_benchmarks_source_snapshot_id"),
        "stock_pick_benchmarks",
        ["source_snapshot_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_benchmarks_entry_session_date"),
        "stock_pick_benchmarks",
        ["entry_session_date"],
    )
    op.create_index(
        op.f("ix_stock_pick_benchmarks_exit_session_date"),
        "stock_pick_benchmarks",
        ["exit_session_date"],
    )

    op.create_table(
        "stock_pick_outcomes",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column("run_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("observation_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("horizon_sessions", sa.Integer(), nullable=False),
        sa.Column("evaluation_revision", sa.Integer(), nullable=False),
        sa.Column("evaluated_as_of", sa.Date(), nullable=False),
        sa.Column("source_revision_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("entry_session_date", sa.Date(), nullable=True),
        sa.Column("exit_session_date", sa.Date(), nullable=True),
        sa.Column("entered", sa.Boolean(), nullable=False),
        sa.Column("reason", sa.String(length=64), nullable=False),
        sa.Column("entry_price", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("exit_price", sa.Numeric(precision=24, scale=8), nullable=True),
        sa.Column("net_return_pct", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("benchmark_return_pct", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("excess_return_pct", sa.Numeric(precision=28, scale=12), nullable=True),
        sa.Column("benchmark_id", aidss.db.base.GUID(), nullable=True),
        sa.Column("data_quality_exclusion_reason", sa.String(length=64), nullable=True),
        sa.Column("guard_flags", _json_variant(), nullable=False),
        sa.Column("supersedes_outcome_id", aidss.db.base.GUID(), nullable=True),
        sa.Column("outcome_version", sa.String(length=120), nullable=False),
        sa.Column("guard_version", sa.String(length=120), nullable=False),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_outcomes_origin",
        ),
        sa.CheckConstraint(
            "horizon_sessions >= 1",
            name="ck_stock_pick_outcomes_horizon_positive",
        ),
        sa.CheckConstraint(
            "evaluation_revision >= 1",
            name="ck_stock_pick_outcomes_revision_positive",
        ),
        sa.ForeignKeyConstraint(
            ["benchmark_id"], ["stock_pick_benchmarks.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(
            ["observation_id"], ["stock_pick_observations.id"], ondelete="RESTRICT"
        ),
        sa.ForeignKeyConstraint(["run_id"], ["stock_pick_runs.id"], ondelete="RESTRICT"),
        sa.ForeignKeyConstraint(
            ["supersedes_outcome_id"], ["stock_pick_outcomes.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "observation_id",
            "horizon_sessions",
            "evaluation_revision",
            name="uq_stock_pick_outcomes_identity",
        ),
    )
    op.create_index(
        "ix_stock_pick_outcomes_obs_horizon_asof",
        "stock_pick_outcomes",
        ["observation_id", "horizon_sessions", "evaluated_as_of"],
    )
    op.create_index(
        op.f("ix_stock_pick_outcomes_run_id"),
        "stock_pick_outcomes",
        ["run_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_outcomes_observation_id"),
        "stock_pick_outcomes",
        ["observation_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_outcomes_evaluated_as_of"),
        "stock_pick_outcomes",
        ["evaluated_as_of"],
    )
    op.create_index(
        op.f("ix_stock_pick_outcomes_benchmark_id"),
        "stock_pick_outcomes",
        ["benchmark_id"],
    )

    op.create_table(
        "stock_pick_audit_events",
        sa.Column("id", aidss.db.base.GUID(), nullable=False),
        sa.Column("origin", sa.String(length=40), nullable=False),
        sa.Column("run_id", aidss.db.base.GUID(), nullable=False),
        sa.Column("event_key", sa.String(length=200), nullable=False),
        sa.Column("event_type", sa.String(length=64), nullable=False),
        sa.Column("actor", sa.String(length=120), nullable=False),
        sa.Column("request_key", sa.String(length=200), nullable=True),
        sa.Column("chunk_key", sa.String(length=200), nullable=True),
        sa.Column("registration_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("source_snapshot_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("counts", _json_variant(), nullable=False),
        sa.Column("error_classification", sa.String(length=120), nullable=True),
        sa.Column("details", _json_variant(), nullable=False),
        sa.Column("occurred_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.Column("created_at", aidss.db.base.UTCDateTime(timezone=True), nullable=False),
        sa.CheckConstraint(
            "origin = 'public_records_simulation'",
            name="ck_stock_pick_audit_events_origin",
        ),
        sa.ForeignKeyConstraint(["run_id"], ["stock_pick_runs.id"], ondelete="RESTRICT"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("run_id", "event_key", name="uq_stock_pick_audit_events_identity"),
    )
    op.create_index(
        "ix_stock_pick_audit_run_occurred",
        "stock_pick_audit_events",
        ["run_id", "occurred_at"],
    )
    op.create_index(
        op.f("ix_stock_pick_audit_events_run_id"),
        "stock_pick_audit_events",
        ["run_id"],
    )
    op.create_index(
        op.f("ix_stock_pick_audit_events_event_type"),
        "stock_pick_audit_events",
        ["event_type"],
    )


def downgrade() -> None:
    op.drop_index(
        op.f("ix_stock_pick_audit_events_event_type"), table_name="stock_pick_audit_events"
    )
    op.drop_index(op.f("ix_stock_pick_audit_events_run_id"), table_name="stock_pick_audit_events")
    op.drop_index("ix_stock_pick_audit_run_occurred", table_name="stock_pick_audit_events")
    op.drop_table("stock_pick_audit_events")

    op.drop_index(op.f("ix_stock_pick_outcomes_benchmark_id"), table_name="stock_pick_outcomes")
    op.drop_index(op.f("ix_stock_pick_outcomes_evaluated_as_of"), table_name="stock_pick_outcomes")
    op.drop_index(op.f("ix_stock_pick_outcomes_observation_id"), table_name="stock_pick_outcomes")
    op.drop_index(op.f("ix_stock_pick_outcomes_run_id"), table_name="stock_pick_outcomes")
    op.drop_index("ix_stock_pick_outcomes_obs_horizon_asof", table_name="stock_pick_outcomes")
    op.drop_table("stock_pick_outcomes")

    op.drop_index(
        op.f("ix_stock_pick_benchmarks_exit_session_date"), table_name="stock_pick_benchmarks"
    )
    op.drop_index(
        op.f("ix_stock_pick_benchmarks_entry_session_date"), table_name="stock_pick_benchmarks"
    )
    op.drop_index(
        op.f("ix_stock_pick_benchmarks_source_snapshot_id"), table_name="stock_pick_benchmarks"
    )
    op.drop_index(
        op.f("ix_stock_pick_benchmarks_analysis_version"), table_name="stock_pick_benchmarks"
    )
    op.drop_index(op.f("ix_stock_pick_benchmarks_run_id"), table_name="stock_pick_benchmarks")
    op.drop_table("stock_pick_benchmarks")

    op.drop_index(op.f("ix_stock_pick_observations_ticker"), table_name="stock_pick_observations")
    op.drop_index(
        op.f("ix_stock_pick_observations_session_date"), table_name="stock_pick_observations"
    )
    op.drop_index(
        op.f("ix_stock_pick_observations_source_snapshot_id"),
        table_name="stock_pick_observations",
    )
    op.drop_index(
        op.f("ix_stock_pick_observations_analysis_version"), table_name="stock_pick_observations"
    )
    op.drop_index(op.f("ix_stock_pick_observations_run_id"), table_name="stock_pick_observations")
    op.drop_index("ix_stock_pick_obs_version_session_horizon", table_name="stock_pick_observations")
    op.drop_table("stock_pick_observations")

    op.drop_index(
        op.f("ix_stock_pick_source_bars_session_date"), table_name="stock_pick_source_bars"
    )
    op.drop_index(op.f("ix_stock_pick_source_bars_ticker"), table_name="stock_pick_source_bars")
    op.drop_index(
        op.f("ix_stock_pick_source_bars_source_snapshot_id"), table_name="stock_pick_source_bars"
    )
    op.drop_index(op.f("ix_stock_pick_source_bars_run_id"), table_name="stock_pick_source_bars")
    op.drop_index("ix_stock_pick_source_bars_snapshot_date", table_name="stock_pick_source_bars")
    op.drop_table("stock_pick_source_bars")

    op.drop_index(op.f("ix_stock_pick_runs_worker_lease_expires_at"), table_name="stock_pick_runs")
    op.drop_index(op.f("ix_stock_pick_runs_status"), table_name="stock_pick_runs")
    op.drop_index(op.f("ix_stock_pick_runs_source_snapshot_id"), table_name="stock_pick_runs")
    op.drop_index(op.f("ix_stock_pick_runs_analysis_version"), table_name="stock_pick_runs")
    op.drop_index(op.f("ix_stock_pick_runs_mode"), table_name="stock_pick_runs")
    op.drop_index("ix_stock_pick_runs_mode_status", table_name="stock_pick_runs")
    op.drop_table("stock_pick_runs")
