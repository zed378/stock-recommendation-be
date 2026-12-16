"""Stock-pick shadow tracking models (Spec D1 / Task P2-A).

Additive analysis-only tables for reproducible public-records shadow tracking
of IDX screener picks. Every row carries ``origin = 'public_records_simulation'``.
Observations, source bar snapshots, benchmarks, outcomes, and audit events are
immutable; only ``stock_pick_runs`` operational state/checkpoint/lease fields
are mutable, and every run admission or mutation requires an audit event in the
same transaction.

Precision choices:
- Prices: ``Numeric(24, 8)``, matching ``daily_trading_summaries``.
- Volume and traded value: ``Numeric(28, 2)``, matching ``daily_trading_summaries``.
- Returns, ratios, scores, and coverage: ``Numeric(28, 12)`` (16 integer digits
  and 12 fractional percentage digits, i.e. 1e-14 return fraction). Wide enough
  for extreme unadjusted raw moves without overflow and fine enough to avoid
  rounding distortion before cohort aggregation.
- Fee percentages: ``Numeric(12, 6)``.
"""

from __future__ import annotations

import uuid
from datetime import date, datetime
from decimal import Decimal
from enum import StrEnum
from typing import Any

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    event,
)
from sqlalchemy import inspect as sa_inspect
from sqlalchemy.orm import Mapped, ORMExecuteState, Session, mapped_column

from aidss.db.base import Base, enum_column, new_uuid, utcnow

#: Fixed provenance label for every row in the stock-pick shadow tracking tables.
STOCK_PICK_ORIGIN = "public_records_simulation"

#: Label for the equal-weight market benchmark proxy. Never IHSG.
DEFAULT_BENCHMARK_LABEL = "Equal-weight public-records proxy, net of stated costs"

PRICE_PRECISION = (24, 8)
VOLUME_PRECISION = (28, 2)
RETURN_PRECISION = (28, 12)
FEE_PRECISION = (12, 6)


class StockPickStoreError(Exception):
    """Base error for stock-pick shadow-tracking storage invariants."""


class ImmutableRecordError(StockPickStoreError):
    """Raised when code attempts to update or delete an immutable shadow-tracking row."""


class AuditRequiredError(StockPickStoreError):
    """Raised when a run is admitted or mutated without a matching audit event."""


class StockPickRunMode(StrEnum):
    REPLAY = "replay"
    FORWARD = "forward"


class StockPickRunStatus(StrEnum):
    PENDING = "pending"
    RUNNING = "running"
    PAUSED = "paused"
    COMPLETED = "completed"
    FAILED = "failed"


class StockPickRun(Base):
    """Execution record for one replay or forward shadow-tracking run.

    Registration, version, and source snapshot fields are frozen at admission.
    Only operational state (status, checkpoint, worker lease, progress counts,
    timestamps, last_error) may change, and every change writes an audit event
    in the same transaction.
    """

    __tablename__ = "stock_pick_runs"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    mode: Mapped[StockPickRunMode] = mapped_column(
        enum_column(StockPickRunMode, length=16), index=True
    )
    request_key: Mapped[str] = mapped_column(String(200))
    analysis_version: Mapped[str] = mapped_column(String(120), index=True)
    source_snapshot_id: Mapped[uuid.UUID] = mapped_column(index=True)
    source_snapshot_fingerprint: Mapped[str] = mapped_column(String(128))
    registration_config: Mapped[dict[str, Any]] = mapped_column(default=dict)
    registration_fingerprint: Mapped[str] = mapped_column(String(128))
    code_version: Mapped[str] = mapped_column(String(120))
    criteria_version: Mapped[str] = mapped_column(String(120))
    outcome_version: Mapped[str] = mapped_column(String(120))
    guard_version: Mapped[str] = mapped_column(String(120))
    band_rules_version: Mapped[str] = mapped_column(String(120))
    range_start: Mapped[date | None] = mapped_column(default=None)
    range_end: Mapped[date | None] = mapped_column(default=None)
    source_cutoff_date: Mapped[date | None] = mapped_column(default=None)

    status: Mapped[StockPickRunStatus] = mapped_column(
        enum_column(StockPickRunStatus, length=20),
        default=StockPickRunStatus.PENDING,
        index=True,
    )
    checkpoint: Mapped[dict[str, Any] | None] = mapped_column(default=None)

    #: Active worker ownership lease; prevents two workers from owning one run.
    worker_lease_owner: Mapped[str | None] = mapped_column(String(120), default=None)
    worker_lease_expires_at: Mapped[datetime | None] = mapped_column(default=None, index=True)

    considered_count: Mapped[int] = mapped_column(Integer, default=0)
    completed_count: Mapped[int] = mapped_column(Integer, default=0)
    unresolved_count: Mapped[int] = mapped_column(Integer, default=0)
    excluded_count: Mapped[int] = mapped_column(Integer, default=0)

    started_at: Mapped[datetime | None] = mapped_column(default=None)
    finished_at: Mapped[datetime | None] = mapped_column(default=None)
    last_error: Mapped[str | None] = mapped_column(Text, default=None)

    created_at: Mapped[datetime] = mapped_column(default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(default=utcnow, onupdate=utcnow)

    __table_args__ = (
        UniqueConstraint("request_key", name="uq_stock_pick_runs_request_key"),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_runs_origin",
        ),
        Index("ix_stock_pick_runs_mode_status", "mode", "status"),
    )


class StockPickSourceBar(Base):
    """Immutable snapshot of a raw daily summary bar used by a shadow-tracking run.

    Preserves raw nullable values and zero-volume sessions as observed in source
    records; absent values stay NULL rather than being coerced to zero.
    """

    __tablename__ = "stock_pick_source_bars"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_runs.id", ondelete="RESTRICT"), index=True
    )
    source_snapshot_id: Mapped[uuid.UUID] = mapped_column(index=True)
    ticker: Mapped[str] = mapped_column(String(20), index=True)
    session_date: Mapped[date] = mapped_column(index=True)

    open_price: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    high: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    low: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    close: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    previous_close: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    volume: Mapped[Decimal | None] = mapped_column(Numeric(*VOLUME_PRECISION), default=None)
    value: Mapped[Decimal | None] = mapped_column(Numeric(*VOLUME_PRECISION), default=None)

    source_fetched_at: Mapped[datetime | None] = mapped_column(default=None)
    is_missing_row: Mapped[bool] = mapped_column(Boolean, default=False)
    validation_flags: Mapped[list[Any]] = mapped_column(default=list)
    input_fingerprint: Mapped[str] = mapped_column(String(128))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        UniqueConstraint(
            "source_snapshot_id",
            "ticker",
            "session_date",
            name="uq_stock_pick_source_bars_identity",
        ),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_source_bars_origin",
        ),
        Index("ix_stock_pick_source_bars_snapshot_date", "source_snapshot_id", "session_date"),
    )


class StockPickObservation(Base):
    """Immutable point-in-time screener observation for one issuer and native horizon."""

    __tablename__ = "stock_pick_observations"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_runs.id", ondelete="RESTRICT"), index=True
    )
    analysis_version: Mapped[str] = mapped_column(String(120), index=True)
    source_snapshot_id: Mapped[uuid.UUID] = mapped_column(index=True)
    session_date: Mapped[date] = mapped_column(index=True)
    ticker: Mapped[str] = mapped_column(String(20), index=True)
    screener_horizon: Mapped[str] = mapped_column(String(16))

    eligibility_reason: Mapped[str] = mapped_column(String(64))
    met_keys: Mapped[list[Any]] = mapped_column(default=list)
    unmet_keys: Mapped[list[Any]] = mapped_column(default=list)
    unevaluable_keys: Mapped[list[Any]] = mapped_column(default=list)
    frozen_weights: Mapped[dict[str, Any]] = mapped_column(default=dict)

    score: Mapped[Decimal | None] = mapped_column(Numeric(*RETURN_PRECISION), default=None)
    reachable_ceiling: Mapped[Decimal | None] = mapped_column(
        Numeric(*RETURN_PRECISION), default=None
    )
    ratio: Mapped[Decimal | None] = mapped_column(Numeric(*RETURN_PRECISION), default=None)
    score_band: Mapped[str | None] = mapped_column(String(32), default=None)
    deterministic_rank: Mapped[int | None] = mapped_column(Integer, default=None)
    in_top_n: Mapped[bool] = mapped_column(Boolean, default=False)
    #: Provenance only; simulation entry uses the next session's open.
    pick_close: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)

    criteria_version: Mapped[str] = mapped_column(String(120))
    guard_flags: Mapped[list[Any]] = mapped_column(default=list)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        UniqueConstraint(
            "analysis_version",
            "source_snapshot_id",
            "session_date",
            "ticker",
            "screener_horizon",
            name="uq_stock_pick_observations_identity",
        ),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_observations_origin",
        ),
        Index(
            "ix_stock_pick_obs_version_session_horizon",
            "analysis_version",
            "session_date",
            "screener_horizon",
        ),
    )


class StockPickBenchmark(Base):
    """Immutable equal-weight public-records benchmark proxy for one entry/exit window."""

    __tablename__ = "stock_pick_benchmarks"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_runs.id", ondelete="RESTRICT"), index=True
    )
    analysis_version: Mapped[str] = mapped_column(String(120), index=True)
    source_snapshot_id: Mapped[uuid.UUID] = mapped_column(index=True)
    entry_session_date: Mapped[date] = mapped_column(index=True)
    exit_session_date: Mapped[date] = mapped_column(index=True)
    horizon_sessions: Mapped[int] = mapped_column(Integer)

    benchmark_label: Mapped[str] = mapped_column(String(120), default=DEFAULT_BENCHMARK_LABEL)
    buy_fee_pct: Mapped[Decimal] = mapped_column(Numeric(*FEE_PRECISION))
    sell_fee_pct: Mapped[Decimal] = mapped_column(Numeric(*FEE_PRECISION))
    outcome_version: Mapped[str] = mapped_column(String(120))
    guard_version: Mapped[str] = mapped_column(String(120))

    component_tickers: Mapped[list[Any]] = mapped_column(default=list)
    component_returns: Mapped[dict[str, Any]] = mapped_column(default=dict)
    components_fingerprint: Mapped[str] = mapped_column(String(128))
    eligible_count: Mapped[int] = mapped_column(Integer)
    excluded_count: Mapped[int] = mapped_column(Integer)
    exclusion_reasons: Mapped[dict[str, Any]] = mapped_column(default=dict)
    coverage: Mapped[Decimal | None] = mapped_column(Numeric(*RETURN_PRECISION), default=None)
    proxy_return_pct: Mapped[Decimal | None] = mapped_column(
        Numeric(*RETURN_PRECISION), default=None
    )
    availability_reason: Mapped[str] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        UniqueConstraint(
            "analysis_version",
            "source_snapshot_id",
            "entry_session_date",
            "exit_session_date",
            "horizon_sessions",
            name="uq_stock_pick_benchmarks_identity",
        ),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_benchmarks_origin",
        ),
        CheckConstraint(
            "horizon_sessions >= 1",
            name="ck_stock_pick_benchmarks_horizon_positive",
        ),
    )


class StockPickOutcome(Base):
    """Immutable simulated outcome revision for one observation and measurement horizon.

    Pending outcomes mature by appending a higher ``evaluation_revision`` that
    points back to the prior revision via ``supersedes_outcome_id``. Reads
    select the latest revision at an explicit ``evaluated_as_of`` cutoff so
    revisions are never double-counted as separate samples.
    """

    __tablename__ = "stock_pick_outcomes"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_runs.id", ondelete="RESTRICT"), index=True
    )
    observation_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_observations.id", ondelete="RESTRICT"), index=True
    )
    horizon_sessions: Mapped[int] = mapped_column(Integer)
    evaluation_revision: Mapped[int] = mapped_column(Integer)
    evaluated_as_of: Mapped[date] = mapped_column(index=True)
    source_revision_fingerprint: Mapped[str] = mapped_column(String(128))
    entry_session_date: Mapped[date | None] = mapped_column(default=None)
    exit_session_date: Mapped[date | None] = mapped_column(default=None)

    #: Exact PickOutcome contract fields.
    entered: Mapped[bool] = mapped_column(Boolean)
    reason: Mapped[str] = mapped_column(String(64))
    entry_price: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    exit_price: Mapped[Decimal | None] = mapped_column(Numeric(*PRICE_PRECISION), default=None)
    net_return_pct: Mapped[Decimal | None] = mapped_column(Numeric(*RETURN_PRECISION), default=None)
    benchmark_return_pct: Mapped[Decimal | None] = mapped_column(
        Numeric(*RETURN_PRECISION), default=None
    )
    excess_return_pct: Mapped[Decimal | None] = mapped_column(
        Numeric(*RETURN_PRECISION), default=None
    )

    #: Wrapper provenance and data-quality metadata (separate from PickOutcome).
    benchmark_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stock_pick_benchmarks.id", ondelete="RESTRICT"), default=None, index=True
    )
    data_quality_exclusion_reason: Mapped[str | None] = mapped_column(String(64), default=None)
    guard_flags: Mapped[list[Any]] = mapped_column(default=list)
    supersedes_outcome_id: Mapped[uuid.UUID | None] = mapped_column(
        ForeignKey("stock_pick_outcomes.id", ondelete="RESTRICT"), default=None
    )
    outcome_version: Mapped[str] = mapped_column(String(120))
    guard_version: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        UniqueConstraint(
            "observation_id",
            "horizon_sessions",
            "evaluation_revision",
            name="uq_stock_pick_outcomes_identity",
        ),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_outcomes_origin",
        ),
        CheckConstraint(
            "horizon_sessions >= 1",
            name="ck_stock_pick_outcomes_horizon_positive",
        ),
        CheckConstraint(
            "evaluation_revision >= 1",
            name="ck_stock_pick_outcomes_revision_positive",
        ),
        Index(
            "ix_stock_pick_outcomes_obs_horizon_asof",
            "observation_id",
            "horizon_sessions",
            "evaluated_as_of",
        ),
    )


class StockPickAuditEvent(Base):
    """Append-only audit record for every run admission, chunk, state change, or setting change."""

    __tablename__ = "stock_pick_audit_events"

    id: Mapped[uuid.UUID] = mapped_column(primary_key=True, default=new_uuid)
    origin: Mapped[str] = mapped_column(String(40), default=STOCK_PICK_ORIGIN)
    run_id: Mapped[uuid.UUID] = mapped_column(
        ForeignKey("stock_pick_runs.id", ondelete="RESTRICT"), index=True
    )
    event_key: Mapped[str] = mapped_column(String(200))
    event_type: Mapped[str] = mapped_column(String(64), index=True)
    actor: Mapped[str] = mapped_column(String(120))
    request_key: Mapped[str | None] = mapped_column(String(200), default=None)
    chunk_key: Mapped[str | None] = mapped_column(String(200), default=None)
    registration_fingerprint: Mapped[str] = mapped_column(String(128))
    source_snapshot_fingerprint: Mapped[str] = mapped_column(String(128))
    counts: Mapped[dict[str, Any]] = mapped_column(default=dict)
    error_classification: Mapped[str | None] = mapped_column(String(120), default=None)
    details: Mapped[dict[str, Any]] = mapped_column(default=dict)
    occurred_at: Mapped[datetime] = mapped_column(default=utcnow)
    created_at: Mapped[datetime] = mapped_column(default=utcnow)

    __table_args__ = (
        UniqueConstraint("run_id", "event_key", name="uq_stock_pick_audit_events_identity"),
        CheckConstraint(
            f"origin = '{STOCK_PICK_ORIGIN}'",
            name="ck_stock_pick_audit_events_origin",
        ),
        Index("ix_stock_pick_audit_run_occurred", "run_id", "occurred_at"),
    )


# --- Trigger-free immutability & audit guards ------------------------------

IMMUTABLE_STOCK_PICK_MODELS = (
    StockPickSourceBar,
    StockPickObservation,
    StockPickBenchmark,
    StockPickOutcome,
    StockPickAuditEvent,
)

IMMUTABLE_STOCK_PICK_TABLES = frozenset(m.__tablename__ for m in IMMUTABLE_STOCK_PICK_MODELS)

STOCK_PICK_RUN_FROZEN_COLUMNS = frozenset(
    {
        "id",
        "origin",
        "mode",
        "request_key",
        "analysis_version",
        "source_snapshot_id",
        "source_snapshot_fingerprint",
        "registration_config",
        "registration_fingerprint",
        "code_version",
        "criteria_version",
        "outcome_version",
        "guard_version",
        "band_rules_version",
        "range_start",
        "range_end",
        "source_cutoff_date",
        "created_at",
    }
)


@event.listens_for(Session, "before_flush")
def _guard_stock_pick_before_flush(
    session: Session,
    flush_context: Any,
    instances: Any,
) -> None:
    """Enforce immutability and transactional audit coverage without DB triggers."""
    for obj in session.dirty:
        if isinstance(obj, IMMUTABLE_STOCK_PICK_MODELS) and session.is_modified(
            obj, include_collections=False
        ):
            raise ImmutableRecordError(
                f"{type(obj).__name__} rows are immutable and cannot be updated"
            )
        if isinstance(obj, StockPickRun) and session.is_modified(obj, include_collections=False):
            insp = sa_inspect(obj)
            for col in STOCK_PICK_RUN_FROZEN_COLUMNS:
                if insp.attrs[col].history.has_changes():
                    raise ImmutableRecordError(
                        f"StockPickRun.{col} is frozen and cannot be modified"
                    )

    for obj in session.deleted:
        if isinstance(obj, (*IMMUTABLE_STOCK_PICK_MODELS, StockPickRun)):
            raise ImmutableRecordError(
                f"{type(obj).__name__} rows are append-only and cannot be deleted"
            )

    for obj in session.new:
        if isinstance(obj, (*IMMUTABLE_STOCK_PICK_MODELS, StockPickRun)):
            if obj.origin is not None and obj.origin != STOCK_PICK_ORIGIN:
                raise ValueError(
                    f"{type(obj).__name__}.origin must be {STOCK_PICK_ORIGIN!r}, got {obj.origin!r}"
                )

    new_runs = [obj for obj in session.new if isinstance(obj, StockPickRun)]
    dirty_runs = [
        obj
        for obj in session.dirty
        if isinstance(obj, StockPickRun) and session.is_modified(obj, include_collections=False)
    ]
    if new_runs or dirty_runs:
        audited_run_ids = {
            obj.run_id
            for obj in session.new
            if isinstance(obj, StockPickAuditEvent) and obj.run_id is not None
        }
        for run in new_runs:
            if run.id is None or run.id not in audited_run_ids:
                raise AuditRequiredError(
                    "StockPickRun cannot be admitted without a StockPickAuditEvent "
                    "in the same transaction"
                )
        for run in dirty_runs:
            if run.id not in audited_run_ids:
                raise AuditRequiredError(
                    "Every StockPickRun state or checkpoint mutation must write a "
                    "StockPickAuditEvent in the same transaction"
                )


@event.listens_for(Session, "do_orm_execute")
def _guard_stock_pick_execute(orm_execute_state: ORMExecuteState) -> None:
    """Block Core UPDATEs on immutable stock-pick tables and unaudited run updates."""
    if not orm_execute_state.is_update:
        return
    table = getattr(orm_execute_state.statement, "table", None)
    table_name = getattr(table, "name", None)
    if table_name in IMMUTABLE_STOCK_PICK_TABLES:
        raise ImmutableRecordError(f"Table {table_name!r} is immutable and cannot be updated")
    if table_name == StockPickRun.__tablename__ and not orm_execute_state.execution_options.get(
        "_stock_pick_audited", False
    ):
        raise AuditRequiredError(
            "Direct UPDATE on stock_pick_runs is forbidden; use an audited repository mutation"
        )
