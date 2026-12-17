"""Tests for stock-pick replay job core and handler (Spec D1 / Task REPLAY-O)."""

from __future__ import annotations

import ast
import json
import uuid
from dataclasses import replace
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select

from aidss.config import Settings, get_settings
from aidss.db.base import get_sessionmaker
from aidss.db.models import (
    DailyTradingSummary,
    JobQueueEntry,
    JobStatus,
    StockPickBenchmark,
    StockPickObservation,
    StockPickOutcome,
    StockPickRun,
    StockPickRunStatus,
    StockPickSourceBar,
)
from aidss.jobs import queue
from aidss.jobs.handlers import PermanentJobError, get_handler, registered_types
from aidss.jobs.worker import Scheduler, Worker
from aidss.picks import store
from aidss.picks.registration import Registration, registration_from_mapping

D = Decimal
ROOT = Path(__file__).resolve().parents[1]
BASE_DATE = date(2025, 10, 1)
FIXED_NOW = datetime(2026, 12, 16, 12, 0, tzinfo=UTC)
TICKERS = tuple(f"TK{i:02d}" for i in range(1, 13))


def _session_dates(count: int, start: date = BASE_DATE) -> list[date]:
    """Deterministic weekday calendar so session dates never fall on weekends."""
    out: list[date] = []
    cur = start
    while len(out) < count:
        if cur.weekday() < 5:
            out.append(cur)
        cur += timedelta(days=1)
    return out


def _seed_market(
    session,
    *,
    num_sessions: int = 70,
    tickers: tuple[str, ...] = TICKERS,
    incomplete_indices: dict[int, int] | None = None,
    zero_volume_cells: set[tuple[str, int]] | None = None,
    delist_after: dict[str, int] | None = None,
    split_cells: set[tuple[str, int]] | None = None,
    absurd_from_index: int | None = None,
) -> list[date]:
    """Populate DailyTradingSummary with a deterministic compact synthetic market."""
    dates = _session_dates(num_sessions)
    incomplete_indices = incomplete_indices or {}
    zero_volume_cells = zero_volume_cells or set()
    delist_after = delist_after or {}
    split_cells = split_cells or set()

    prev_close: dict[str, Decimal] = {
        ticker: D(1000 + idx * 50) for idx, ticker in enumerate(tickers)
    }

    rows: list[DailyTradingSummary] = []
    for day_idx, sdate in enumerate(dates):
        active_tickers = tickers
        if day_idx in incomplete_indices:
            active_tickers = tickers[: incomplete_indices[day_idx]]

        for t_idx, ticker in enumerate(active_tickers):
            if ticker in delist_after and day_idx > delist_after[ticker]:
                continue

            pclose = prev_close[ticker]
            if absurd_from_index is not None and day_idx >= absurd_from_index:
                open_p = D("9999999")
                high_p = D("10000500")
                low_p = D("9999000")
                close_p = D("10000000")
                vol = D("999999999")
            elif (ticker, day_idx) in split_cells:
                # 50% drop from previous_close breaches the 35%/25%/20% IDX band.
                close_p = (pclose * D("0.50")).quantize(D("0.01"))
                open_p = close_p
                high_p = close_p
                low_p = close_p
                vol = D(100000 + t_idx * 1000)
            else:
                # Small deterministic drift + gentle oscillation within IDX bands.
                step_bps = ((day_idx * 7 + t_idx * 13) % 9) - 4  # -4 .. +4 -> -1.2%..+1.2%
                drift = D(step_bps) * D("0.003") + D(t_idx % 3) * D("0.001")
                open_p = (pclose * (D(1) + drift / D(2))).quantize(D("0.01"))
                close_p = (pclose * (D(1) + drift)).quantize(D("0.01"))
                if close_p <= D(100):
                    close_p = D(100)
                if open_p <= D(100):
                    open_p = D(100)
                high_p = max(open_p, close_p) + D(5)
                low_p = max(D(50), min(open_p, close_p) - D(5))
                if (ticker, day_idx) in zero_volume_cells:
                    vol = D(0)
                else:
                    vol = D(50000 + (t_idx + 1) * 2500 + (day_idx % 5) * 1000)

            rows.append(
                DailyTradingSummary(
                    ticker=ticker,
                    session_date=sdate,
                    open_price=open_p,
                    high=high_p,
                    low=low_p,
                    close=close_p,
                    previous_close=pclose,
                    volume=vol,
                    value=close_p * vol,
                    fetched_at=FIXED_NOW,
                )
            )
            prev_close[ticker] = close_p

    session.add_all(rows)
    session.commit()
    return dates


def _make_registration(
    dates: list[date],
    *,
    analysis_version: str = "test-replay-v1",
    warmup_sessions: int = 59,
    start_idx: int = 59,
    end_idx: int | None = None,
    chunk_size: int = 100,
    top_n: int = 5,
    buy_fee_pct: str = "0.15",
    sell_fee_pct: str = "0.25",
    completeness_pct: str = "90",
) -> Registration:
    if end_idx is None:
        end_idx = len(dates) - 1
    return registration_from_mapping(
        {
            "analysis_version": analysis_version,
            "buy_fee_pct": buy_fee_pct,
            "sell_fee_pct": sell_fee_pct,
            "completeness_pct": completeness_pct,
            "bands": [["0", "0.25"], ["0.25", "0.5"], ["0.5", "0.75"], ["0.75", "1"]],
            "top_n": top_n,
            "horizons": {"1d": 1, "7d": 5, "14d": 10, "30d": 21},
            "interval_pct": "95",
            "warmup_sessions": warmup_sessions,
            "replay_start": dates[start_idx].isoformat(),
            "replay_end": dates[end_idx].isoformat(),
            "guard_version": "d2b-1",
            "chunk_size": chunk_size,
        }
    )


def _dump_run_rows(session, run_id: uuid.UUID) -> dict[str, list[tuple]]:
    obs_rows = list(
        session.scalars(
            select(StockPickObservation)
            .where(StockPickObservation.run_id == run_id)
            .order_by(
                StockPickObservation.session_date.asc(),
                StockPickObservation.screener_horizon.asc(),
                StockPickObservation.ticker.asc(),
            )
        ).all()
    )
    obs_key_by_id = {o.id: (o.session_date, o.ticker, o.screener_horizon) for o in obs_rows}
    obs_tuples = [
        (
            o.session_date,
            o.ticker,
            o.screener_horizon,
            o.eligibility_reason,
            o.met_keys,
            o.unmet_keys,
            o.unevaluable_keys,
            o.frozen_weights,
            o.score,
            o.reachable_ceiling,
            o.ratio,
            o.score_band,
            o.deterministic_rank,
            o.in_top_n,
            o.pick_close,
            o.guard_flags,
        )
        for o in obs_rows
    ]

    bm_rows = list(
        session.scalars(
            select(StockPickBenchmark)
            .where(StockPickBenchmark.run_id == run_id)
            .order_by(
                StockPickBenchmark.entry_session_date.asc(),
                StockPickBenchmark.exit_session_date.asc(),
                StockPickBenchmark.horizon_sessions.asc(),
            )
        ).all()
    )
    bm_tuples = [
        (
            b.entry_session_date,
            b.exit_session_date,
            b.horizon_sessions,
            b.benchmark_label,
            b.buy_fee_pct,
            b.sell_fee_pct,
            b.component_tickers,
            b.component_returns,
            b.eligible_count,
            b.excluded_count,
            b.exclusion_reasons,
            b.coverage,
            b.proxy_return_pct,
            b.availability_reason,
        )
        for b in bm_rows
    ]

    out_rows = list(
        session.scalars(select(StockPickOutcome).where(StockPickOutcome.run_id == run_id)).all()
    )
    out_tuples = sorted(
        (
            obs_key_by_id[o.observation_id],
            o.horizon_sessions,
            o.evaluation_revision,
            o.evaluated_as_of,
            o.entry_session_date,
            o.exit_session_date,
            o.entered,
            o.reason,
            o.entry_price,
            o.exit_price,
            o.net_return_pct,
            o.benchmark_return_pct,
            o.excess_return_pct,
            o.data_quality_exclusion_reason,
            o.guard_flags,
        )
        for o in out_rows
    )
    return {"observations": obs_tuples, "benchmarks": bm_tuples, "outcomes": out_tuples}


# --- Settings and registration loading -------------------------------------


def test_replay_settings_defaults_and_validation() -> None:
    s = Settings()
    assert s.stock_pick_replay_enabled is False
    assert s.stock_pick_replay_chunks_per_job == 5
    assert s.stock_pick_registration_path == ""

    with pytest.raises(ValidationError):
        Settings(stock_pick_replay_chunks_per_job=0)
    with pytest.raises(ValidationError):
        Settings(stock_pick_replay_chunks_per_job=-3)


def test_owner_registration_file_loads() -> None:
    from aidss.picks.replay_job import load_registration

    reg = load_registration(ROOT / "deploy" / "analysis" / "stock_pick_registration.json")
    assert reg.analysis_version == "stock-pick-replay-v1"
    assert reg.chunk_size == 100
    assert reg.top_n == 20


# --- Core replay invariants ------------------------------------------------


def test_chunked_run_equals_single_shot_row_for_row(session, session_factory) -> None:
    from aidss.picks.replay_job import run_replay

    dates = _seed_market(
        session,
        num_sessions=66,
        zero_volume_cells={("TK03", 60)},
        delist_after={"TK12": 61},
    )

    single_reg = _make_registration(
        dates, analysis_version="single-v1", start_idx=59, end_idx=65, chunk_size=100, top_n=5
    )
    single_report = run_replay(
        session_factory,
        single_reg,
        request_key="req:single",
        worker_id="worker-single",
        max_chunks=None,
        now=FIXED_NOW,
    )
    assert single_report.status == StockPickRunStatus.COMPLETED.value
    assert single_report.chunks_done == single_report.chunks_total
    assert single_report.chunks_total == 7  # 7 pick sessions, 1 chunk each
    assert single_report.observations > 0
    assert single_report.completed > 0
    assert single_report.unresolved > 0

    chunked_reg = _make_registration(
        dates, analysis_version="chunked-v1", start_idx=59, end_idx=65, chunk_size=4, top_n=5
    )
    steps = 0
    while True:
        steps += 1
        chunked_report = run_replay(
            session_factory,
            chunked_reg,
            request_key="req:chunked",
            worker_id=f"worker-slice-{steps}",
            max_chunks=2,
            now=FIXED_NOW + timedelta(seconds=steps),
        )
        if chunked_report.status == StockPickRunStatus.COMPLETED.value:
            break
        assert chunked_report.status == StockPickRunStatus.PAUSED.value
        assert chunked_report.chunks_done < chunked_report.chunks_total
        assert steps < 30

    assert steps > 1
    assert chunked_report.chunks_done == chunked_report.chunks_total
    assert chunked_report.observations == single_report.observations
    assert chunked_report.completed == single_report.completed
    assert chunked_report.unresolved == single_report.unresolved
    assert chunked_report.excluded == single_report.excluded

    with session_factory() as check_db:
        single_dump = _dump_run_rows(check_db, single_report.run_id)
        chunked_dump = _dump_run_rows(check_db, chunked_report.run_id)
        assert chunked_dump == single_dump

        # Verify raw source bars were stored via insert_source_bar.
        bar_count = check_db.scalar(
            select(func.count())
            .select_from(StockPickSourceBar)
            .where(StockPickSourceBar.run_id == single_report.run_id)
        )
        expected_bars = check_db.scalar(
            select(func.count())
            .select_from(DailyTradingSummary)
            .where(DailyTradingSummary.session_date <= single_reg.replay_end)
        )
        assert bar_count == expected_bars

        # Zero-volume ticker on day 60 is excluded from day 60's observations,
        # while delisted TK12 is still recorded on days 59..61.
        day60_tickers = {o[1] for o in single_dump["observations"] if o[0] == dates[60]}
        assert "TK03" not in day60_tickers
        assert "TK12" in day60_tickers
        day62_tickers = {o[1] for o in single_dump["observations"] if o[0] == dates[62]}
        assert "TK12" not in day62_tickers

        # Benchmark proxy is never labelled IHSG.
        assert single_dump["benchmarks"]
        for bm in single_dump["benchmarks"]:
            assert "ihsg" not in bm[3].lower()


def test_crash_mid_chunk_then_resume_equals_clean_run(
    session, session_factory, monkeypatch
) -> None:
    from aidss.picks.replay_job import run_replay

    dates = _seed_market(session, num_sessions=64)
    clean_reg = _make_registration(
        dates, analysis_version="clean-v1", start_idx=59, end_idx=63, chunk_size=4, top_n=4
    )
    clean_report = run_replay(
        session_factory,
        clean_reg,
        request_key="req:clean",
        worker_id="worker-clean",
        now=FIXED_NOW,
    )
    assert clean_report.status == StockPickRunStatus.COMPLETED.value

    crash_reg = _make_registration(
        dates, analysis_version="crash-v1", start_idx=59, end_idx=63, chunk_size=4, top_n=4
    )
    original_commit_chunk = store.commit_chunk
    calls = {"n": 0}

    def flaky_commit_chunk(*args, **kwargs):
        calls["n"] += 1
        if calls["n"] == 3:
            raise RuntimeError("db write exploded postgresql://aidss:supersecretpass@db:5432/aidss")
        return original_commit_chunk(*args, **kwargs)

    monkeypatch.setattr(store, "commit_chunk", flaky_commit_chunk)

    with pytest.raises(RuntimeError, match="db write exploded"):
        run_replay(
            session_factory,
            crash_reg,
            request_key="req:crash",
            worker_id="worker-1",
            now=FIXED_NOW,
        )

    # Verify rollback of chunk 3, preserved checkpoint at chunk 2, sanitized error audit.
    with session_factory() as check_db:
        run = store.get_run_by_request_key(check_db, "req:crash")
        assert run is not None
        assert run.status != StockPickRunStatus.COMPLETED
        assert run.worker_lease_owner is None
        assert run.checkpoint is not None
        assert run.checkpoint["chunks_done"] == 2
        assert run.last_error is not None
        assert "supersecretpass" not in run.last_error

        events = store.list_audit_events(check_db, run.id)
        committed_events = [e for e in events if e.event_type == "chunk_committed"]
        assert len(committed_events) == 2
        error_events = [e for e in events if e.error_classification == "RuntimeError"]
        assert len(error_events) == 1
        assert "supersecretpass" not in json.dumps(error_events[0].details)

        # Only 2 chunks * 4 tickers * 4 horizons = 32 observations persisted so far.
        obs_count = check_db.scalar(
            select(func.count())
            .select_from(StockPickObservation)
            .where(StockPickObservation.run_id == run.id)
        )
        assert obs_count == 2 * 4 * 4

    # Restore and resume from the last committed checkpoint.
    monkeypatch.setattr(store, "commit_chunk", original_commit_chunk)
    resumed_report = run_replay(
        session_factory,
        crash_reg,
        request_key="req:crash",
        worker_id="worker-2",
        now=FIXED_NOW + timedelta(minutes=2),
    )
    assert resumed_report.status == StockPickRunStatus.COMPLETED.value
    assert resumed_report.chunks_done == resumed_report.chunks_total
    assert resumed_report.observations == clean_report.observations
    assert resumed_report.completed == clean_report.completed
    assert resumed_report.unresolved == clean_report.unresolved
    assert resumed_report.excluded == clean_report.excluded

    with session_factory() as check_db:
        assert _dump_run_rows(check_db, resumed_report.run_id) == _dump_run_rows(
            check_db, clean_report.run_id
        )


def test_second_worker_cannot_duplicate_observations(session, session_factory) -> None:
    from aidss.picks.replay_job import capture_snapshot, run_replay

    dates = _seed_market(session, num_sessions=63)
    reg = _make_registration(
        dates, analysis_version="lease-v1", start_idx=59, end_idx=62, chunk_size=6, top_n=4
    )

    # First slice by worker-a completes 1 chunk and pauses.
    part = run_replay(
        session_factory,
        reg,
        request_key="req:two-workers",
        worker_id="worker-a",
        max_chunks=1,
        now=FIXED_NOW,
    )
    assert part.status == StockPickRunStatus.PAUSED.value
    assert part.chunks_done == 1

    # Simulate worker-a holding an active lease: worker-b must be rejected.
    with session_factory() as db:
        snap = capture_snapshot(db, reg)
        assert store.acquire_run_lease(
            db,
            part.run_id,
            worker_id="worker-a",
            lease_seconds=600,
            actor="worker-a",
            event_key="test:hold-lease",
            now=FIXED_NOW + timedelta(seconds=10),
        )
        db.commit()
        assert snap.fingerprint

    with pytest.raises(store.RunLeaseError):
        run_replay(
            session_factory,
            reg,
            request_key="req:two-workers",
            worker_id="worker-b",
            max_chunks=2,
            now=FIXED_NOW + timedelta(seconds=30),
        )

    # After lease expires, worker-b takes over and finishes without duplicating chunk 1.
    done = run_replay(
        session_factory,
        reg,
        request_key="req:two-workers",
        worker_id="worker-b",
        now=FIXED_NOW + timedelta(seconds=700),
    )
    assert done.status == StockPickRunStatus.COMPLETED.value

    # Re-calling on a completed run returns the same report and adds no rows.
    again = run_replay(
        session_factory,
        reg,
        request_key="req:two-workers",
        worker_id="worker-c",
        now=FIXED_NOW + timedelta(seconds=800),
    )
    assert again == done

    with session_factory() as db:
        obs_count = db.scalar(
            select(func.count())
            .select_from(StockPickObservation)
            .where(StockPickObservation.run_id == done.run_id)
        )
        assert obs_count == 4 * 12 * 4  # 4 sessions * 12 tickers * 4 horizons


def test_changed_registration_or_source_refuses_to_resume(session, session_factory) -> None:
    from aidss.picks.replay_job import run_replay

    dates = _seed_market(session, num_sessions=63)
    reg = _make_registration(
        dates, analysis_version="fp-v1", start_idx=59, end_idx=62, chunk_size=6, top_n=4
    )

    part = run_replay(
        session_factory,
        reg,
        request_key="req:fp",
        worker_id="worker-1",
        max_chunks=1,
        now=FIXED_NOW,
    )
    assert part.status == StockPickRunStatus.PAUSED.value

    # Changed registration field must raise FingerprintMismatchError.
    altered_reg = replace(reg, top_n=10)
    with pytest.raises(store.FingerprintMismatchError):
        run_replay(
            session_factory,
            altered_reg,
            request_key="req:fp",
            worker_id="worker-2",
            now=FIXED_NOW + timedelta(seconds=10),
        )

    # Mutated source bar inside replay_end must also raise FingerprintMismatchError.
    with session_factory() as db:
        row = db.scalar(
            select(DailyTradingSummary).where(
                DailyTradingSummary.ticker == "TK01",
                DailyTradingSummary.session_date == dates[60],
            )
        )
        assert row is not None
        row.close = row.close + D("10")
        db.commit()

    with pytest.raises(store.FingerprintMismatchError):
        run_replay(
            session_factory,
            reg,
            request_key="req:fp",
            worker_id="worker-2",
            now=FIXED_NOW + timedelta(seconds=20),
        )


def test_incomplete_session_excluded_and_counted_without_shortening_calendar(
    session, session_factory
) -> None:
    from aidss.picks.replay_job import capture_snapshot, plan_chunks, run_replay

    # Day 61 has only 3 of 12 tickers (< 90% of median 12) -> incomplete!
    dates = _seed_market(session, num_sessions=68, incomplete_indices={61: 3})
    reg = _make_registration(
        dates, analysis_version="incomp-v1", start_idx=59, end_idx=67, chunk_size=100, top_n=5
    )

    with session_factory() as db:
        snap = capture_snapshot(db, reg)
        assert dates[61] in snap.calendar
        assert dates[61] in snap.incomplete_sessions
        assert dates[61] not in snap.pick_sessions
        chunks = plan_chunks(reg, snap)
        assert all(c.session_date != dates[61] for c in chunks)

    report = run_replay(
        session_factory,
        reg,
        request_key="req:incomplete",
        worker_id="worker-1",
        now=FIXED_NOW,
    )
    assert report.status == StockPickRunStatus.COMPLETED.value

    with session_factory() as db:
        # Zero observations on the incomplete session date.
        incomp_obs = db.scalar(
            select(func.count())
            .select_from(StockPickObservation)
            .where(
                StockPickObservation.run_id == report.run_id,
                StockPickObservation.session_date == dates[61],
            )
        )
        assert incomp_obs == 0

        # Recorded as incomplete in run checkpoint and audit counts.
        run = store.get_run(db, report.run_id)
        assert run is not None
        assert run.checkpoint["incomplete_sessions_count"] == 1
        assert run.checkpoint["incomplete_sessions"] == [dates[61].isoformat()]

        # Pick on day 60 with H=5 MUST exit on dates[65], NOT dates[66] (calendar not shortened).
        obs_day60 = db.scalar(
            select(StockPickObservation).where(
                StockPickObservation.run_id == report.run_id,
                StockPickObservation.session_date == dates[60],
                StockPickObservation.ticker == "TK01",
                StockPickObservation.screener_horizon == "7d",
            )
        )
        assert obs_day60 is not None
        out_h5 = db.scalar(
            select(StockPickOutcome).where(
                StockPickOutcome.observation_id == obs_day60.id,
                StockPickOutcome.horizon_sessions == 5,
            )
        )
        assert out_h5 is not None
        assert out_h5.entry_session_date == dates[61]
        assert out_h5.exit_session_date == dates[65]


def test_future_bars_cannot_change_picks(session, session_factory) -> None:
    from aidss.picks.replay_job import run_replay

    # First run with 64 sessions (pick sessions 59..63).
    dates = _seed_market(session, num_sessions=64)
    reg_before = _make_registration(
        dates, analysis_version="lookahead-before", start_idx=59, end_idx=63, chunk_size=5, top_n=5
    )
    report_before = run_replay(
        session_factory,
        reg_before,
        request_key="req:before-future",
        worker_id="worker-1",
        now=FIXED_NOW,
    )

    # Append 6 absurd future sessions (indices 64..69).
    all_dates = _session_dates(70)
    with session_factory() as db:
        extra = []
        for sdate in all_dates[64:]:
            for ticker in TICKERS:
                extra.append(
                    DailyTradingSummary(
                        ticker=ticker,
                        session_date=sdate,
                        open_price=D("9999999"),
                        high=D("10000500"),
                        low=D("9999000"),
                        close=D("10000000"),
                        previous_close=D("1000"),
                        volume=D("999999999"),
                        value=D("9999999999999"),
                        fetched_at=FIXED_NOW,
                    )
                )
        db.add_all(extra)
        db.commit()

    # Run replay whose snapshot INCLUDES the absurd future sessions.
    reg_after = _make_registration(
        all_dates,
        analysis_version="lookahead-after",
        start_idx=59,
        end_idx=69,
        chunk_size=5,
        top_n=5,
    )
    report_after = run_replay(
        session_factory,
        reg_after,
        request_key="req:after-future",
        worker_id="worker-2",
        now=FIXED_NOW + timedelta(seconds=10),
    )

    with session_factory() as db:
        before_obs = _dump_run_rows(db, report_before.run_id)["observations"]
        after_obs_same_window = [
            row
            for row in _dump_run_rows(db, report_after.run_id)["observations"]
            if row[0] <= dates[63]
        ]
        assert after_obs_same_window == before_obs


def test_unresolved_windows_and_guard_exclusions(session, session_factory) -> None:
    from aidss.picks.replay_job import run_replay

    # TK01 has a split-like move in its prefix (day 30); TK02 has one in the window (day 61).
    dates = _seed_market(
        session,
        num_sessions=63,
        split_cells={("TK01", 30), ("TK02", 61)},
    )
    reg = _make_registration(
        dates, analysis_version="guard-unres-v1", start_idx=59, end_idx=62, chunk_size=100, top_n=5
    )
    report = run_replay(
        session_factory,
        reg,
        request_key="req:guard-unres",
        worker_id="worker-1",
        now=FIXED_NOW,
    )
    assert report.status == StockPickRunStatus.COMPLETED.value
    assert report.unresolved > 0
    assert report.excluded > 0

    with session_factory() as db:
        # On last session (day 62), every horizon is awaiting_entry (unresolved).
        last_obs = list(
            db.scalars(
                select(StockPickObservation).where(
                    StockPickObservation.run_id == report.run_id,
                    StockPickObservation.session_date == dates[62],
                )
            ).all()
        )
        assert last_obs
        last_outs = list(
            db.scalars(
                select(StockPickOutcome).where(
                    StockPickOutcome.observation_id.in_([o.id for o in last_obs])
                )
            ).all()
        )
        assert all(
            (not o.entered) and o.reason == "awaiting_entry" and o.net_return_pct is None
            for o in last_outs
        )

        # On day 61, H=1 resolves on day 62, while H=5/10/21 stay awaiting_exit (entered=True).
        obs_tk05_d61 = db.scalar(
            select(StockPickObservation).where(
                StockPickObservation.run_id == report.run_id,
                StockPickObservation.session_date == dates[61],
                StockPickObservation.ticker == "TK05",
                StockPickObservation.screener_horizon == "1d",
            )
        )
        assert obs_tk05_d61 is not None
        outs_tk05 = {
            o.horizon_sessions: o
            for o in db.scalars(
                select(StockPickOutcome).where(StockPickOutcome.observation_id == obs_tk05_d61.id)
            ).all()
        }
        assert outs_tk05[1].reason == "ok" and outs_tk05[1].net_return_pct is not None
        for h in (5, 10, 21):
            assert outs_tk05[h].entered is True
            assert outs_tk05[h].reason == "awaiting_exit"
            assert outs_tk05[h].entry_price is not None
            assert outs_tk05[h].exit_price is None
            assert outs_tk05[h].net_return_pct is None
            assert outs_tk05[h].benchmark_id is None

        # TK01 (prefix split on day 30): H=1 on day 59 is excluded from figures.
        obs_tk01_d59 = db.scalar(
            select(StockPickObservation).where(
                StockPickObservation.run_id == report.run_id,
                StockPickObservation.session_date == dates[59],
                StockPickObservation.ticker == "TK01",
                StockPickObservation.screener_horizon == "1d",
            )
        )
        assert obs_tk01_d59 is not None
        assert "corporate_action_suspected" in obs_tk01_d59.guard_flags
        out_tk01_h1 = db.scalar(
            select(StockPickOutcome).where(
                StockPickOutcome.observation_id == obs_tk01_d59.id,
                StockPickOutcome.horizon_sessions == 1,
            )
        )
        assert out_tk01_h1 is not None
        assert out_tk01_h1.net_return_pct is None
        assert out_tk01_h1.excess_return_pct is None
        assert out_tk01_h1.data_quality_exclusion_reason == "corporate_action_suspected"

        # TK02 (window split on day 61): H=1 on day 60 is excluded from figures.
        obs_tk02_d60 = db.scalar(
            select(StockPickObservation).where(
                StockPickObservation.run_id == report.run_id,
                StockPickObservation.session_date == dates[60],
                StockPickObservation.ticker == "TK02",
                StockPickObservation.screener_horizon == "1d",
            )
        )
        assert obs_tk02_d60 is not None
        out_tk02_h1 = db.scalar(
            select(StockPickOutcome).where(
                StockPickOutcome.observation_id == obs_tk02_d60.id,
                StockPickOutcome.horizon_sessions == 1,
            )
        )
        assert out_tk02_h1 is not None
        assert out_tk02_h1.net_return_pct is None
        assert out_tk02_h1.data_quality_exclusion_reason == "corporate_action_suspected"


def test_run_not_complete_when_chunk_is_missing(session, session_factory) -> None:
    from aidss.picks.replay_job import (
        capture_snapshot,
        plan_chunks,
        run_replay,
        verify_run_complete,
    )

    dates = _seed_market(session, num_sessions=63)
    reg = _make_registration(
        dates, analysis_version="partial-v1", start_idx=59, end_idx=62, chunk_size=4, top_n=4
    )
    # 4 sessions * 3 chunks/session = 12 chunks total. Run only 2 chunks.
    partial = run_replay(
        session_factory,
        reg,
        request_key="req:partial",
        worker_id="worker-1",
        max_chunks=2,
        now=FIXED_NOW,
    )
    assert partial.chunks_done == 2
    assert partial.chunks_total == 12
    assert partial.status != StockPickRunStatus.COMPLETED.value

    with session_factory() as db:
        run = store.get_run(db, partial.run_id)
        assert run is not None
        assert run.status is StockPickRunStatus.PAUSED
        snap = capture_snapshot(db, reg)
        chunks = plan_chunks(reg, snap)
        ok, reason = verify_run_complete(db, run, reg, snap, chunks)
        assert ok is False
        assert "missing" in reason


# --- Job handler tests -----------------------------------------------------


def test_handler_refuses_when_disabled_or_missing_registration(
    session, monkeypatch, tmp_path
) -> None:
    assert "stock_picks.replay" in registered_types()
    handler = get_handler("stock_picks.replay")

    # 1. Default settings: disabled -> PermanentJobError (non-retryable -> DEAD).
    get_settings.cache_clear()
    with pytest.raises(PermanentJobError, match="disabled"):
        handler(session, {"request_key": "req:disabled"})

    # Through Worker: dead-lettered immediately without retries.
    queued = queue.enqueue(session, "stock_picks.replay", {"request_key": "req:disabled-job"})
    session.commit()
    worker = Worker(session_factory=get_sessionmaker())
    assert worker.run_once() is True
    with get_sessionmaker()() as db:
        entry = db.get(JobQueueEntry, queued.job_id)
        assert entry is not None
        assert entry.status is JobStatus.DEAD
        assert db.scalar(select(func.count()).select_from(StockPickRun)) == 0

    # 2. Enabled, but stock_pick_registration_path is empty -> refuses.
    monkeypatch.setenv("AIDSS_STOCK_PICK_REPLAY_ENABLED", "true")
    monkeypatch.setenv("AIDSS_STOCK_PICK_REGISTRATION_PATH", "")
    get_settings.cache_clear()
    with pytest.raises(PermanentJobError, match="registration"):
        handler(session, {"request_key": "req:no-path"})

    # 3. Enabled, invalid registration JSON -> refuses.
    bad_file = tmp_path / "bad_reg.json"
    bad_file.write_text('{"analysis_version": "incomplete"}', encoding="utf-8")
    monkeypatch.setenv("AIDSS_STOCK_PICK_REGISTRATION_PATH", str(bad_file))
    get_settings.cache_clear()
    with pytest.raises(PermanentJobError, match="registration"):
        handler(session, {"request_key": "req:bad-reg"})

    # 4. Scheduler never schedules stock_picks.replay.
    scheduler = Scheduler(session_factory=get_sessionmaker(), require_leadership=False)
    scheduler.tick(now=FIXED_NOW)
    with get_sessionmaker()() as db:
        scheduled = db.scalar(
            select(func.count())
            .select_from(JobQueueEntry)
            .where(
                JobQueueEntry.job_type == "stock_picks.replay",
                JobQueueEntry.status == JobStatus.PENDING,
            )
        )
        assert scheduled == 0
    get_settings.cache_clear()


def test_handler_slices_and_reenqueues_with_dedup_key(session, monkeypatch, tmp_path) -> None:
    dates = _seed_market(session, num_sessions=62)
    reg = _make_registration(
        dates, analysis_version="handler-v1", start_idx=59, end_idx=61, chunk_size=4, top_n=4
    )
    reg_payload = {**reg.canonical(), "horizons": dict(reg.horizons)}
    reg_path = tmp_path / "reg.json"
    reg_path.write_text(json.dumps(reg_payload), encoding="utf-8")

    monkeypatch.setenv("AIDSS_STOCK_PICK_REPLAY_ENABLED", "true")
    monkeypatch.setenv("AIDSS_STOCK_PICK_REGISTRATION_PATH", str(reg_path))
    monkeypatch.setenv("AIDSS_STOCK_PICK_REPLAY_CHUNKS_PER_JOB", "4")
    get_settings.cache_clear()

    # 3 sessions * 3 chunks/session = 9 chunks -> 3 jobs (4 + 4 + 1).
    req_key = "req:handler-sliced"
    first_job = queue.enqueue(
        session,
        "stock_picks.replay",
        {"request_key": req_key},
        dedup_key=f"stock-pick-replay:{req_key}:0",
    )
    session.commit()

    worker = Worker(session_factory=get_sessionmaker())

    # Job 1: runs 4 chunks, enqueues next slice with dedup_key ":4".
    assert worker.run_once() is True
    with get_sessionmaker()() as db:
        j1 = db.get(JobQueueEntry, first_job.job_id)
        assert j1 is not None and j1.status is JobStatus.SUCCEEDED
        assert j1.result["chunks_done"] == 4
        assert j1.result["chunks_total"] == 9
        assert j1.result["status"] == StockPickRunStatus.PAUSED.value
        next_job = db.scalar(
            select(JobQueueEntry).where(JobQueueEntry.dedup_key == f"stock-pick-replay:{req_key}:4")
        )
        assert next_job is not None
        assert next_job.payload == {"request_key": req_key}
        assert next_job.status is JobStatus.PENDING

    # Job 2: runs chunks 5..8, enqueues next slice with dedup_key ":8".
    assert worker.run_once() is True
    with get_sessionmaker()() as db:
        next_job2 = db.scalar(
            select(JobQueueEntry).where(JobQueueEntry.dedup_key == f"stock-pick-replay:{req_key}:8")
        )
        assert next_job2 is not None
        assert next_job2.status is JobStatus.PENDING

    # Job 3: runs chunk 9, completes run, does NOT enqueue another job.
    assert worker.run_once() is True
    assert worker.run_once() is False

    with get_sessionmaker()() as db:
        run = store.get_run_by_request_key(db, req_key)
        assert run is not None
        assert run.status is StockPickRunStatus.COMPLETED
        total_jobs = db.scalar(
            select(func.count())
            .select_from(JobQueueEntry)
            .where(JobQueueEntry.job_type == "stock_picks.replay")
        )
        assert total_jobs == 3

    get_settings.cache_clear()


def test_replay_job_does_not_import_trading_packages() -> None:
    path = ROOT / "src" / "aidss" / "picks" / "replay_job.py"
    tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                assert not alias.name.startswith(("aidss_trader", "aidss_signals"))
        elif isinstance(node, ast.ImportFrom) and node.module:
            assert not node.module.startswith(("aidss_trader", "aidss_signals"))


def test_handler_refuses_missing_request_key_and_fingerprint_mismatch(
    session, monkeypatch, tmp_path
) -> None:
    dates = _seed_market(session, num_sessions=62)
    reg = _make_registration(
        dates, analysis_version="handler-fp-v1", start_idx=59, end_idx=61, chunk_size=4, top_n=4
    )
    reg_path = tmp_path / "reg.json"
    reg_path.write_text(
        json.dumps({**reg.canonical(), "horizons": dict(reg.horizons)}), encoding="utf-8"
    )

    monkeypatch.setenv("AIDSS_STOCK_PICK_REPLAY_ENABLED", "true")
    monkeypatch.setenv("AIDSS_STOCK_PICK_REGISTRATION_PATH", str(reg_path))
    monkeypatch.setenv("AIDSS_STOCK_PICK_REPLAY_CHUNKS_PER_JOB", "1")
    get_settings.cache_clear()

    handler = get_handler("stock_picks.replay")
    with pytest.raises(PermanentJobError, match="request_key"):
        handler(session, {})

    # Run slice 1 cleanly.
    res = handler(session, {"request_key": "req:handler-fp"})
    assert res["chunks_done"] == 1
    session.commit()

    # Mutate registration on disk -> handler refuses non-retryably (PermanentJobError).
    changed = replace(reg, top_n=12)
    reg_path.write_text(
        json.dumps({**changed.canonical(), "horizons": dict(changed.horizons)}), encoding="utf-8"
    )
    with pytest.raises(PermanentJobError, match="fingerprint"):
        handler(session, {"request_key": "req:handler-fp"})

    get_settings.cache_clear()
