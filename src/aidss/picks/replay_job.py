"""Chunked, resumable, point-in-time stock-pick replay job core (Spec D1 / Task REPLAY-O).

Reads stored public ``DailyTradingSummary`` records only, captures an immutable
source snapshot, plans deterministic ticker chunks per certified pick session,
and commits observations, shared benchmarks, outcomes, checkpoints, and audit
events atomically via ``aidss.picks.store``.

No HTTP routes, no scheduling, no network access, no imports from
``aidss_trader`` or ``aidss_signals``. All money and return arithmetic stays in
``Decimal``.
"""

from __future__ import annotations

import hashlib
import json
import uuid
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from datetime import UTC, date, datetime
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from aidss.db.base import new_uuid, utcnow
from aidss.db.models.asset import DailyTradingSummary
from aidss.db.models.stock_picks import (
    StockPickAuditEvent,
    StockPickObservation,
    StockPickOutcome,
    StockPickRun,
    StockPickRunMode,
    StockPickRunStatus,
    StockPickSourceBar,
)
from aidss.observability.logging import redact
from aidss.picks import guard, replay, store
from aidss.picks.outcomes import IdxCosts
from aidss.picks.registration import (
    Registration,
    RegistrationError,
    registration_from_mapping,
)
from aidss.screener.criteria import CRITERIA_BY_HORIZON

CODE_VERSION = "replay-job-v1"
OUTCOME_VERSION = "outcomes-d2-v1"
BAND_RULES_VERSION = "idx-default-35-25-20"
DEFAULT_LEASE_SECONDS = 900
DEFAULT_BAR_BATCH_SIZE = 500

_SNAPSHOT_NAMESPACE = uuid.UUID("a9f74e8c-5b2e-4f1a-9d6c-3b8f2c1e7a04")

_UNRESOLVED_REASONS = frozenset({"awaiting_entry", "awaiting_exit", "exit_suspended"})
_NOT_ENTERED_REASONS = frozenset({"no_volume", "locked_at_ara", "invalid_entry_price"})
_WINDOW_MISSING_REASONS = frozenset(
    {"missing_exit_data", "missing_input", "invalid_ohlc", "missing_window_data"}
)


def _compute_criteria_version() -> str:
    canonical = [
        [
            horizon.value,
            [[c.key, str(Decimal(str(c.weight)))] for c in criteria],
        ]
        for horizon, criteria in CRITERIA_BY_HORIZON.items()
    ]
    digest = hashlib.sha256(
        json.dumps(canonical, separators=(",", ":")).encode("utf-8")
    ).hexdigest()[:16]
    return f"criteria-v1:{digest}"


CRITERIA_VERSION = _compute_criteria_version()


def _canonical_decimal(value: Decimal | None) -> str | None:
    if value is None:
        return None
    if not value.is_finite():
        return str(value)
    if value == 0:
        return "0"
    return format(value.normalize(), "f")


def _now_utc(now: datetime | None) -> datetime:
    if now is None:
        return utcnow()
    if now.tzinfo is None:
        raise ValueError("now must be timezone-aware UTC")
    return now.astimezone(UTC)


def _sanitize_error(exc: Exception) -> str:
    raw = f"{type(exc).__name__}: {exc}"
    return str(redact(raw))[:2000]


def _bar_fingerprint(
    *,
    ticker: str,
    session_date: date,
    open_price: Decimal | None,
    high: Decimal | None,
    low: Decimal | None,
    close: Decimal | None,
    previous_close: Decimal | None,
    volume: Decimal | None,
    value: Decimal | None,
) -> str:
    payload = [
        ticker,
        session_date.isoformat(),
        _canonical_decimal(open_price),
        _canonical_decimal(high),
        _canonical_decimal(low),
        _canonical_decimal(close),
        _canonical_decimal(previous_close),
        _canonical_decimal(volume),
        _canonical_decimal(value),
    ]
    return hashlib.sha256(json.dumps(payload, separators=(",", ":")).encode("utf-8")).hexdigest()


def _format_band(band_index: int | None, bands: Sequence[tuple[Decimal, Decimal]]) -> str | None:
    if band_index is None:
        return None
    low, high = bands[band_index]
    closing = "]" if band_index == len(bands) - 1 else ")"
    return f"[{low},{high}{closing}"


def _guard_flags(result: guard.GuardResult) -> list[str]:
    if result.checked == 0 or result.clean:
        return []
    flags: list[str] = []
    if result.flagged:
        flags.append("corporate_action_suspected")
    if result.unavailable:
        flags.append("unavailable")
    return flags


def load_registration(path: str | Path) -> Registration:
    """Load and validate a frozen owner Registration JSON file, failing closed."""
    raw_path = str(path).strip() if path is not None else ""
    if not raw_path:
        raise RegistrationError("stock_pick_registration_path is not configured")
    file_path = Path(raw_path)
    try:
        text = file_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise RegistrationError(f"unable to read registration file: {exc}") from exc
    try:
        parsed = json.loads(text)
    except json.JSONDecodeError as exc:
        raise RegistrationError(f"invalid registration JSON: {exc}") from exc
    if not isinstance(parsed, Mapping):
        raise RegistrationError("registration JSON must be an object")
    return registration_from_mapping(parsed)


@dataclass(frozen=True, slots=True)
class RawSummaryBar:
    """Frozen raw daily trading summary row satisfying replay.Summary and guard.GuardRow."""

    ticker: str
    session_date: date
    open_price: Decimal | None
    high: Decimal | None
    low: Decimal | None
    close: Decimal | None
    previous_close: Decimal | None
    volume: Decimal | None
    value: Decimal | None
    source_fetched_at: datetime | None
    input_fingerprint: str


@dataclass(frozen=True, slots=True)
class SourceSnapshot:
    """Immutable point-in-time snapshot of DailyTradingSummary through replay_end."""

    snapshot_id: uuid.UUID
    fingerprint: str
    calendar: tuple[date, ...]
    pick_sessions: tuple[date, ...]
    incomplete_sessions: tuple[date, ...]
    completeness: Mapping[date, replay.Completeness]
    rows_by_date: Mapping[date, tuple[RawSummaryBar, ...]]
    summaries_by_ticker: Mapping[str, tuple[RawSummaryBar, ...]]
    bar_count: int
    bars_persisted: int = 0


@dataclass(frozen=True, slots=True)
class ReplayChunk:
    """One deterministic slice of positive-volume tickers for a single certified pick session."""

    chunk_key: str
    session_date: date
    pick_index: int
    tickers: tuple[str, ...]
    chunk_index: int


@dataclass(frozen=True, slots=True)
class ReplayReport:
    """Summary returned by ``run_replay``."""

    run_id: uuid.UUID
    status: str
    chunks_done: int
    chunks_total: int
    observations: int
    completed: int
    unresolved: int
    excluded: int
    incomplete_sessions: int = 0


def persist_snapshot_bars(
    session: Session,
    snapshot: SourceSnapshot,
    *,
    run_id: uuid.UUID,
    batch_size: int = DEFAULT_BAR_BATCH_SIZE,
    commit_batches: bool = False,
) -> int:
    """Persist snapshot raw bars via ``store.insert_source_bar`` in bounded batches."""
    if batch_size < 1:
        raise ValueError("batch_size must be at least 1")

    existing_keys = set(
        session.execute(
            select(StockPickSourceBar.ticker, StockPickSourceBar.session_date).where(
                StockPickSourceBar.source_snapshot_id == snapshot.snapshot_id
            )
        ).all()
    )

    pending_bars: list[RawSummaryBar] = []
    for sdate in snapshot.calendar:
        for bar in snapshot.rows_by_date[sdate]:
            if (bar.ticker, bar.session_date) not in existing_keys:
                pending_bars.append(bar)

    inserted = 0
    for start in range(0, len(pending_bars), batch_size):
        batch = pending_bars[start : start + batch_size]
        for bar in batch:
            check = guard.check_session(bar.close, bar.previous_close)
            _, created = store.insert_source_bar(
                session,
                run_id=run_id,
                source_snapshot_id=snapshot.snapshot_id,
                ticker=bar.ticker,
                session_date=bar.session_date,
                input_fingerprint=bar.input_fingerprint,
                open_price=bar.open_price,
                high=bar.high,
                low=bar.low,
                close=bar.close,
                previous_close=bar.previous_close,
                volume=bar.volume,
                value=bar.value,
                source_fetched_at=bar.source_fetched_at,
                is_missing_row=False,
                validation_flags=_guard_flags(check),
            )
            if created:
                inserted += 1
        if commit_batches:
            session.commit()
        else:
            session.flush()
    return inserted


def capture_snapshot(
    session: Session,
    registration: Registration,
    *,
    run_id: uuid.UUID | None = None,
    batch_size: int = DEFAULT_BAR_BATCH_SIZE,
) -> SourceSnapshot:
    """Read DailyTradingSummary through ``registration.replay_end`` and certify sessions.

    An uncertified session inside the replay range is recorded in
    ``incomplete_sessions`` and excluded from ``pick_sessions``, while remaining
    on ``calendar`` so no horizon is shortened. When ``run_id`` is provided,
    raw bars are also persisted via ``store.insert_source_bar`` in bounded batches.
    """
    if batch_size < 1:
        raise ValueError("batch_size must be at least 1")

    db_rows = list(
        session.scalars(
            select(DailyTradingSummary)
            .where(DailyTradingSummary.session_date <= registration.replay_end)
            .order_by(DailyTradingSummary.session_date.asc(), DailyTradingSummary.ticker.asc())
        ).all()
    )

    by_date_lists: dict[date, list[RawSummaryBar]] = {}
    by_ticker_lists: dict[str, list[RawSummaryBar]] = {}
    hasher = hashlib.sha256()
    hasher.update(registration.replay_end.isoformat().encode("utf-8"))

    for row in db_rows:
        fetched = row.fetched_at
        if fetched is not None and fetched.tzinfo is None:
            fetched = fetched.replace(tzinfo=UTC)
        bar_fp = _bar_fingerprint(
            ticker=row.ticker,
            session_date=row.session_date,
            open_price=row.open_price,
            high=row.high,
            low=row.low,
            close=row.close,
            previous_close=row.previous_close,
            volume=row.volume,
            value=row.value,
        )
        bar = RawSummaryBar(
            ticker=row.ticker,
            session_date=row.session_date,
            open_price=row.open_price,
            high=row.high,
            low=row.low,
            close=row.close,
            previous_close=row.previous_close,
            volume=row.volume,
            value=row.value,
            source_fetched_at=fetched,
            input_fingerprint=bar_fp,
        )
        by_date_lists.setdefault(bar.session_date, []).append(bar)
        by_ticker_lists.setdefault(bar.ticker, []).append(bar)
        hasher.update(b"\n")
        hasher.update(bar_fp.encode("ascii"))

    calendar = tuple(sorted(by_date_lists.keys()))
    completeness: dict[date, replay.Completeness] = {}
    prior_counts: list[int] = []
    pick_sessions: list[date] = []
    incomplete_sessions: list[date] = []

    for idx, session_date in enumerate(calendar):
        row_count = len(by_date_lists[session_date])
        cert = replay.session_completeness(row_count, prior_counts, registration.completeness_pct)
        completeness[session_date] = cert
        prior_counts.append(row_count)

        if (
            idx >= registration.warmup_sessions
            and registration.replay_start <= session_date <= registration.replay_end
        ):
            if cert.complete:
                pick_sessions.append(session_date)
            else:
                incomplete_sessions.append(session_date)

    fingerprint = hasher.hexdigest()
    snapshot_id = uuid.uuid5(_SNAPSHOT_NAMESPACE, fingerprint)

    snapshot = SourceSnapshot(
        snapshot_id=snapshot_id,
        fingerprint=fingerprint,
        calendar=calendar,
        pick_sessions=tuple(pick_sessions),
        incomplete_sessions=tuple(incomplete_sessions),
        completeness=completeness,
        rows_by_date={d: tuple(bars) for d, bars in by_date_lists.items()},
        summaries_by_ticker={t: tuple(bars) for t, bars in by_ticker_lists.items()},
        bar_count=len(db_rows),
        bars_persisted=0,
    )

    if run_id is not None:
        persisted = persist_snapshot_bars(
            session, snapshot, run_id=run_id, batch_size=batch_size, commit_batches=False
        )
        return SourceSnapshot(
            snapshot_id=snapshot.snapshot_id,
            fingerprint=snapshot.fingerprint,
            calendar=snapshot.calendar,
            pick_sessions=snapshot.pick_sessions,
            incomplete_sessions=snapshot.incomplete_sessions,
            completeness=snapshot.completeness,
            rows_by_date=snapshot.rows_by_date,
            summaries_by_ticker=snapshot.summaries_by_ticker,
            bar_count=snapshot.bar_count,
            bars_persisted=persisted,
        )
    return snapshot


def _session_universe(snapshot: SourceSnapshot, session_date: date) -> tuple[str, ...]:
    """Positive-volume issuers on ``session_date``, sorted ascending (never today's directory)."""
    return tuple(
        sorted(
            bar.ticker
            for bar in snapshot.rows_by_date.get(session_date, ())
            if guard.usable_decimal(bar.volume) and bar.volume > 0
        )
    )


def plan_chunks(registration: Registration, snapshot: SourceSnapshot) -> list[ReplayChunk]:
    """Build deterministic ordered chunks: one pick session split by ``registration.chunk_size``."""
    date_to_index = {sdate: idx for idx, sdate in enumerate(snapshot.calendar)}
    chunks: list[ReplayChunk] = []
    chunk_size = registration.chunk_size
    chunk_index = 0

    for session_date in snapshot.pick_sessions:
        universe = _session_universe(snapshot, session_date)
        pick_index = date_to_index[session_date]
        for start in range(0, len(universe), chunk_size):
            batch = universe[start : start + chunk_size]
            chunks.append(
                ReplayChunk(
                    chunk_key=f"{session_date.isoformat()}:{batch[0]}",
                    session_date=session_date,
                    pick_index=pick_index,
                    tickers=batch,
                    chunk_index=chunk_index,
                )
            )
            chunk_index += 1

    return chunks


@dataclass(frozen=True, slots=True)
class _SessionWork:
    obs_by_ticker: dict[str, list[replay.Observation]]
    rank_map: dict[tuple[str, str], tuple[int | None, bool]]
    bar_by_ticker: dict[str, RawSummaryBar]
    benchmarks: dict[int, tuple[date | None, date | None, replay.BenchmarkProxy | None]]


def _build_session_work(
    registration: Registration,
    snapshot: SourceSnapshot,
    session_date: date,
    pick_index: int,
) -> _SessionWork:
    """Compute point-in-time observations, session-wide ranks, and shared window benchmarks."""
    # Truncate before build_observations so future bars are structurally unreachable.
    truncated = replay.select_prefix(snapshot.summaries_by_ticker, session_date)
    all_obs = replay.build_observations(truncated, session_date)
    top_n_by_horizon = replay.rank_observations(all_obs, registration.top_n)
    top_n_keys = {
        (obs.ticker, horizon.value)
        for horizon, ranked in top_n_by_horizon.items()
        for obs in ranked
    }

    rank_map: dict[tuple[str, str], tuple[int | None, bool]] = {}
    for horizon in CRITERIA_BY_HORIZON:
        horizon_obs = [o for o in all_obs if o.horizon == horizon]
        ranked_all = sorted(
            (o for o in horizon_obs if o.ratio is not None),
            key=lambda o: (-o.ratio, o.ticker),
        )
        for pos, obs in enumerate(ranked_all, start=1):
            key = (obs.ticker, horizon.value)
            rank_map[key] = (pos, key in top_n_keys)
        for obs in horizon_obs:
            if obs.ratio is None:
                rank_map[(obs.ticker, horizon.value)] = (None, False)

    obs_by_ticker: dict[str, list[replay.Observation]] = {}
    for obs in all_obs:
        obs_by_ticker.setdefault(obs.ticker, []).append(obs)

    bar_by_ticker = {bar.ticker: bar for bar in snapshot.rows_by_date.get(session_date, ())}

    costs = IdxCosts(
        buy_fee_pct=registration.buy_fee_pct,
        sell_fee_pct=registration.sell_fee_pct,
    )
    benchmarks: dict[int, tuple[date | None, date | None, replay.BenchmarkProxy | None]] = {}
    cal_len = len(snapshot.calendar)
    for _, horizon_sessions in registration.horizons:
        entry_idx = pick_index + 1
        exit_idx = pick_index + horizon_sessions
        entry_date = snapshot.calendar[entry_idx] if entry_idx < cal_len else None
        exit_date = snapshot.calendar[exit_idx] if exit_idx < cal_len else None
        if exit_date is not None:
            bm = replay.benchmark_proxy(
                snapshot.summaries_by_ticker,
                snapshot.calendar,
                pick_index,
                horizon_sessions,
                costs,
            )
        else:
            bm = None
        benchmarks[horizon_sessions] = (entry_date, exit_date, bm)

    return _SessionWork(
        obs_by_ticker=obs_by_ticker,
        rank_map=rank_map,
        bar_by_ticker=bar_by_ticker,
        benchmarks=benchmarks,
    )


def _benchmark_components_fingerprint(
    *,
    entry_date: date,
    exit_date: date,
    horizon_sessions: int,
    costs: IdxCosts,
    bm: replay.BenchmarkProxy,
) -> str:
    payload = {
        "entry": entry_date.isoformat(),
        "exit": exit_date.isoformat(),
        "horizon_sessions": horizon_sessions,
        "buy_fee_pct": _canonical_decimal(costs.buy_fee_pct),
        "sell_fee_pct": _canonical_decimal(costs.sell_fee_pct),
        "components": [[ticker, _canonical_decimal(ret)] for ticker, ret in bm.components],
        "exclusions": list(bm.exclusions),
    }
    return hashlib.sha256(
        json.dumps(payload, sort_keys=True, separators=(",", ":")).encode("utf-8")
    ).hexdigest()


def _evaluate_outcome_row(
    *,
    run_id: uuid.UUID,
    observation_id: uuid.UUID,
    obs: replay.Observation,
    adapted: replay.AdaptedOutcome,
    horizon_sessions: int,
    evaluated_as_of: date,
    source_fingerprint: str,
    entry_date: date | None,
    exit_date: date | None,
    bm_return_pct: Decimal | None,
    bm_id: uuid.UUID | None,
    guard_version: str,
) -> tuple[dict[str, Any], str]:
    """Translate ``AdaptedOutcome`` + prefix/window guards into a store row and count bucket."""
    flags: list[str] = []
    if not obs.quality.clean:
        flags.append(f"prefix:{obs.quality.reason}")
    if adapted.quality.checked > 0 and not adapted.quality.clean:
        flags.append(f"window:{adapted.quality.reason}")

    if adapted.outcome is None:
        return (
            {
                "run_id": run_id,
                "observation_id": observation_id,
                "horizon_sessions": horizon_sessions,
                "evaluation_revision": 1,
                "evaluated_as_of": evaluated_as_of,
                "source_revision_fingerprint": source_fingerprint,
                "entry_session_date": entry_date,
                "exit_session_date": exit_date,
                "entered": False,
                "reason": adapted.reason,
                "entry_price": None,
                "exit_price": None,
                "net_return_pct": None,
                "benchmark_return_pct": bm_return_pct,
                "excess_return_pct": None,
                "benchmark_id": bm_id,
                "data_quality_exclusion_reason": adapted.reason,
                "guard_flags": flags,
                "outcome_version": OUTCOME_VERSION,
                "guard_version": guard_version,
            },
            "excluded",
        )

    out = adapted.outcome
    net_return_pct = out.net_return_pct
    excess_return_pct = out.excess_return_pct
    exclusion_reason: str | None = None

    if out.reason in _UNRESOLVED_REASONS:
        if adapted.reason in _WINDOW_MISSING_REASONS:
            exclusion_reason = adapted.reason
        bucket = "unresolved"
    elif out.reason in _NOT_ENTERED_REASONS:
        bucket = "not_entered"
    else:
        window_dirty = adapted.quality.checked > 0 and not adapted.quality.clean
        prefix_dirty = not obs.quality.clean
        if window_dirty or prefix_dirty:
            net_return_pct = None
            excess_return_pct = None
            if adapted.quality.flagged or obs.quality.flagged:
                exclusion_reason = "corporate_action_suspected"
            elif window_dirty:
                exclusion_reason = adapted.quality.reason
            else:
                exclusion_reason = obs.quality.reason
            bucket = "excluded"
        else:
            bucket = "completed"

    return (
        {
            "run_id": run_id,
            "observation_id": observation_id,
            "horizon_sessions": horizon_sessions,
            "evaluation_revision": 1,
            "evaluated_as_of": evaluated_as_of,
            "source_revision_fingerprint": source_fingerprint,
            "entry_session_date": entry_date,
            "exit_session_date": exit_date,
            "entered": out.entered,
            "reason": out.reason,
            "entry_price": out.entry_price,
            "exit_price": out.exit_price,
            "net_return_pct": net_return_pct,
            "benchmark_return_pct": out.benchmark_return_pct,
            "excess_return_pct": excess_return_pct,
            "benchmark_id": bm_id,
            "data_quality_exclusion_reason": exclusion_reason,
            "guard_flags": flags,
            "outcome_version": OUTCOME_VERSION,
            "guard_version": guard_version,
        },
        bucket,
    )


def _committed_chunk_keys(session: Session, run_id: uuid.UUID) -> set[str]:
    rows = session.scalars(
        select(StockPickAuditEvent.chunk_key).where(
            StockPickAuditEvent.run_id == run_id,
            StockPickAuditEvent.event_type == "chunk_committed",
            StockPickAuditEvent.chunk_key.is_not(None),
        )
    ).all()
    return {key for key in rows if key is not None}


def verify_run_complete(
    session: Session,
    run: StockPickRun,
    registration: Registration,
    snapshot: SourceSnapshot,
    chunks: Sequence[ReplayChunk],
) -> tuple[bool, str]:
    """Verify every planned chunk is committed and session/horizon rank membership reconciles."""
    if not chunks:
        return False, "no_planned_chunks"

    planned_keys = {chunk.chunk_key for chunk in chunks}
    committed_keys = _committed_chunk_keys(session, run.id)
    missing_chunks = planned_keys - committed_keys
    if missing_chunks:
        return False, f"missing_chunks:{len(missing_chunks)}"

    observations = list(
        session.scalars(
            select(StockPickObservation).where(StockPickObservation.run_id == run.id)
        ).all()
    )
    by_session_horizon: dict[tuple[date, str], list[StockPickObservation]] = {}
    for obs in observations:
        by_session_horizon.setdefault((obs.session_date, obs.screener_horizon), []).append(obs)

    expected_obs_count = 0
    for session_date in snapshot.pick_sessions:
        expected_tickers = set(_session_universe(snapshot, session_date))
        for horizon in CRITERIA_BY_HORIZON:
            group = by_session_horizon.get((session_date, horizon.value), [])
            observed_tickers = {o.ticker for o in group}
            if observed_tickers != expected_tickers or len(group) != len(expected_tickers):
                return (
                    False,
                    f"missing_observations:{session_date.isoformat()}:{horizon.value}",
                )
            expected_obs_count += len(expected_tickers)

            non_null = [o for o in group if o.ratio is not None]
            null_ratio = [o for o in group if o.ratio is None]
            expected_top_n = min(registration.top_n, len(non_null))
            top_n_rows = [o for o in group if o.in_top_n]

            if len(top_n_rows) != expected_top_n:
                return (
                    False,
                    f"top_n_count_mismatch:{session_date.isoformat()}:{horizon.value}",
                )
            if any(o.deterministic_rank is not None or o.in_top_n for o in null_ratio):
                return (
                    False,
                    f"null_ratio_ranked:{session_date.isoformat()}:{horizon.value}",
                )
            ranks = {o.deterministic_rank for o in non_null}
            if ranks != set(range(1, len(non_null) + 1)):
                return (
                    False,
                    f"rank_sequence_mismatch:{session_date.isoformat()}:{horizon.value}",
                )
            if any(
                o.ratio is None
                or o.deterministic_rank is None
                or o.deterministic_rank > expected_top_n
                for o in top_n_rows
            ):
                return (
                    False,
                    f"top_n_rank_mismatch:{session_date.isoformat()}:{horizon.value}",
                )

    if len(observations) != expected_obs_count:
        return False, f"unexpected_observation_count:{len(observations)}!={expected_obs_count}"

    outcome_count = session.scalar(
        select(func.count()).select_from(StockPickOutcome).where(StockPickOutcome.run_id == run.id)
    )
    expected_outcomes = expected_obs_count * len(registration.horizons)
    if outcome_count != expected_outcomes:
        return False, f"missing_outcomes:{outcome_count}!={expected_outcomes}"

    return True, "ok"


def _build_report(
    session: Session,
    run: StockPickRun,
    *,
    chunks_done: int,
    chunks_total: int,
    incomplete_sessions: int,
) -> ReplayReport:
    obs_count = int(
        session.scalar(
            select(func.count())
            .select_from(StockPickObservation)
            .where(StockPickObservation.run_id == run.id)
        )
        or 0
    )
    return ReplayReport(
        run_id=run.id,
        status=run.status.value,
        chunks_done=chunks_done,
        chunks_total=chunks_total,
        observations=obs_count,
        completed=run.completed_count,
        unresolved=run.unresolved_count,
        excluded=run.excluded_count,
        incomplete_sessions=incomplete_sessions,
    )


def _check_completed_run_fingerprints(
    run: StockPickRun,
    registration: Registration,
    snapshot: SourceSnapshot,
) -> None:
    expected = (
        ("mode", run.mode, StockPickRunMode.REPLAY),
        ("analysis_version", run.analysis_version, registration.analysis_version),
        ("source_snapshot_id", run.source_snapshot_id, snapshot.snapshot_id),
        ("source_snapshot_fingerprint", run.source_snapshot_fingerprint, snapshot.fingerprint),
        ("registration_fingerprint", run.registration_fingerprint, registration.fingerprint()),
        ("code_version", run.code_version, CODE_VERSION),
        ("criteria_version", run.criteria_version, CRITERIA_VERSION),
        ("outcome_version", run.outcome_version, OUTCOME_VERSION),
        ("guard_version", run.guard_version, registration.guard_version),
        ("band_rules_version", run.band_rules_version, BAND_RULES_VERSION),
        ("range_start", run.range_start, registration.replay_start),
        ("range_end", run.range_end, registration.replay_end),
        (
            "source_cutoff_date",
            run.source_cutoff_date,
            snapshot.calendar[-1] if snapshot.calendar else None,
        ),
    )
    mismatches = [
        f"{name} (stored={stored!r}, provided={provided!r})"
        for name, stored, provided in expected
        if stored != provided
    ]
    if mismatches:
        raise store.FingerprintMismatchError(
            "Cannot reuse completed run with changed frozen identity/fingerprints: "
            + ", ".join(mismatches)
        )


def run_replay(
    session_factory: Callable[[], Session],
    registration: Registration,
    *,
    request_key: str,
    worker_id: str,
    max_chunks: int | None = None,
    now: datetime | None = None,
) -> ReplayReport:
    """Admit or resume a stock-pick replay run and execute up to ``max_chunks`` pending chunks."""
    if not isinstance(request_key, str) or not request_key.strip():
        raise ValueError("request_key must be a non-empty string")
    if not isinstance(worker_id, str) or not worker_id.strip():
        raise ValueError("worker_id must be a non-empty string")
    if max_chunks is not None and (isinstance(max_chunks, bool) or max_chunks < 1):
        raise ValueError("max_chunks must be None or an integer >= 1")

    ts = _now_utc(now)
    reg_fp = registration.fingerprint()
    costs = IdxCosts(
        buy_fee_pct=registration.buy_fee_pct,
        sell_fee_pct=registration.sell_fee_pct,
    )

    # Phase 1: capture snapshot, plan chunks, and admit or resume with exclusive lease.
    db = session_factory()
    try:
        snapshot = capture_snapshot(db, registration)
        chunks = plan_chunks(registration, snapshot)
        chunks_total = len(chunks)
        source_cutoff = snapshot.calendar[-1] if snapshot.calendar else None

        existing = store.get_run_by_request_key(db, request_key)
        if existing is not None:
            if existing.status is StockPickRunStatus.COMPLETED:
                _check_completed_run_fingerprints(existing, registration, snapshot)
                committed_keys = _committed_chunk_keys(db, existing.id)
                return _build_report(
                    db,
                    existing,
                    chunks_done=len(committed_keys),
                    chunks_total=chunks_total,
                    incomplete_sessions=len(snapshot.incomplete_sessions),
                )
            run = store.resume_run(
                db,
                existing.id,
                worker_id=worker_id,
                lease_seconds=DEFAULT_LEASE_SECONDS,
                source_snapshot_fingerprint=snapshot.fingerprint,
                registration_fingerprint=reg_fp,
                code_version=CODE_VERSION,
                criteria_version=CRITERIA_VERSION,
                outcome_version=OUTCOME_VERSION,
                guard_version=registration.guard_version,
                band_rules_version=BAND_RULES_VERSION,
                analysis_version=registration.analysis_version,
                source_snapshot_id=snapshot.snapshot_id,
                actor=worker_id,
                event_key=f"run_resumed:{worker_id}:{new_uuid().hex}",
                now=ts,
            )
            run_id = run.id
        else:
            run, _ = store.admit_run(
                db,
                mode=StockPickRunMode.REPLAY,
                request_key=request_key,
                analysis_version=registration.analysis_version,
                source_snapshot_id=snapshot.snapshot_id,
                source_snapshot_fingerprint=snapshot.fingerprint,
                registration_config=registration.canonical(),
                registration_fingerprint=reg_fp,
                code_version=CODE_VERSION,
                criteria_version=CRITERIA_VERSION,
                outcome_version=OUTCOME_VERSION,
                guard_version=registration.guard_version,
                band_rules_version=BAND_RULES_VERSION,
                actor=worker_id,
                range_start=registration.replay_start,
                range_end=registration.replay_end,
                source_cutoff_date=source_cutoff,
                now=ts,
            )
            acquired = store.acquire_run_lease(
                db,
                run.id,
                worker_id=worker_id,
                lease_seconds=DEFAULT_LEASE_SECONDS,
                actor=worker_id,
                event_key=f"lease_acquired:{worker_id}:{new_uuid().hex}",
                now=ts,
            )
            if not acquired:
                raise store.RunLeaseError(f"Could not acquire lease for run {run.id}")
            store.insert_audit_event(
                db,
                run_id=run.id,
                event_key=f"snapshot_captured:{snapshot.fingerprint[:16]}",
                event_type="snapshot_captured",
                actor=worker_id,
                request_key=request_key,
                registration_fingerprint=reg_fp,
                source_snapshot_fingerprint=snapshot.fingerprint,
                counts={
                    "calendar_sessions": len(snapshot.calendar),
                    "pick_sessions": len(snapshot.pick_sessions),
                    "incomplete_sessions": len(snapshot.incomplete_sessions),
                    "chunks_total": chunks_total,
                    "source_bars": snapshot.bar_count,
                },
                details={
                    "incomplete_sessions": [d.isoformat() for d in snapshot.incomplete_sessions],
                    "source_cutoff_date": source_cutoff.isoformat() if source_cutoff else None,
                },
                occurred_at=ts,
            )
            run_id = run.id

        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()

    # Phase 2: persist source bars, execute pending chunks atomically, and finalize.
    try:
        bar_db = session_factory()
        try:
            persist_snapshot_bars(
                bar_db,
                snapshot,
                run_id=run_id,
                batch_size=DEFAULT_BAR_BATCH_SIZE,
                commit_batches=True,
            )
            committed_keys = _committed_chunk_keys(bar_db, run_id)
        except Exception:
            bar_db.rollback()
            raise
        finally:
            bar_db.close()

        pending = [chunk for chunk in chunks if chunk.chunk_key not in committed_keys]
        to_process = pending if max_chunks is None else pending[:max_chunks]

        session_cache: dict[date, _SessionWork] = {}
        incomplete_iso = [d.isoformat() for d in snapshot.incomplete_sessions]

        for chunk in to_process:
            work = session_cache.get(chunk.session_date)
            if work is None:
                work = _build_session_work(
                    registration, snapshot, chunk.session_date, chunk.pick_index
                )
                session_cache[chunk.session_date] = work

            chunk_db = session_factory()
            try:
                # Outer savepoint ensures benchmark, observation, and commit_chunk writes
                # roll back together atomically on both PostgreSQL and SQLite pysqlite.
                with chunk_db.begin_nested():
                    bm_ids: dict[int, uuid.UUID] = {}
                    for _, horizon_sessions in registration.horizons:
                        entry_date, exit_date, bm = work.benchmarks[horizon_sessions]
                        if entry_date is None or exit_date is None or bm is None:
                            continue
                        excluded_count = sum(count for _, count in bm.exclusions)
                        coverage = (
                            Decimal(len(bm.components)) / Decimal(bm.eligible)
                            if bm.eligible > 0
                            else None
                        )
                        bm_row, _ = store.insert_benchmark(
                            chunk_db,
                            run_id=run_id,
                            analysis_version=registration.analysis_version,
                            source_snapshot_id=snapshot.snapshot_id,
                            entry_session_date=entry_date,
                            exit_session_date=exit_date,
                            horizon_sessions=horizon_sessions,
                            buy_fee_pct=registration.buy_fee_pct,
                            sell_fee_pct=registration.sell_fee_pct,
                            outcome_version=OUTCOME_VERSION,
                            guard_version=registration.guard_version,
                            components_fingerprint=_benchmark_components_fingerprint(
                                entry_date=entry_date,
                                exit_date=exit_date,
                                horizon_sessions=horizon_sessions,
                                costs=costs,
                                bm=bm,
                            ),
                            eligible_count=bm.eligible,
                            excluded_count=excluded_count,
                            availability_reason=(
                                "ok" if bm.return_pct is not None else "no_eligible_components"
                            ),
                            component_tickers=[ticker for ticker, _ in bm.components],
                            component_returns={ticker: str(ret) for ticker, ret in bm.components},
                            exclusion_reasons=dict(bm.exclusions),
                            coverage=coverage,
                            proxy_return_pct=bm.return_pct,
                            benchmark_label=bm.label,
                        )
                        bm_ids[horizon_sessions] = bm_row.id

                    outcome_dicts: list[dict[str, Any]] = []
                    considered_delta = 0
                    completed_delta = 0
                    unresolved_delta = 0
                    excluded_delta = 0

                    assert source_cutoff is not None
                    for ticker in chunk.tickers:
                        pick_bar = work.bar_by_ticker.get(ticker)
                        pick_close = pick_bar.close if pick_bar is not None else None
                        ticker_rows = snapshot.summaries_by_ticker.get(ticker, ())

                        for obs in work.obs_by_ticker.get(ticker, ()):
                            band_idx = replay.assign_band(obs.ratio, registration.bands)
                            det_rank, in_top_n = work.rank_map[(obs.ticker, obs.horizon.value)]
                            obs_row, _ = store.insert_observation(
                                chunk_db,
                                run_id=run_id,
                                analysis_version=registration.analysis_version,
                                source_snapshot_id=snapshot.snapshot_id,
                                session_date=obs.session_date,
                                ticker=obs.ticker,
                                screener_horizon=obs.horizon.value,
                                eligibility_reason=obs.reason,
                                criteria_version=CRITERIA_VERSION,
                                met_keys=obs.met,
                                unmet_keys=obs.unmet,
                                unevaluable_keys=obs.unevaluable,
                                frozen_weights={k: str(w) for k, w in obs.weights},
                                score=obs.score,
                                reachable_ceiling=obs.reachable_ceiling,
                                ratio=obs.ratio,
                                score_band=_format_band(band_idx, registration.bands),
                                deterministic_rank=det_rank,
                                in_top_n=in_top_n,
                                pick_close=pick_close,
                                guard_flags=_guard_flags(obs.quality),
                            )

                            for _, horizon_sessions in registration.horizons:
                                entry_date, exit_date, bm = work.benchmarks[horizon_sessions]
                                bm_return_pct = bm.return_pct if bm is not None else None
                                adapted = replay.adapt_outcome(
                                    ticker_rows,
                                    snapshot.calendar,
                                    chunk.pick_index,
                                    horizon_sessions,
                                    costs,
                                    bm_return_pct,
                                )
                                outcome_dict, bucket = _evaluate_outcome_row(
                                    run_id=run_id,
                                    observation_id=obs_row.id,
                                    obs=obs,
                                    adapted=adapted,
                                    horizon_sessions=horizon_sessions,
                                    evaluated_as_of=source_cutoff,
                                    source_fingerprint=snapshot.fingerprint,
                                    entry_date=entry_date,
                                    exit_date=exit_date,
                                    bm_return_pct=bm_return_pct,
                                    bm_id=bm_ids.get(horizon_sessions),
                                    guard_version=registration.guard_version,
                                )
                                outcome_dicts.append(outcome_dict)
                                considered_delta += 1
                                if bucket == "completed":
                                    completed_delta += 1
                                elif bucket == "unresolved":
                                    unresolved_delta += 1
                                elif bucket == "excluded":
                                    excluded_delta += 1

                    next_chunks_done = len(committed_keys) + 1
                    checkpoint = {
                        "session_date": chunk.session_date.isoformat(),
                        "ticker_from": chunk.tickers[0],
                        "ticker_to": chunk.tickers[-1],
                        "chunk_index": chunk.chunk_index,
                        "chunks_done": next_chunks_done,
                        "chunks_total": chunks_total,
                        "incomplete_sessions_count": len(snapshot.incomplete_sessions),
                        "incomplete_sessions": incomplete_iso,
                    }
                    store.commit_chunk(
                        chunk_db,
                        run_id,
                        worker_id=worker_id,
                        chunk_key=chunk.chunk_key,
                        actor=worker_id,
                        checkpoint=checkpoint,
                        outcomes=outcome_dicts,
                        considered_delta=considered_delta,
                        completed_delta=completed_delta,
                        unresolved_delta=unresolved_delta,
                        excluded_delta=excluded_delta,
                        now=ts,
                    )
                chunk_db.commit()
                committed_keys.add(chunk.chunk_key)
            except Exception:
                chunk_db.rollback()
                raise
            finally:
                chunk_db.close()

        # Phase 3: verify completion or pause cleanly and release lease.
        final_db = session_factory()
        try:
            run = store.get_run(final_db, run_id)
            assert run is not None
            chunks_done = len(committed_keys)

            if chunks_total == 0:
                run = store.transition_run_status(
                    final_db,
                    run_id,
                    worker_id=worker_id,
                    status=StockPickRunStatus.FAILED,
                    actor=worker_id,
                    event_key=f"run_failed_empty:{worker_id}:{new_uuid().hex}",
                    error_classification="NoCertifiedSessions",
                    last_error="no certified pick sessions in replay range",
                    release_lease=True,
                    now=ts,
                )
            elif chunks_done >= chunks_total:
                ok, reason = verify_run_complete(final_db, run, registration, snapshot, chunks)
                if ok:
                    run = store.transition_run_status(
                        final_db,
                        run_id,
                        worker_id=worker_id,
                        status=StockPickRunStatus.COMPLETED,
                        actor=worker_id,
                        event_key=f"run_completed:{worker_id}:{new_uuid().hex}",
                        release_lease=True,
                        now=ts,
                    )
                else:
                    run = store.transition_run_status(
                        final_db,
                        run_id,
                        worker_id=worker_id,
                        status=StockPickRunStatus.FAILED,
                        actor=worker_id,
                        event_key=f"run_reconcile_failed:{worker_id}:{new_uuid().hex}",
                        error_classification="ReconciliationFailed",
                        last_error=reason,
                        release_lease=True,
                        now=ts,
                    )
            else:
                run = store.transition_run_status(
                    final_db,
                    run_id,
                    worker_id=worker_id,
                    status=StockPickRunStatus.PAUSED,
                    actor=worker_id,
                    event_key=f"run_paused:{worker_id}:{chunks_done}:{new_uuid().hex}",
                    release_lease=True,
                    now=ts,
                )

            final_db.commit()
            return _build_report(
                final_db,
                run,
                chunks_done=chunks_done,
                chunks_total=chunks_total,
                incomplete_sessions=len(snapshot.incomplete_sessions),
            )
        except Exception:
            final_db.rollback()
            raise
        finally:
            final_db.close()
    except Exception as exc:
        sanitized = _sanitize_error(exc)
        recovery_db = session_factory()
        try:
            store.transition_run_status(
                recovery_db,
                run_id,
                worker_id=worker_id,
                status=StockPickRunStatus.FAILED,
                actor=worker_id,
                event_key=f"run_failed:{worker_id}:{new_uuid().hex}",
                error_classification=type(exc).__name__,
                last_error=sanitized,
                release_lease=True,
                now=ts,
            )
            recovery_db.commit()
        except Exception:
            recovery_db.rollback()
        finally:
            recovery_db.close()
        raise
