"""Repository functions for stock-pick shadow tracking (Spec D1 / Task P2-A).

Takes a SQLAlchemy ``Session`` and primitive / ``Decimal`` / ``date`` / ``UUID``
arguments. Contains no HTTP, no job registration, no scheduling, and no imports
from ``aidss_trader`` or ``aidss_signals``.

Immutability contract:
- ``stock_pick_source_bars``, ``stock_pick_observations``,
  ``stock_pick_benchmarks``, ``stock_pick_outcomes``, and
  ``stock_pick_audit_events`` expose insert and read operations only.
- Only ``stock_pick_runs`` operational state/checkpoint/lease fields are
  mutable, and every admission or mutation writes a ``stock_pick_audit_events``
  row in the same transaction.
"""

from __future__ import annotations

import uuid
from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from typing import Any

from sqlalchemy import func, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from aidss.db.base import new_uuid, utcnow
from aidss.db.models.stock_picks import (
    DEFAULT_BENCHMARK_LABEL,
    STOCK_PICK_ORIGIN,
    AuditRequiredError,
    ImmutableRecordError,
    StockPickAuditEvent,
    StockPickBenchmark,
    StockPickObservation,
    StockPickOutcome,
    StockPickRun,
    StockPickRunMode,
    StockPickRunStatus,
    StockPickSourceBar,
    StockPickStoreError,
)


class FingerprintMismatchError(StockPickStoreError):
    """Raised when resume/re-admission fingerprints differ from a run's frozen plan."""


class RunLeaseError(StockPickStoreError):
    """Raised when a worker attempts to own or mutate a run without holding its live lease."""


class RunNotFoundError(StockPickStoreError):
    """Raised when a referenced ``stock_pick_runs`` row does not exist."""


class RunStateError(StockPickStoreError):
    """Raised when an operation is invalid for the run's current lifecycle status."""


@dataclass(frozen=True, slots=True)
class ChunkCommitResult:
    """Summary returned by ``commit_chunk``."""

    committed: bool
    chunk_key: str
    source_bars_inserted: int
    observations_inserted: int
    benchmarks_inserted: int
    outcomes_inserted: int
    audit_event_id: uuid.UUID


def _now_utc(now: datetime | None) -> datetime:
    if now is None:
        return utcnow()
    if now.tzinfo is None:
        raise ValueError("Timestamps must be timezone-aware UTC")
    return now.astimezone(UTC)


def _require_non_empty(value: str, field: str) -> str:
    if not isinstance(value, str) or not value.strip():
        raise ValueError(f"{field} must be a non-empty string")
    return value


def _require_decimal(value: Decimal, field: str) -> Decimal:
    if isinstance(value, bool) or not isinstance(value, Decimal):
        raise TypeError(f"{field} must be a Decimal, got {type(value).__name__}")
    if not value.is_finite():
        raise ValueError(f"{field} must be a finite Decimal, got {value!r}")
    return value


def _optional_decimal(value: Decimal | None, field: str) -> Decimal | None:
    if value is None:
        return None
    return _require_decimal(value, field)


def _coerce_mode(mode: str | StockPickRunMode) -> StockPickRunMode:
    if isinstance(mode, StockPickRunMode):
        return mode
    return StockPickRunMode(mode)


def _coerce_status(status: str | StockPickRunStatus) -> StockPickRunStatus:
    if isinstance(status, StockPickRunStatus):
        return status
    return StockPickRunStatus(status)


def _run_counts_dict(run: StockPickRun) -> dict[str, int]:
    return {
        "considered": run.considered_count,
        "completed": run.completed_count,
        "unresolved": run.unresolved_count,
        "excluded": run.excluded_count,
    }


def _check_run_fingerprints(
    run: StockPickRun,
    *,
    source_snapshot_fingerprint: str,
    registration_fingerprint: str,
    code_version: str,
    criteria_version: str,
    outcome_version: str,
    guard_version: str,
    band_rules_version: str,
    mode: StockPickRunMode | None = None,
    analysis_version: str | None = None,
    source_snapshot_id: uuid.UUID | None = None,
    range_start: date | None = None,
    range_end: date | None = None,
    source_cutoff_date: date | None = None,
    check_dates: bool = False,
) -> None:
    checks: list[tuple[str, Any, Any]] = [
        (
            "source_snapshot_fingerprint",
            run.source_snapshot_fingerprint,
            source_snapshot_fingerprint,
        ),
        ("registration_fingerprint", run.registration_fingerprint, registration_fingerprint),
        ("code_version", run.code_version, code_version),
        ("criteria_version", run.criteria_version, criteria_version),
        ("outcome_version", run.outcome_version, outcome_version),
        ("guard_version", run.guard_version, guard_version),
        ("band_rules_version", run.band_rules_version, band_rules_version),
    ]
    if mode is not None:
        checks.append(("mode", run.mode, mode))
    if analysis_version is not None:
        checks.append(("analysis_version", run.analysis_version, analysis_version))
    if source_snapshot_id is not None:
        checks.append(("source_snapshot_id", run.source_snapshot_id, source_snapshot_id))
    if check_dates:
        checks.extend(
            [
                ("range_start", run.range_start, range_start),
                ("range_end", run.range_end, range_end),
                ("source_cutoff_date", run.source_cutoff_date, source_cutoff_date),
            ]
        )

    mismatches = [
        f"{name} (stored={stored!r}, provided={provided!r})"
        for name, stored, provided in checks
        if stored != provided
    ]
    if mismatches:
        raise FingerprintMismatchError(
            "Cannot reuse or resume run with changed frozen identity/fingerprints: "
            + ", ".join(mismatches)
            + ". Start a new analysis_version instead."
        )


def _require_active_lease(run: StockPickRun, worker_id: str, now: datetime) -> None:
    if (
        run.worker_lease_owner != worker_id
        or run.worker_lease_expires_at is None
        or run.worker_lease_expires_at <= now
    ):
        raise RunLeaseError(
            f"Worker {worker_id!r} does not hold an active lease on run {run.id} "
            f"(owner={run.worker_lease_owner!r}, expires_at={run.worker_lease_expires_at!r})"
        )


def _status_event_type(status: StockPickRunStatus | None) -> str:
    if status is StockPickRunStatus.PAUSED:
        return "run_paused"
    if status is StockPickRunStatus.FAILED:
        return "run_failed"
    if status is StockPickRunStatus.COMPLETED:
        return "run_completed"
    if status is StockPickRunStatus.RUNNING:
        return "run_started"
    return "lease_released"


# --- Run admission, leasing, resume, and status transitions ----------------


def admit_run(
    session: Session,
    *,
    mode: str | StockPickRunMode,
    request_key: str,
    analysis_version: str,
    source_snapshot_id: uuid.UUID,
    source_snapshot_fingerprint: str,
    registration_config: Mapping[str, Any],
    registration_fingerprint: str,
    code_version: str,
    criteria_version: str,
    outcome_version: str,
    guard_version: str,
    band_rules_version: str,
    actor: str,
    range_start: date | None = None,
    range_end: date | None = None,
    source_cutoff_date: date | None = None,
    event_key: str | None = None,
    now: datetime | None = None,
) -> tuple[StockPickRun, bool]:
    """Admit a new run together with its mandatory admission audit row.

    Idempotent on ``request_key`` when every frozen fingerprint matches; raises
    ``FingerprintMismatchError`` if the same ``request_key`` is reused with
    different source/config/code versions.
    """
    run_mode = _coerce_mode(mode)
    request_key = _require_non_empty(request_key, "request_key")
    analysis_version = _require_non_empty(analysis_version, "analysis_version")
    source_snapshot_fingerprint = _require_non_empty(
        source_snapshot_fingerprint, "source_snapshot_fingerprint"
    )
    registration_fingerprint = _require_non_empty(
        registration_fingerprint, "registration_fingerprint"
    )
    code_version = _require_non_empty(code_version, "code_version")
    criteria_version = _require_non_empty(criteria_version, "criteria_version")
    outcome_version = _require_non_empty(outcome_version, "outcome_version")
    guard_version = _require_non_empty(guard_version, "guard_version")
    band_rules_version = _require_non_empty(band_rules_version, "band_rules_version")
    actor = _require_non_empty(actor, "actor")
    ts = _now_utc(now)

    existing = get_run_by_request_key(session, request_key)
    if existing is not None:
        _check_run_fingerprints(
            existing,
            mode=run_mode,
            analysis_version=analysis_version,
            source_snapshot_id=source_snapshot_id,
            source_snapshot_fingerprint=source_snapshot_fingerprint,
            registration_fingerprint=registration_fingerprint,
            code_version=code_version,
            criteria_version=criteria_version,
            outcome_version=outcome_version,
            guard_version=guard_version,
            band_rules_version=band_rules_version,
            range_start=range_start,
            range_end=range_end,
            source_cutoff_date=source_cutoff_date,
            check_dates=True,
        )
        return existing, False

    run_id = new_uuid()
    run = StockPickRun(
        id=run_id,
        origin=STOCK_PICK_ORIGIN,
        mode=run_mode,
        request_key=request_key,
        analysis_version=analysis_version,
        source_snapshot_id=source_snapshot_id,
        source_snapshot_fingerprint=source_snapshot_fingerprint,
        registration_config=dict(registration_config),
        registration_fingerprint=registration_fingerprint,
        code_version=code_version,
        criteria_version=criteria_version,
        outcome_version=outcome_version,
        guard_version=guard_version,
        band_rules_version=band_rules_version,
        range_start=range_start,
        range_end=range_end,
        source_cutoff_date=source_cutoff_date,
        status=StockPickRunStatus.PENDING,
        created_at=ts,
        updated_at=ts,
    )
    audit = StockPickAuditEvent(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        event_key=event_key or f"run_admitted:{request_key}",
        event_type="run_admitted",
        actor=actor,
        request_key=request_key,
        registration_fingerprint=registration_fingerprint,
        source_snapshot_fingerprint=source_snapshot_fingerprint,
        counts={"considered": 0, "completed": 0, "unresolved": 0, "excluded": 0},
        details={
            "mode": run_mode.value,
            "analysis_version": analysis_version,
            "source_snapshot_id": str(source_snapshot_id),
        },
        occurred_at=ts,
        created_at=ts,
    )
    try:
        with session.begin_nested():
            session.add(run)
            session.add(audit)
            session.flush()
    except IntegrityError:
        existing = get_run_by_request_key(session, request_key)
        if existing is None:
            raise
        _check_run_fingerprints(
            existing,
            mode=run_mode,
            analysis_version=analysis_version,
            source_snapshot_id=source_snapshot_id,
            source_snapshot_fingerprint=source_snapshot_fingerprint,
            registration_fingerprint=registration_fingerprint,
            code_version=code_version,
            criteria_version=criteria_version,
            outcome_version=outcome_version,
            guard_version=guard_version,
            band_rules_version=band_rules_version,
            range_start=range_start,
            range_end=range_end,
            source_cutoff_date=source_cutoff_date,
            check_dates=True,
        )
        return existing, False
    return run, True


def acquire_run_lease(
    session: Session,
    run_id: uuid.UUID,
    *,
    worker_id: str,
    lease_seconds: int,
    actor: str,
    event_key: str,
    now: datetime | None = None,
) -> bool:
    """Acquire or renew the exclusive worker lease for a run, audited atomically.

    Returns ``True`` if ``worker_id`` now holds the lease, or ``False`` if
    another worker currently holds an unexpired lease.
    """
    worker_id = _require_non_empty(worker_id, "worker_id")
    actor = _require_non_empty(actor, "actor")
    event_key = _require_non_empty(event_key, "event_key")
    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be positive")
    ts = _now_utc(now)
    expires_at = ts + timedelta(seconds=lease_seconds)

    run = get_run(session, run_id)
    if run is None:
        raise RunNotFoundError(f"StockPickRun {run_id} not found")
    if run.status is StockPickRunStatus.COMPLETED:
        raise RunStateError(f"StockPickRun {run_id} is already completed")

    with session.begin_nested():
        res = session.execute(
            update(StockPickRun)
            .where(
                StockPickRun.id == run_id,
                StockPickRun.status != StockPickRunStatus.COMPLETED,
                (
                    StockPickRun.worker_lease_owner.is_(None)
                    | (StockPickRun.worker_lease_owner == worker_id)
                    | (StockPickRun.worker_lease_expires_at <= ts)
                ),
            )
            .values(
                worker_lease_owner=worker_id,
                worker_lease_expires_at=expires_at,
                status=StockPickRunStatus.RUNNING,
                started_at=func.coalesce(StockPickRun.started_at, ts),
                updated_at=ts,
            )
            .execution_options(_stock_pick_audited=True)
        )
        if not res.rowcount:
            return False

        audit = StockPickAuditEvent(
            id=new_uuid(),
            origin=STOCK_PICK_ORIGIN,
            run_id=run.id,
            event_key=event_key,
            event_type="lease_acquired",
            actor=actor,
            request_key=run.request_key,
            registration_fingerprint=run.registration_fingerprint,
            source_snapshot_fingerprint=run.source_snapshot_fingerprint,
            counts=_run_counts_dict(run),
            details={"worker_id": worker_id, "lease_expires_at": expires_at.isoformat()},
            occurred_at=ts,
            created_at=ts,
        )
        session.add(audit)
        session.flush()

    session.expire(run)
    return True


def resume_run(
    session: Session,
    run_id: uuid.UUID,
    *,
    worker_id: str,
    lease_seconds: int,
    source_snapshot_fingerprint: str,
    registration_fingerprint: str,
    code_version: str,
    criteria_version: str,
    outcome_version: str,
    guard_version: str,
    band_rules_version: str,
    actor: str,
    event_key: str,
    analysis_version: str | None = None,
    source_snapshot_id: uuid.UUID | None = None,
    now: datetime | None = None,
) -> StockPickRun:
    """Verify frozen fingerprints, acquire the worker lease, and resume from checkpoint.

    Raises ``FingerprintMismatchError`` without altering the run if any frozen
    source, configuration, or code/rule fingerprint changed.
    """
    worker_id = _require_non_empty(worker_id, "worker_id")
    actor = _require_non_empty(actor, "actor")
    event_key = _require_non_empty(event_key, "event_key")
    if lease_seconds <= 0:
        raise ValueError("lease_seconds must be positive")
    ts = _now_utc(now)
    expires_at = ts + timedelta(seconds=lease_seconds)

    run = get_run(session, run_id)
    if run is None:
        raise RunNotFoundError(f"StockPickRun {run_id} not found")
    if run.status is StockPickRunStatus.COMPLETED:
        raise RunStateError(f"StockPickRun {run_id} is already completed")

    _check_run_fingerprints(
        run,
        source_snapshot_fingerprint=source_snapshot_fingerprint,
        registration_fingerprint=registration_fingerprint,
        code_version=code_version,
        criteria_version=criteria_version,
        outcome_version=outcome_version,
        guard_version=guard_version,
        band_rules_version=band_rules_version,
        analysis_version=analysis_version,
        source_snapshot_id=source_snapshot_id,
    )

    with session.begin_nested():
        res = session.execute(
            update(StockPickRun)
            .where(
                StockPickRun.id == run_id,
                StockPickRun.status != StockPickRunStatus.COMPLETED,
                (
                    StockPickRun.worker_lease_owner.is_(None)
                    | (StockPickRun.worker_lease_owner == worker_id)
                    | (StockPickRun.worker_lease_expires_at <= ts)
                ),
            )
            .values(
                worker_lease_owner=worker_id,
                worker_lease_expires_at=expires_at,
                status=StockPickRunStatus.RUNNING,
                started_at=func.coalesce(StockPickRun.started_at, ts),
                updated_at=ts,
            )
            .execution_options(_stock_pick_audited=True)
        )
        if not res.rowcount:
            raise RunLeaseError(
                f"StockPickRun {run_id} is currently leased by another active worker"
            )

        audit = StockPickAuditEvent(
            id=new_uuid(),
            origin=STOCK_PICK_ORIGIN,
            run_id=run.id,
            event_key=event_key,
            event_type="run_resumed",
            actor=actor,
            request_key=run.request_key,
            registration_fingerprint=run.registration_fingerprint,
            source_snapshot_fingerprint=run.source_snapshot_fingerprint,
            counts=_run_counts_dict(run),
            details={
                "worker_id": worker_id,
                "lease_expires_at": expires_at.isoformat(),
                "checkpoint": run.checkpoint,
            },
            occurred_at=ts,
            created_at=ts,
        )
        session.add(audit)
        session.flush()

    session.expire(run)
    refreshed = get_run(session, run_id)
    assert refreshed is not None
    return refreshed


def release_run_lease(
    session: Session,
    run_id: uuid.UUID,
    *,
    worker_id: str,
    actor: str,
    event_key: str,
    next_status: str | StockPickRunStatus | None = None,
    error_classification: str | None = None,
    last_error: str | None = None,
    now: datetime | None = None,
) -> bool:
    """Release ``worker_id``'s lease and optionally transition status, audited atomically."""
    worker_id = _require_non_empty(worker_id, "worker_id")
    actor = _require_non_empty(actor, "actor")
    event_key = _require_non_empty(event_key, "event_key")
    ts = _now_utc(now)
    target_status = None if next_status is None else _coerce_status(next_status)

    run = get_run(session, run_id)
    if run is None:
        raise RunNotFoundError(f"StockPickRun {run_id} not found")
    if run.worker_lease_owner != worker_id:
        return False

    try:
        with session.begin_nested():
            run.worker_lease_owner = None
            run.worker_lease_expires_at = None
            if target_status is not None:
                run.status = target_status
                if target_status in (StockPickRunStatus.COMPLETED, StockPickRunStatus.FAILED):
                    run.finished_at = ts
            if last_error is not None:
                run.last_error = last_error
            run.updated_at = ts

            audit = StockPickAuditEvent(
                id=new_uuid(),
                origin=STOCK_PICK_ORIGIN,
                run_id=run.id,
                event_key=event_key,
                event_type=_status_event_type(target_status),
                actor=actor,
                request_key=run.request_key,
                registration_fingerprint=run.registration_fingerprint,
                source_snapshot_fingerprint=run.source_snapshot_fingerprint,
                counts=_run_counts_dict(run),
                error_classification=error_classification,
                details={
                    "worker_id": worker_id,
                    "status": run.status.value,
                },
                occurred_at=ts,
                created_at=ts,
            )
            session.add(audit)
            session.flush()
    except Exception:
        session.expire(run)
        raise
    return True


def transition_run_status(
    session: Session,
    run_id: uuid.UUID,
    *,
    worker_id: str,
    status: str | StockPickRunStatus,
    actor: str,
    event_key: str,
    error_classification: str | None = None,
    last_error: str | None = None,
    release_lease: bool = True,
    now: datetime | None = None,
) -> StockPickRun:
    """Transition a leased run's status and write an audit event in the same transaction."""
    worker_id = _require_non_empty(worker_id, "worker_id")
    actor = _require_non_empty(actor, "actor")
    event_key = _require_non_empty(event_key, "event_key")
    target_status = _coerce_status(status)
    ts = _now_utc(now)

    run = get_run(session, run_id)
    if run is None:
        raise RunNotFoundError(f"StockPickRun {run_id} not found")
    _require_active_lease(run, worker_id, ts)

    try:
        with session.begin_nested():
            run.status = target_status
            if target_status in (StockPickRunStatus.COMPLETED, StockPickRunStatus.FAILED):
                run.finished_at = ts
            if last_error is not None:
                run.last_error = last_error
            if release_lease or target_status in (
                StockPickRunStatus.COMPLETED,
                StockPickRunStatus.FAILED,
                StockPickRunStatus.PAUSED,
            ):
                run.worker_lease_owner = None
                run.worker_lease_expires_at = None
            run.updated_at = ts

            audit = StockPickAuditEvent(
                id=new_uuid(),
                origin=STOCK_PICK_ORIGIN,
                run_id=run.id,
                event_key=event_key,
                event_type=_status_event_type(target_status),
                actor=actor,
                request_key=run.request_key,
                registration_fingerprint=run.registration_fingerprint,
                source_snapshot_fingerprint=run.source_snapshot_fingerprint,
                counts=_run_counts_dict(run),
                error_classification=error_classification,
                details={
                    "worker_id": worker_id,
                    "status": target_status.value,
                },
                occurred_at=ts,
                created_at=ts,
            )
            session.add(audit)
            session.flush()
    except Exception:
        session.expire(run)
        raise
    return run


# --- Insert-only functions for immutable evidence and audit tables ---------


def insert_source_bar(
    session: Session,
    *,
    run_id: uuid.UUID,
    source_snapshot_id: uuid.UUID,
    ticker: str,
    session_date: date,
    input_fingerprint: str,
    open_price: Decimal | None = None,
    high: Decimal | None = None,
    low: Decimal | None = None,
    close: Decimal | None = None,
    previous_close: Decimal | None = None,
    volume: Decimal | None = None,
    value: Decimal | None = None,
    source_fetched_at: datetime | None = None,
    is_missing_row: bool = False,
    validation_flags: Sequence[str] = (),
) -> tuple[StockPickSourceBar, bool]:
    """Insert an immutable source bar snapshot row (idempotent on natural identity)."""
    ticker = _require_non_empty(ticker, "ticker")
    input_fingerprint = _require_non_empty(input_fingerprint, "input_fingerprint")
    open_d = _optional_decimal(open_price, "open_price")
    high_d = _optional_decimal(high, "high")
    low_d = _optional_decimal(low, "low")
    close_d = _optional_decimal(close, "close")
    prev_d = _optional_decimal(previous_close, "previous_close")
    vol_d = _optional_decimal(volume, "volume")
    val_d = _optional_decimal(value, "value")
    fetched = None if source_fetched_at is None else _now_utc(source_fetched_at)

    existing = session.scalar(
        select(StockPickSourceBar).where(
            StockPickSourceBar.source_snapshot_id == source_snapshot_id,
            StockPickSourceBar.ticker == ticker,
            StockPickSourceBar.session_date == session_date,
        )
    )
    if existing is not None:
        return existing, False

    row = StockPickSourceBar(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        source_snapshot_id=source_snapshot_id,
        ticker=ticker,
        session_date=session_date,
        open_price=open_d,
        high=high_d,
        low=low_d,
        close=close_d,
        previous_close=prev_d,
        volume=vol_d,
        value=val_d,
        source_fetched_at=fetched,
        is_missing_row=bool(is_missing_row),
        validation_flags=list(validation_flags),
        input_fingerprint=input_fingerprint,
    )
    try:
        with session.begin_nested():
            session.add(row)
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(StockPickSourceBar).where(
                StockPickSourceBar.source_snapshot_id == source_snapshot_id,
                StockPickSourceBar.ticker == ticker,
                StockPickSourceBar.session_date == session_date,
            )
        )
        if existing is not None:
            return existing, False
        raise
    return row, True


def insert_observation(
    session: Session,
    *,
    run_id: uuid.UUID,
    analysis_version: str,
    source_snapshot_id: uuid.UUID,
    session_date: date,
    ticker: str,
    screener_horizon: str,
    eligibility_reason: str,
    criteria_version: str,
    met_keys: Sequence[str] = (),
    unmet_keys: Sequence[str] = (),
    unevaluable_keys: Sequence[str] = (),
    frozen_weights: Mapping[str, Any] | None = None,
    score: Decimal | None = None,
    reachable_ceiling: Decimal | None = None,
    ratio: Decimal | None = None,
    score_band: str | None = None,
    deterministic_rank: int | None = None,
    in_top_n: bool = False,
    pick_close: Decimal | None = None,
    guard_flags: Sequence[str] = (),
) -> tuple[StockPickObservation, bool]:
    """Insert an immutable point-in-time observation row (idempotent on natural identity)."""
    analysis_version = _require_non_empty(analysis_version, "analysis_version")
    ticker = _require_non_empty(ticker, "ticker")
    screener_horizon = _require_non_empty(screener_horizon, "screener_horizon")
    eligibility_reason = _require_non_empty(eligibility_reason, "eligibility_reason")
    criteria_version = _require_non_empty(criteria_version, "criteria_version")
    score_d = _optional_decimal(score, "score")
    ceiling_d = _optional_decimal(reachable_ceiling, "reachable_ceiling")
    ratio_d = _optional_decimal(ratio, "ratio")
    pick_close_d = _optional_decimal(pick_close, "pick_close")

    existing = session.scalar(
        select(StockPickObservation).where(
            StockPickObservation.analysis_version == analysis_version,
            StockPickObservation.source_snapshot_id == source_snapshot_id,
            StockPickObservation.session_date == session_date,
            StockPickObservation.ticker == ticker,
            StockPickObservation.screener_horizon == screener_horizon,
        )
    )
    if existing is not None:
        return existing, False

    row = StockPickObservation(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        analysis_version=analysis_version,
        source_snapshot_id=source_snapshot_id,
        session_date=session_date,
        ticker=ticker,
        screener_horizon=screener_horizon,
        eligibility_reason=eligibility_reason,
        met_keys=list(met_keys),
        unmet_keys=list(unmet_keys),
        unevaluable_keys=list(unevaluable_keys),
        frozen_weights={} if frozen_weights is None else dict(frozen_weights),
        score=score_d,
        reachable_ceiling=ceiling_d,
        ratio=ratio_d,
        score_band=score_band,
        deterministic_rank=deterministic_rank,
        in_top_n=bool(in_top_n),
        pick_close=pick_close_d,
        criteria_version=criteria_version,
        guard_flags=list(guard_flags),
    )
    try:
        with session.begin_nested():
            session.add(row)
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(StockPickObservation).where(
                StockPickObservation.analysis_version == analysis_version,
                StockPickObservation.source_snapshot_id == source_snapshot_id,
                StockPickObservation.session_date == session_date,
                StockPickObservation.ticker == ticker,
                StockPickObservation.screener_horizon == screener_horizon,
            )
        )
        if existing is not None:
            return existing, False
        raise
    return row, True


def insert_benchmark(
    session: Session,
    *,
    run_id: uuid.UUID,
    analysis_version: str,
    source_snapshot_id: uuid.UUID,
    entry_session_date: date,
    exit_session_date: date,
    horizon_sessions: int,
    buy_fee_pct: Decimal,
    sell_fee_pct: Decimal,
    outcome_version: str,
    guard_version: str,
    components_fingerprint: str,
    eligible_count: int,
    excluded_count: int,
    availability_reason: str,
    component_tickers: Sequence[str] = (),
    component_returns: Mapping[str, Any] | None = None,
    exclusion_reasons: Mapping[str, Any] | None = None,
    coverage: Decimal | None = None,
    proxy_return_pct: Decimal | None = None,
    benchmark_label: str = DEFAULT_BENCHMARK_LABEL,
) -> tuple[StockPickBenchmark, bool]:
    """Insert an immutable equal-weight benchmark proxy row (never labelled IHSG)."""
    analysis_version = _require_non_empty(analysis_version, "analysis_version")
    outcome_version = _require_non_empty(outcome_version, "outcome_version")
    guard_version = _require_non_empty(guard_version, "guard_version")
    components_fingerprint = _require_non_empty(components_fingerprint, "components_fingerprint")
    availability_reason = _require_non_empty(availability_reason, "availability_reason")
    benchmark_label = _require_non_empty(benchmark_label, "benchmark_label")
    if "ihsg" in benchmark_label.lower():
        raise ValueError("Equal-weight benchmark proxy must never be labelled IHSG")
    if horizon_sessions < 1:
        raise ValueError("horizon_sessions must be at least 1")
    if eligible_count < 0 or excluded_count < 0:
        raise ValueError("eligible_count and excluded_count must be non-negative")

    buy_fee_d = _require_decimal(buy_fee_pct, "buy_fee_pct")
    sell_fee_d = _require_decimal(sell_fee_pct, "sell_fee_pct")
    coverage_d = _optional_decimal(coverage, "coverage")
    proxy_d = _optional_decimal(proxy_return_pct, "proxy_return_pct")

    existing = session.scalar(
        select(StockPickBenchmark).where(
            StockPickBenchmark.analysis_version == analysis_version,
            StockPickBenchmark.source_snapshot_id == source_snapshot_id,
            StockPickBenchmark.entry_session_date == entry_session_date,
            StockPickBenchmark.exit_session_date == exit_session_date,
            StockPickBenchmark.horizon_sessions == horizon_sessions,
        )
    )
    if existing is not None:
        return existing, False

    row = StockPickBenchmark(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        analysis_version=analysis_version,
        source_snapshot_id=source_snapshot_id,
        entry_session_date=entry_session_date,
        exit_session_date=exit_session_date,
        horizon_sessions=horizon_sessions,
        benchmark_label=benchmark_label,
        buy_fee_pct=buy_fee_d,
        sell_fee_pct=sell_fee_d,
        outcome_version=outcome_version,
        guard_version=guard_version,
        component_tickers=list(component_tickers),
        component_returns={} if component_returns is None else dict(component_returns),
        components_fingerprint=components_fingerprint,
        eligible_count=eligible_count,
        excluded_count=excluded_count,
        exclusion_reasons={} if exclusion_reasons is None else dict(exclusion_reasons),
        coverage=coverage_d,
        proxy_return_pct=proxy_d,
        availability_reason=availability_reason,
    )
    try:
        with session.begin_nested():
            session.add(row)
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(StockPickBenchmark).where(
                StockPickBenchmark.analysis_version == analysis_version,
                StockPickBenchmark.source_snapshot_id == source_snapshot_id,
                StockPickBenchmark.entry_session_date == entry_session_date,
                StockPickBenchmark.exit_session_date == exit_session_date,
                StockPickBenchmark.horizon_sessions == horizon_sessions,
            )
        )
        if existing is not None:
            return existing, False
        raise
    return row, True


def insert_outcome(
    session: Session,
    *,
    run_id: uuid.UUID,
    observation_id: uuid.UUID,
    horizon_sessions: int,
    evaluation_revision: int,
    evaluated_as_of: date,
    source_revision_fingerprint: str,
    entered: bool,
    reason: str,
    outcome_version: str,
    guard_version: str,
    entry_session_date: date | None = None,
    exit_session_date: date | None = None,
    entry_price: Decimal | None = None,
    exit_price: Decimal | None = None,
    net_return_pct: Decimal | None = None,
    benchmark_return_pct: Decimal | None = None,
    excess_return_pct: Decimal | None = None,
    benchmark_id: uuid.UUID | None = None,
    data_quality_exclusion_reason: str | None = None,
    guard_flags: Sequence[str] = (),
    supersedes_outcome_id: uuid.UUID | None = None,
) -> tuple[StockPickOutcome, bool]:
    """Insert an immutable outcome revision row (idempotent on natural identity)."""
    source_revision_fingerprint = _require_non_empty(
        source_revision_fingerprint, "source_revision_fingerprint"
    )
    reason = _require_non_empty(reason, "reason")
    outcome_version = _require_non_empty(outcome_version, "outcome_version")
    guard_version = _require_non_empty(guard_version, "guard_version")
    if horizon_sessions < 1:
        raise ValueError("horizon_sessions must be at least 1")
    if evaluation_revision < 1:
        raise ValueError("evaluation_revision must be at least 1")

    entry_price_d = _optional_decimal(entry_price, "entry_price")
    exit_price_d = _optional_decimal(exit_price, "exit_price")
    net_d = _optional_decimal(net_return_pct, "net_return_pct")
    bm_d = _optional_decimal(benchmark_return_pct, "benchmark_return_pct")
    excess_d = _optional_decimal(excess_return_pct, "excess_return_pct")

    existing = session.scalar(
        select(StockPickOutcome).where(
            StockPickOutcome.observation_id == observation_id,
            StockPickOutcome.horizon_sessions == horizon_sessions,
            StockPickOutcome.evaluation_revision == evaluation_revision,
        )
    )
    if existing is not None:
        return existing, False

    row = StockPickOutcome(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        observation_id=observation_id,
        horizon_sessions=horizon_sessions,
        evaluation_revision=evaluation_revision,
        evaluated_as_of=evaluated_as_of,
        source_revision_fingerprint=source_revision_fingerprint,
        entry_session_date=entry_session_date,
        exit_session_date=exit_session_date,
        entered=bool(entered),
        reason=reason,
        entry_price=entry_price_d,
        exit_price=exit_price_d,
        net_return_pct=net_d,
        benchmark_return_pct=bm_d,
        excess_return_pct=excess_d,
        benchmark_id=benchmark_id,
        data_quality_exclusion_reason=data_quality_exclusion_reason,
        guard_flags=list(guard_flags),
        supersedes_outcome_id=supersedes_outcome_id,
        outcome_version=outcome_version,
        guard_version=guard_version,
    )
    try:
        with session.begin_nested():
            session.add(row)
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(StockPickOutcome).where(
                StockPickOutcome.observation_id == observation_id,
                StockPickOutcome.horizon_sessions == horizon_sessions,
                StockPickOutcome.evaluation_revision == evaluation_revision,
            )
        )
        if existing is not None:
            return existing, False
        raise
    return row, True


def insert_audit_event(
    session: Session,
    *,
    run_id: uuid.UUID,
    event_key: str,
    event_type: str,
    actor: str,
    registration_fingerprint: str,
    source_snapshot_fingerprint: str,
    request_key: str | None = None,
    chunk_key: str | None = None,
    counts: Mapping[str, Any] | None = None,
    error_classification: str | None = None,
    details: Mapping[str, Any] | None = None,
    occurred_at: datetime | None = None,
) -> tuple[StockPickAuditEvent, bool]:
    """Append an immutable audit event row (idempotent on ``(run_id, event_key)``)."""
    event_key = _require_non_empty(event_key, "event_key")
    event_type = _require_non_empty(event_type, "event_type")
    actor = _require_non_empty(actor, "actor")
    registration_fingerprint = _require_non_empty(
        registration_fingerprint, "registration_fingerprint"
    )
    source_snapshot_fingerprint = _require_non_empty(
        source_snapshot_fingerprint, "source_snapshot_fingerprint"
    )
    ts = _now_utc(occurred_at)

    existing = session.scalar(
        select(StockPickAuditEvent).where(
            StockPickAuditEvent.run_id == run_id,
            StockPickAuditEvent.event_key == event_key,
        )
    )
    if existing is not None:
        return existing, False

    row = StockPickAuditEvent(
        id=new_uuid(),
        origin=STOCK_PICK_ORIGIN,
        run_id=run_id,
        event_key=event_key,
        event_type=event_type,
        actor=actor,
        request_key=request_key,
        chunk_key=chunk_key,
        registration_fingerprint=registration_fingerprint,
        source_snapshot_fingerprint=source_snapshot_fingerprint,
        counts={} if counts is None else dict(counts),
        error_classification=error_classification,
        details={} if details is None else dict(details),
        occurred_at=ts,
        created_at=ts,
    )
    try:
        with session.begin_nested():
            session.add(row)
            session.flush()
    except IntegrityError:
        existing = session.scalar(
            select(StockPickAuditEvent).where(
                StockPickAuditEvent.run_id == run_id,
                StockPickAuditEvent.event_key == event_key,
            )
        )
        if existing is not None:
            return existing, False
        raise
    return row, True


# --- Atomic idempotent chunk commit ----------------------------------------


def commit_chunk(
    session: Session,
    run_id: uuid.UUID,
    *,
    worker_id: str,
    chunk_key: str,
    actor: str,
    checkpoint: Mapping[str, Any],
    source_bars: Sequence[Mapping[str, Any]] = (),
    observations: Sequence[Mapping[str, Any]] = (),
    benchmarks: Sequence[Mapping[str, Any]] = (),
    outcomes: Sequence[Mapping[str, Any]] = (),
    considered_delta: int = 0,
    completed_delta: int = 0,
    unresolved_delta: int = 0,
    excluded_delta: int = 0,
    now: datetime | None = None,
) -> ChunkCommitResult:
    """Atomically persist one chunk's evidence rows, run checkpoint, counts, and audit event.

    Idempotent on ``(run_id, chunk_key)``: replaying an already-committed chunk
    key adds no rows, does not change counts or checkpoint, and returns
    ``committed=False``. If any insert fails, the entire chunk rolls back.
    """
    worker_id = _require_non_empty(worker_id, "worker_id")
    chunk_key = _require_non_empty(chunk_key, "chunk_key")
    actor = _require_non_empty(actor, "actor")
    if min(considered_delta, completed_delta, unresolved_delta, excluded_delta) < 0:
        raise ValueError("Chunk count deltas must be non-negative")
    ts = _now_utc(now)

    run = get_run(session, run_id)
    if run is None:
        raise RunNotFoundError(f"StockPickRun {run_id} not found")
    if run.status is StockPickRunStatus.COMPLETED:
        raise RunStateError(f"StockPickRun {run_id} is already completed")
    _require_active_lease(run, worker_id, ts)

    chunk_event_key = f"chunk_committed:{chunk_key}"
    existing_audit = session.scalar(
        select(StockPickAuditEvent).where(
            StockPickAuditEvent.run_id == run.id,
            StockPickAuditEvent.event_key == chunk_event_key,
        )
    )
    if existing_audit is not None:
        return ChunkCommitResult(
            committed=False,
            chunk_key=chunk_key,
            source_bars_inserted=0,
            observations_inserted=0,
            benchmarks_inserted=0,
            outcomes_inserted=0,
            audit_event_id=existing_audit.id,
        )

    bars_inserted = 0
    obs_inserted = 0
    bm_inserted = 0
    out_inserted = 0

    try:
        with session.begin_nested():
            for bar in source_bars:
                _, created = insert_source_bar(
                    session,
                    run_id=bar.get("run_id", run.id),
                    source_snapshot_id=bar.get("source_snapshot_id", run.source_snapshot_id),
                    ticker=bar["ticker"],
                    session_date=bar["session_date"],
                    input_fingerprint=bar["input_fingerprint"],
                    open_price=bar.get("open_price"),
                    high=bar.get("high"),
                    low=bar.get("low"),
                    close=bar.get("close"),
                    previous_close=bar.get("previous_close"),
                    volume=bar.get("volume"),
                    value=bar.get("value"),
                    source_fetched_at=bar.get("source_fetched_at"),
                    is_missing_row=bar.get("is_missing_row", False),
                    validation_flags=bar.get("validation_flags", ()),
                )
                if created:
                    bars_inserted += 1

            for obs in observations:
                _, created = insert_observation(
                    session,
                    run_id=obs.get("run_id", run.id),
                    analysis_version=obs.get("analysis_version", run.analysis_version),
                    source_snapshot_id=obs.get("source_snapshot_id", run.source_snapshot_id),
                    session_date=obs["session_date"],
                    ticker=obs["ticker"],
                    screener_horizon=obs["screener_horizon"],
                    eligibility_reason=obs["eligibility_reason"],
                    criteria_version=obs.get("criteria_version", run.criteria_version),
                    met_keys=obs.get("met_keys", ()),
                    unmet_keys=obs.get("unmet_keys", ()),
                    unevaluable_keys=obs.get("unevaluable_keys", ()),
                    frozen_weights=obs.get("frozen_weights"),
                    score=obs.get("score"),
                    reachable_ceiling=obs.get("reachable_ceiling"),
                    ratio=obs.get("ratio"),
                    score_band=obs.get("score_band"),
                    deterministic_rank=obs.get("deterministic_rank"),
                    in_top_n=obs.get("in_top_n", False),
                    pick_close=obs.get("pick_close"),
                    guard_flags=obs.get("guard_flags", ()),
                )
                if created:
                    obs_inserted += 1

            for bm in benchmarks:
                _, created = insert_benchmark(
                    session,
                    run_id=bm.get("run_id", run.id),
                    analysis_version=bm.get("analysis_version", run.analysis_version),
                    source_snapshot_id=bm.get("source_snapshot_id", run.source_snapshot_id),
                    entry_session_date=bm["entry_session_date"],
                    exit_session_date=bm["exit_session_date"],
                    horizon_sessions=bm["horizon_sessions"],
                    buy_fee_pct=bm["buy_fee_pct"],
                    sell_fee_pct=bm["sell_fee_pct"],
                    outcome_version=bm.get("outcome_version", run.outcome_version),
                    guard_version=bm.get("guard_version", run.guard_version),
                    components_fingerprint=bm["components_fingerprint"],
                    eligible_count=bm["eligible_count"],
                    excluded_count=bm["excluded_count"],
                    availability_reason=bm["availability_reason"],
                    component_tickers=bm.get("component_tickers", ()),
                    component_returns=bm.get("component_returns"),
                    exclusion_reasons=bm.get("exclusion_reasons"),
                    coverage=bm.get("coverage"),
                    proxy_return_pct=bm.get("proxy_return_pct"),
                    benchmark_label=bm.get("benchmark_label", DEFAULT_BENCHMARK_LABEL),
                )
                if created:
                    bm_inserted += 1

            for out in outcomes:
                _, created = insert_outcome(
                    session,
                    run_id=out.get("run_id", run.id),
                    observation_id=out["observation_id"],
                    horizon_sessions=out["horizon_sessions"],
                    evaluation_revision=out["evaluation_revision"],
                    evaluated_as_of=out["evaluated_as_of"],
                    source_revision_fingerprint=out["source_revision_fingerprint"],
                    entered=out["entered"],
                    reason=out["reason"],
                    outcome_version=out.get("outcome_version", run.outcome_version),
                    guard_version=out.get("guard_version", run.guard_version),
                    entry_session_date=out.get("entry_session_date"),
                    exit_session_date=out.get("exit_session_date"),
                    entry_price=out.get("entry_price"),
                    exit_price=out.get("exit_price"),
                    net_return_pct=out.get("net_return_pct"),
                    benchmark_return_pct=out.get("benchmark_return_pct"),
                    excess_return_pct=out.get("excess_return_pct"),
                    benchmark_id=out.get("benchmark_id"),
                    data_quality_exclusion_reason=out.get("data_quality_exclusion_reason"),
                    guard_flags=out.get("guard_flags", ()),
                    supersedes_outcome_id=out.get("supersedes_outcome_id"),
                )
                if created:
                    out_inserted += 1

            next_checkpoint = {
                **dict(checkpoint),
                "chunk_key": chunk_key,
                "registration_fingerprint": run.registration_fingerprint,
                "source_snapshot_fingerprint": run.source_snapshot_fingerprint,
            }
            run.checkpoint = next_checkpoint
            run.considered_count += considered_delta
            run.completed_count += completed_delta
            run.unresolved_count += unresolved_delta
            run.excluded_count += excluded_delta
            run.updated_at = ts

            audit = StockPickAuditEvent(
                id=new_uuid(),
                origin=STOCK_PICK_ORIGIN,
                run_id=run.id,
                event_key=chunk_event_key,
                event_type="chunk_committed",
                actor=actor,
                request_key=run.request_key,
                chunk_key=chunk_key,
                registration_fingerprint=run.registration_fingerprint,
                source_snapshot_fingerprint=run.source_snapshot_fingerprint,
                counts={
                    **_run_counts_dict(run),
                    "source_bars_inserted": bars_inserted,
                    "observations_inserted": obs_inserted,
                    "benchmarks_inserted": bm_inserted,
                    "outcomes_inserted": out_inserted,
                },
                details={"worker_id": worker_id, "checkpoint": next_checkpoint},
                occurred_at=ts,
                created_at=ts,
            )
            session.add(audit)
            session.flush()
    except Exception:
        # Savepoint rollback leaves mutated Python attributes on the ORM instance
        # unless expired; expire so subsequent reads see the true DB checkpoint.
        session.expire(run)
        raise

    return ChunkCommitResult(
        committed=True,
        chunk_key=chunk_key,
        source_bars_inserted=bars_inserted,
        observations_inserted=obs_inserted,
        benchmarks_inserted=bm_inserted,
        outcomes_inserted=out_inserted,
        audit_event_id=audit.id,
    )


# --- Read-only queries -----------------------------------------------------


def get_run(session: Session, run_id: uuid.UUID) -> StockPickRun | None:
    return session.get(StockPickRun, run_id)


def get_run_by_request_key(session: Session, request_key: str) -> StockPickRun | None:
    return session.scalar(select(StockPickRun).where(StockPickRun.request_key == request_key))


def list_audit_events(session: Session, run_id: uuid.UUID) -> list[StockPickAuditEvent]:
    return list(
        session.scalars(
            select(StockPickAuditEvent)
            .where(StockPickAuditEvent.run_id == run_id)
            .order_by(StockPickAuditEvent.occurred_at.asc(), StockPickAuditEvent.created_at.asc())
        ).all()
    )


def list_source_bars(
    session: Session,
    *,
    source_snapshot_id: uuid.UUID,
    ticker: str | None = None,
    session_date: date | None = None,
) -> list[StockPickSourceBar]:
    stmt = select(StockPickSourceBar).where(
        StockPickSourceBar.source_snapshot_id == source_snapshot_id
    )
    if ticker is not None:
        stmt = stmt.where(StockPickSourceBar.ticker == ticker)
    if session_date is not None:
        stmt = stmt.where(StockPickSourceBar.session_date == session_date)
    stmt = stmt.order_by(StockPickSourceBar.session_date.asc(), StockPickSourceBar.ticker.asc())
    return list(session.scalars(stmt).all())


def list_observations(
    session: Session,
    *,
    analysis_version: str,
    source_snapshot_id: uuid.UUID | None = None,
    session_date: date | None = None,
    ticker: str | None = None,
    screener_horizon: str | None = None,
) -> list[StockPickObservation]:
    stmt = select(StockPickObservation).where(
        StockPickObservation.analysis_version == analysis_version
    )
    if source_snapshot_id is not None:
        stmt = stmt.where(StockPickObservation.source_snapshot_id == source_snapshot_id)
    if session_date is not None:
        stmt = stmt.where(StockPickObservation.session_date == session_date)
    if ticker is not None:
        stmt = stmt.where(StockPickObservation.ticker == ticker)
    if screener_horizon is not None:
        stmt = stmt.where(StockPickObservation.screener_horizon == screener_horizon)
    stmt = stmt.order_by(
        StockPickObservation.session_date.asc(),
        StockPickObservation.screener_horizon.asc(),
        StockPickObservation.ticker.asc(),
    )
    return list(session.scalars(stmt).all())


def get_benchmark(
    session: Session,
    *,
    analysis_version: str,
    source_snapshot_id: uuid.UUID,
    entry_session_date: date,
    exit_session_date: date,
    horizon_sessions: int,
) -> StockPickBenchmark | None:
    return session.scalar(
        select(StockPickBenchmark).where(
            StockPickBenchmark.analysis_version == analysis_version,
            StockPickBenchmark.source_snapshot_id == source_snapshot_id,
            StockPickBenchmark.entry_session_date == entry_session_date,
            StockPickBenchmark.exit_session_date == exit_session_date,
            StockPickBenchmark.horizon_sessions == horizon_sessions,
        )
    )


def list_latest_outcomes(
    session: Session,
    *,
    evaluated_as_of: date,
    analysis_version: str | None = None,
    run_id: uuid.UUID | None = None,
    observation_ids: Sequence[uuid.UUID] | None = None,
    horizon_sessions: int | None = None,
) -> list[StockPickOutcome]:
    """Select the single latest outcome revision per ``(observation_id, horizon_sessions)``
    at or before ``evaluated_as_of``, preventing revision double-counting.
    """
    base_filter = [StockPickOutcome.evaluated_as_of <= evaluated_as_of]
    if run_id is not None:
        base_filter.append(StockPickOutcome.run_id == run_id)
    if observation_ids is not None:
        if not observation_ids:
            return []
        base_filter.append(StockPickOutcome.observation_id.in_(list(observation_ids)))
    if horizon_sessions is not None:
        base_filter.append(StockPickOutcome.horizon_sessions == horizon_sessions)

    latest_subq = (
        select(
            StockPickOutcome.observation_id.label("observation_id"),
            StockPickOutcome.horizon_sessions.label("horizon_sessions"),
            func.max(StockPickOutcome.evaluation_revision).label("max_revision"),
        )
        .where(*base_filter)
        .group_by(StockPickOutcome.observation_id, StockPickOutcome.horizon_sessions)
    )
    if analysis_version is not None:
        latest_subq = latest_subq.join(
            StockPickObservation,
            StockPickObservation.id == StockPickOutcome.observation_id,
        ).where(StockPickObservation.analysis_version == analysis_version)
    latest_cte = latest_subq.subquery()

    stmt = (
        select(StockPickOutcome)
        .join(
            latest_cte,
            (StockPickOutcome.observation_id == latest_cte.c.observation_id)
            & (StockPickOutcome.horizon_sessions == latest_cte.c.horizon_sessions)
            & (StockPickOutcome.evaluation_revision == latest_cte.c.max_revision),
        )
        .order_by(StockPickOutcome.observation_id.asc(), StockPickOutcome.horizon_sessions.asc())
    )
    return list(session.scalars(stmt).all())


def list_outcome_revisions(
    session: Session,
    *,
    observation_id: uuid.UUID,
    horizon_sessions: int,
) -> list[StockPickOutcome]:
    """Return every immutable revision for one ``(observation_id, horizon_sessions)`` in order."""
    return list(
        session.scalars(
            select(StockPickOutcome)
            .where(
                StockPickOutcome.observation_id == observation_id,
                StockPickOutcome.horizon_sessions == horizon_sessions,
            )
            .order_by(StockPickOutcome.evaluation_revision.asc())
        ).all()
    )


__all__ = [
    "AuditRequiredError",
    "ChunkCommitResult",
    "DEFAULT_BENCHMARK_LABEL",
    "FingerprintMismatchError",
    "ImmutableRecordError",
    "RunLeaseError",
    "RunNotFoundError",
    "RunStateError",
    "STOCK_PICK_ORIGIN",
    "StockPickStoreError",
    "acquire_run_lease",
    "admit_run",
    "commit_chunk",
    "get_benchmark",
    "get_run",
    "get_run_by_request_key",
    "insert_audit_event",
    "insert_benchmark",
    "insert_observation",
    "insert_outcome",
    "insert_source_bar",
    "list_audit_events",
    "list_latest_outcomes",
    "list_observations",
    "list_outcome_revisions",
    "list_source_bars",
    "release_run_lease",
    "resume_run",
    "transition_run_status",
]
