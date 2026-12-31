"""Tests for P2-A stock-pick shadow tracking storage, migration, and audit invariants."""

from __future__ import annotations

import ast
import importlib.util
import os
import uuid
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
import sqlalchemy as sa
from alembic.config import Config
from alembic.migration import MigrationContext
from alembic.operations import Operations
from alembic.script import ScriptDirectory
from sqlalchemy import create_engine, inspect, select, text, update
from sqlalchemy.exc import DBAPIError, IntegrityError
from sqlalchemy.pool import StaticPool

from aidss.db.base import Base
from aidss.db.models import (
    DailyTradingSummary,
    StockPickAuditEvent,
    StockPickBenchmark,
    StockPickObservation,
    StockPickOutcome,
    StockPickRun,
    StockPickRunMode,
    StockPickRunStatus,
    StockPickSourceBar,
)
from aidss.picks import store

ROOT = Path(__file__).resolve().parents[1]
D = Decimal


def _admit_default_run(
    session,
    *,
    request_key: str = "replay:v1:2026-12-16",
    analysis_version: str = "v1-frozen-2026-12-16",
    source_snapshot_id: uuid.UUID | None = None,
    source_snapshot_fingerprint: str = "snap-fp-aaa111",
    registration_fingerprint: str = "reg-fp-bbb222",
    code_version: str = "code-sha-111",
    criteria_version: str = "criteria-v1",
    outcome_version: str = "outcome-v1",
    guard_version: str = "guard-v1",
    band_rules_version: str = "idx-default-35-25-20",
    mode: StockPickRunMode = StockPickRunMode.REPLAY,
    actor: str = "owner",
    now: datetime | None = None,
):
    return store.admit_run(
        session,
        mode=mode,
        request_key=request_key,
        analysis_version=analysis_version,
        source_snapshot_id=source_snapshot_id or uuid.uuid4(),
        source_snapshot_fingerprint=source_snapshot_fingerprint,
        registration_config={
            "buy_fee_pct": "0.15",
            "sell_fee_pct": "0.25",
            "horizons": [1, 5, 10, 21],
            "top_n": 20,
            "min_completed_n": 100,
            "min_sessions": 20,
        },
        registration_fingerprint=registration_fingerprint,
        code_version=code_version,
        criteria_version=criteria_version,
        outcome_version=outcome_version,
        guard_version=guard_version,
        band_rules_version=band_rules_version,
        range_start=date(2025, 12, 1),
        range_end=date(2026, 12, 14),
        source_cutoff_date=date(2026, 12, 14),
        actor=actor,
        now=now,
    )


def _sample_bar_row(ticker: str = "BBCA", session_date: date = date(2026, 1, 5)) -> dict:
    return {
        "ticker": ticker,
        "session_date": session_date,
        "open_price": D("9500.00000000"),
        "high": D("9650.00000000"),
        "low": D("9450.00000000"),
        "close": D("9600.00000000"),
        "previous_close": D("9500.00000000"),
        "volume": D("12500000.00"),
        "value": D("119500000000.00"),
        "source_fetched_at": datetime(2026, 1, 5, 10, 0, tzinfo=UTC),
        "is_missing_row": False,
        "validation_flags": [],
        "input_fingerprint": f"bar-fp-{ticker}-{session_date.isoformat()}",
    }


def _sample_observation_row(
    ticker: str = "BBCA",
    session_date: date = date(2026, 1, 5),
    screener_horizon: str = "7d",
    rank: int | None = 1,
) -> dict:
    return {
        "session_date": session_date,
        "ticker": ticker,
        "screener_horizon": screener_horizon,
        "eligibility_reason": "eligible",
        "met_keys": ["above_ma50", "volume_surge"],
        "unmet_keys": ["rsi_mid"],
        "unevaluable_keys": [],
        "frozen_weights": {"above_ma50": "1.0", "volume_surge": "1.0", "rsi_mid": "1.0"},
        "score": D("2"),
        "reachable_ceiling": D("3"),
        "ratio": D("2") / D("3"),
        "score_band": "[0.50,0.75)",
        "deterministic_rank": rank,
        "in_top_n": rank is not None and rank <= 20,
        "pick_close": D("9600"),
        "guard_flags": [],
    }


# --- Spec P2 storage/audit tests -------------------------------------------


def test_every_run_has_audit_row(session) -> None:
    """Admitting a run creates its audit row atomically; direct admission without one fails."""
    run, created = _admit_default_run(session)
    assert created is True
    assert run.origin == store.STOCK_PICK_ORIGIN
    assert run.status is StockPickRunStatus.PENDING

    events = store.list_audit_events(session, run.id)
    assert len(events) == 1
    assert events[0].event_type == "run_admitted"
    assert events[0].request_key == run.request_key
    assert events[0].registration_fingerprint == run.registration_fingerprint
    assert events[0].source_snapshot_fingerprint == run.source_snapshot_fingerprint

    # Idempotent re-admission with identical fingerprints returns the same run and adds no event.
    same_run, created_again = _admit_default_run(session, source_snapshot_id=run.source_snapshot_id)
    assert created_again is False
    assert same_run.id == run.id
    assert len(store.list_audit_events(session, run.id)) == 1

    # Direct ORM insert of a StockPickRun without a StockPickAuditEvent is rejected.
    orphan = StockPickRun(
        id=uuid.uuid4(),
        origin=store.STOCK_PICK_ORIGIN,
        mode=StockPickRunMode.REPLAY,
        request_key="orphan-run-no-audit",
        analysis_version="v1",
        source_snapshot_id=uuid.uuid4(),
        source_snapshot_fingerprint="fp-a",
        registration_config={},
        registration_fingerprint="fp-b",
        code_version="c1",
        criteria_version="cr1",
        outcome_version="o1",
        guard_version="g1",
        band_rules_version="b1",
    )
    session.add(orphan)
    with pytest.raises(store.AuditRequiredError):
        session.flush()
    session.rollback()


def test_chunk_retry_is_idempotent(session) -> None:
    """Replaying the same chunk key adds no duplicate rows, counts, or audit events."""
    now = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session)
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-1",
        lease_seconds=300,
        actor="worker-1",
        event_key="lease:1",
        now=now,
    )

    chunk_kwargs = {
        "worker_id": "worker-1",
        "chunk_key": "2026-01-05:chunk-000",
        "actor": "worker-1",
        "checkpoint": {"session_date": "2026-01-05", "ticker_from": "AALI", "ticker_to": "BBCA"},
        "source_bars": [_sample_bar_row("BBCA"), _sample_bar_row("BBRI")],
        "observations": [
            _sample_observation_row("BBCA", rank=1),
            _sample_observation_row("BBRI", rank=2),
        ],
        "considered_delta": 2,
        "completed_delta": 2,
        "unresolved_delta": 0,
        "excluded_delta": 0,
        "now": now,
    }
    first = store.commit_chunk(session, run.id, **chunk_kwargs)
    assert first.committed is True
    assert first.source_bars_inserted == 2
    assert first.observations_inserted == 2

    second = store.commit_chunk(session, run.id, **chunk_kwargs)
    assert second.committed is False
    assert second.source_bars_inserted == 0
    assert second.observations_inserted == 0
    assert second.audit_event_id == first.audit_event_id

    refreshed = store.get_run(session, run.id)
    assert refreshed.considered_count == 2
    assert refreshed.completed_count == 2
    assert len(store.list_source_bars(session, source_snapshot_id=run.source_snapshot_id)) == 2
    assert len(store.list_observations(session, analysis_version=run.analysis_version)) == 2
    chunk_events = [
        e for e in store.list_audit_events(session, run.id) if e.event_type == "chunk_committed"
    ]
    assert len(chunk_events) == 1


def test_checkpoint_and_evidence_commit_together(session) -> None:
    """If any chunk write fails, rows, checkpoint, counts, and audit roll back atomically."""
    now = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session)
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-1",
        lease_seconds=300,
        actor="worker-1",
        event_key="lease:atomic",
        now=now,
    )
    session.commit()

    # Pass a malformed observation (non-Decimal float score) AFTER a valid source bar.
    bad_obs = {**_sample_observation_row("BBCA"), "score": 2.5}
    with pytest.raises(TypeError):
        store.commit_chunk(
            session,
            run.id,
            worker_id="worker-1",
            chunk_key="2026-01-05:bad-chunk",
            actor="worker-1",
            checkpoint={"session_date": "2026-01-05", "ticker_to": "BBCA"},
            source_bars=[_sample_bar_row("BBCA")],
            observations=[bad_obs],
            considered_delta=1,
            now=now,
        )

    # Nothing from the failed chunk may persist: bar, checkpoint, counts, or chunk audit.
    assert store.list_source_bars(session, source_snapshot_id=run.source_snapshot_id) == []
    assert store.list_observations(session, analysis_version=run.analysis_version) == []
    refreshed = store.get_run(session, run.id)
    assert refreshed.checkpoint is None
    assert refreshed.considered_count == 0
    assert [
        e for e in store.list_audit_events(session, run.id) if e.event_type == "chunk_committed"
    ] == []


def test_crash_resumes_last_committed_chunk(session) -> None:
    """After a mid-chunk crash, resuming after lease expiry restores the last checkpoint."""
    t0 = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session)
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-dead",
        lease_seconds=60,
        actor="worker-dead",
        event_key="lease:dead",
        now=t0,
    )
    store.commit_chunk(
        session,
        run.id,
        worker_id="worker-dead",
        chunk_key="2026-01-05:chunk-000",
        actor="worker-dead",
        checkpoint={"session_date": "2026-01-05", "chunk_index": 0},
        source_bars=[_sample_bar_row("BBCA")],
        observations=[_sample_observation_row("BBCA", rank=1)],
        considered_delta=1,
        now=t0,
    )
    session.commit()

    # Simulate an aborted second chunk (worker dies before committing).
    with pytest.raises(ValueError):
        store.commit_chunk(
            session,
            run.id,
            worker_id="worker-dead",
            chunk_key="2026-01-05:chunk-001",
            actor="worker-dead",
            checkpoint={"session_date": "2026-01-05", "chunk_index": 1},
            source_bars=[_sample_bar_row("TLKM")],
            benchmarks=[
                {
                    "entry_session_date": date(2026, 1, 6),
                    "exit_session_date": date(2026, 1, 6),
                    "horizon_sessions": 1,
                    "buy_fee_pct": D("0.15"),
                    "sell_fee_pct": D("0.25"),
                    "components_fingerprint": "bm-fp",
                    "eligible_count": 1,
                    "excluded_count": 0,
                    "availability_reason": "ok",
                    "benchmark_label": "IHSG proxy",  # forbidden label triggers abort
                }
            ],
            considered_delta=1,
            now=t0 + timedelta(seconds=10),
        )

    # New worker resumes after lease expiry with identical fingerprints.
    t1 = t0 + timedelta(seconds=120)
    resumed = store.resume_run(
        session,
        run.id,
        worker_id="worker-2",
        lease_seconds=300,
        source_snapshot_fingerprint=run.source_snapshot_fingerprint,
        registration_fingerprint=run.registration_fingerprint,
        code_version=run.code_version,
        criteria_version=run.criteria_version,
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
        band_rules_version=run.band_rules_version,
        actor="worker-2",
        event_key="resume:worker-2",
        now=t1,
    )
    assert resumed.worker_lease_owner == "worker-2"
    assert resumed.checkpoint["chunk_key"] == "2026-01-05:chunk-000"
    assert resumed.checkpoint["chunk_index"] == 0
    assert resumed.considered_count == 1
    assert len(store.list_source_bars(session, source_snapshot_id=run.source_snapshot_id)) == 1

    # Complete chunk-001 cleanly on worker-2.
    res = store.commit_chunk(
        session,
        run.id,
        worker_id="worker-2",
        chunk_key="2026-01-05:chunk-001",
        actor="worker-2",
        checkpoint={"session_date": "2026-01-05", "chunk_index": 1},
        source_bars=[_sample_bar_row("TLKM")],
        observations=[_sample_observation_row("TLKM", rank=2)],
        considered_delta=1,
        now=t1,
    )
    assert res.committed is True
    assert len(store.list_observations(session, analysis_version=run.analysis_version)) == 2
    assert any(e.event_type == "run_resumed" for e in store.list_audit_events(session, run.id))


def test_duplicate_workers_cannot_duplicate_observations(session) -> None:
    """Two workers cannot simultaneously own a run; retried handoff inserts do not duplicate."""
    t0 = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session)

    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-a",
        lease_seconds=300,
        actor="worker-a",
        event_key="lease:a",
        now=t0,
    )
    # Worker B cannot steal an active lease.
    assert (
        store.acquire_run_lease(
            session,
            run.id,
            worker_id="worker-b",
            lease_seconds=300,
            actor="worker-b",
            event_key="lease:b-blocked",
            now=t0 + timedelta(seconds=30),
        )
        is False
    )
    # Worker B cannot commit a chunk while worker A holds the lease.
    with pytest.raises(store.RunLeaseError):
        store.commit_chunk(
            session,
            run.id,
            worker_id="worker-b",
            chunk_key="2026-01-05:chunk-000",
            actor="worker-b",
            checkpoint={"chunk_index": 0},
            observations=[_sample_observation_row("BBCA", rank=1)],
            now=t0 + timedelta(seconds=30),
        )

    # Worker A writes BBCA observation.
    store.commit_chunk(
        session,
        run.id,
        worker_id="worker-a",
        chunk_key="2026-01-05:chunk-000",
        actor="worker-a",
        checkpoint={"chunk_index": 0},
        observations=[_sample_observation_row("BBCA", rank=1)],
        considered_delta=1,
        now=t0 + timedelta(seconds=40),
    )

    # Lease expires; Worker B takes over and retries BBCA under a new chunk key.
    t1 = t0 + timedelta(seconds=400)
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-b",
        lease_seconds=300,
        actor="worker-b",
        event_key="lease:b-takeover",
        now=t1,
    )
    res = store.commit_chunk(
        session,
        run.id,
        worker_id="worker-b",
        chunk_key="2026-01-05:chunk-overlap",
        actor="worker-b",
        checkpoint={"chunk_index": 1},
        observations=[
            _sample_observation_row("BBCA", rank=1),
            _sample_observation_row("BBRI", rank=2),
        ],
        considered_delta=1,
        now=t1,
    )
    assert res.committed is True
    assert res.observations_inserted == 1  # BBCA was deduplicated by natural unique identity

    obs = store.list_observations(session, analysis_version=run.analysis_version)
    assert sorted(o.ticker for o in obs) == ["BBCA", "BBRI"]


def test_changed_snapshot_requires_new_version(session) -> None:
    """Changed snapshot, config, or code/rule fingerprints on resume raise for a new version."""
    t0 = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session)
    base_resume = {
        "worker_id": "worker-1",
        "lease_seconds": 300,
        "source_snapshot_fingerprint": run.source_snapshot_fingerprint,
        "registration_fingerprint": run.registration_fingerprint,
        "code_version": run.code_version,
        "criteria_version": run.criteria_version,
        "outcome_version": run.outcome_version,
        "guard_version": run.guard_version,
        "band_rules_version": run.band_rules_version,
        "actor": "worker-1",
        "now": t0,
    }

    for field, mutated in (
        ("source_snapshot_fingerprint", "snap-fp-CHANGED"),
        ("registration_fingerprint", "reg-fp-CHANGED"),
        ("code_version", "code-sha-CHANGED"),
        ("criteria_version", "criteria-v2"),
        ("outcome_version", "outcome-v2"),
        ("guard_version", "guard-v2"),
        ("band_rules_version", "idx-bands-v2"),
    ):
        with pytest.raises(store.FingerprintMismatchError, match=field):
            store.resume_run(
                session,
                run.id,
                event_key=f"resume:bad:{field}",
                **{**base_resume, field: mutated},
            )

    # Re-admitting the same request_key with a different snapshot fingerprint also raises.
    with pytest.raises(store.FingerprintMismatchError):
        _admit_default_run(
            session,
            request_key=run.request_key,
            source_snapshot_id=run.source_snapshot_id,
            source_snapshot_fingerprint="snap-fp-DIFFERENT",
        )

    # The original run stays untouched and unleased.
    refreshed = store.get_run(session, run.id)
    assert refreshed.status is StockPickRunStatus.PENDING
    assert refreshed.worker_lease_owner is None


def test_pending_revision_does_not_double_sample(session) -> None:
    """Maturing a pending outcome appends rev 2; cutoff reads return one row per (obs, H)."""
    run, _ = _admit_default_run(session)
    obs, _ = store.insert_observation(
        session,
        run_id=run.id,
        analysis_version=run.analysis_version,
        source_snapshot_id=run.source_snapshot_id,
        criteria_version=run.criteria_version,
        **_sample_observation_row("BBCA", session_date=date(2026, 1, 5), screener_horizon="7d"),
    )
    bm, _ = store.insert_benchmark(
        session,
        run_id=run.id,
        analysis_version=run.analysis_version,
        source_snapshot_id=run.source_snapshot_id,
        entry_session_date=date(2026, 1, 6),
        exit_session_date=date(2026, 1, 12),
        horizon_sessions=5,
        buy_fee_pct=D("0.15"),
        sell_fee_pct=D("0.25"),
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
        components_fingerprint="bm-fp-1",
        eligible_count=800,
        excluded_count=12,
        availability_reason="ok",
        component_tickers=["BBCA", "BBRI"],
        component_returns={"BBCA": "3.123456789012", "BBRI": "1.123456789012"},
        coverage=D("800") / D("812"),
        proxy_return_pct=D("2.123456789012"),
    )

    rev1, created1 = store.insert_outcome(
        session,
        run_id=run.id,
        observation_id=obs.id,
        horizon_sessions=5,
        evaluation_revision=1,
        evaluated_as_of=date(2026, 1, 7),
        source_revision_fingerprint="src-rev-1",
        entry_session_date=date(2026, 1, 6),
        exit_session_date=None,
        entered=True,
        reason="awaiting_exit",
        entry_price=D("9600"),
        exit_price=None,
        net_return_pct=None,
        benchmark_return_pct=None,
        excess_return_pct=None,
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
    )
    assert created1 is True
    assert rev1.exit_price is None
    assert rev1.net_return_pct is None

    rev2, created2 = store.insert_outcome(
        session,
        run_id=run.id,
        observation_id=obs.id,
        horizon_sessions=5,
        evaluation_revision=2,
        evaluated_as_of=date(2026, 1, 12),
        source_revision_fingerprint="src-rev-2",
        entry_session_date=date(2026, 1, 6),
        exit_session_date=date(2026, 1, 12),
        entered=True,
        reason="ok",
        entry_price=D("9600"),
        exit_price=D("9900"),
        net_return_pct=D("2.714065152272"),
        benchmark_return_pct=D("2.123456789012"),
        excess_return_pct=D("0.590608363260"),
        benchmark_id=bm.id,
        supersedes_outcome_id=rev1.id,
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
    )
    assert created2 is True

    # Retrying revision 2 is idempotent and does not duplicate.
    rev2_retry, created2_retry = store.insert_outcome(
        session,
        run_id=run.id,
        observation_id=obs.id,
        horizon_sessions=5,
        evaluation_revision=2,
        evaluated_as_of=date(2026, 1, 12),
        source_revision_fingerprint="src-rev-2",
        entry_session_date=date(2026, 1, 6),
        exit_session_date=date(2026, 1, 12),
        entered=True,
        reason="ok",
        entry_price=D("9600"),
        exit_price=D("9900"),
        net_return_pct=D("2.714065152272"),
        benchmark_return_pct=D("2.123456789012"),
        excess_return_pct=D("0.590608363260"),
        benchmark_id=bm.id,
        supersedes_outcome_id=rev1.id,
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
    )
    assert created2_retry is False
    assert rev2_retry.id == rev2.id

    # Both immutable revisions stay stored in history.
    all_revs = store.list_outcome_revisions(session, observation_id=obs.id, horizon_sessions=5)
    assert [r.evaluation_revision for r in all_revs] == [1, 2]

    # Cutoff before revision 1 returns nothing.
    assert store.list_latest_outcomes(session, evaluated_as_of=date(2026, 1, 6)) == []

    # Cutoff at revision 1 returns only revision 1 (sample count = 1).
    at_rev1 = store.list_latest_outcomes(session, evaluated_as_of=date(2026, 1, 7))
    assert len(at_rev1) == 1
    assert at_rev1[0].id == rev1.id
    assert at_rev1[0].reason == "awaiting_exit"

    # Cutoff at revision 2 returns only revision 2 (sample count = 1, never 2).
    at_rev2 = store.list_latest_outcomes(session, evaluated_as_of=date(2026, 1, 12))
    assert len(at_rev2) == 1
    assert at_rev2[0].id == rev2.id
    assert at_rev2[0].reason == "ok"
    assert at_rev2[0].supersedes_outcome_id == rev1.id


def test_additive_migration_preserves_source_rows() -> None:
    """Migration adds the 6 stock_pick_* tables, preserves source rows, and has a single head."""
    cfg = Config(str(ROOT / "alembic.ini"))
    script = ScriptDirectory.from_config(cfg)
    heads = script.get_heads()
    assert len(heads) == 1, f"Expected single Alembic head, got {heads}"

    # Named by revision: later additive migrations move the head past this one.
    head_rev = script.get_revision("b7e4c2a91f03")
    assert head_rev is not None
    assert head_rev.down_revision == "a1b2c3d4e5f6"

    spec = importlib.util.spec_from_file_location("stock_pick_migration", head_rev.path)
    assert spec is not None and spec.loader is not None
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)

    engine = create_engine("sqlite+pysqlite://", poolclass=StaticPool)
    with engine.begin() as conn:
        DailyTradingSummary.__table__.create(conn)
        conn.execute(
            DailyTradingSummary.__table__.insert().values(
                id=uuid.uuid4(),
                ticker="BBCA",
                session_date=date(2026, 1, 5),
                open_price=D("9500"),
                high=D("9650"),
                low=D("9450"),
                close=D("9600"),
                previous_close=D("9500"),
                volume=D("1000000"),
                value=D("9600000000"),
                fetched_at=datetime(2026, 1, 5, 10, 0, tzinfo=UTC),
            )
        )
        with Operations.context(MigrationContext.configure(conn)):
            migration.upgrade()

        tables_after_up = set(inspect(conn).get_table_names())
        expected_six = {
            "stock_pick_runs",
            "stock_pick_source_bars",
            "stock_pick_observations",
            "stock_pick_benchmarks",
            "stock_pick_outcomes",
            "stock_pick_audit_events",
        }
        assert expected_six <= tables_after_up
        assert "daily_trading_summaries" in tables_after_up
        row = conn.execute(select(DailyTradingSummary.__table__)).one()
        assert row.ticker == "BBCA"
        assert row.close == D("9600")

        # Compare migration columns against ORM metadata for all 6 tables.
        for table_name in expected_six:
            migrated_cols = {c["name"] for c in inspect(conn).get_columns(table_name)}
            model_cols = set(Base.metadata.tables[table_name].columns.keys())
            assert migrated_cols == model_cols, f"Column drift on {table_name}"

        # Downgrade drops ONLY the 6 new tables and preserves daily_trading_summaries.
        with Operations.context(MigrationContext.configure(conn)):
            migration.downgrade()

        tables_after_down = set(inspect(conn).get_table_names())
        assert not (expected_six & tables_after_down)
        assert "daily_trading_summaries" in tables_after_down
        row_after = conn.execute(select(DailyTradingSummary.__table__)).one()
        assert row_after.ticker == "BBCA"


@pytest.mark.postgres
def test_trader_role_cannot_access_stock_pick_evidence() -> None:
    """Privilege isolation (ADR-021): trader_rw has no access to stock_pick_* on PostgreSQL."""
    rw_url = os.environ.get("AIDSS_TRADER_TEST_RW_URL")
    if not rw_url:
        pytest.skip(
            "PostgreSQL privilege check requires AIDSS_TRADER_TEST_RW_URL "
            "(role trader_rw against a bootstrapped PostgreSQL database)."
        )
    rw_engine = create_engine(rw_url)
    for table_name in (
        "stock_pick_runs",
        "stock_pick_source_bars",
        "stock_pick_observations",
        "stock_pick_benchmarks",
        "stock_pick_outcomes",
        "stock_pick_audit_events",
    ):
        with pytest.raises(DBAPIError):
            with rw_engine.begin() as conn:
                conn.execute(text(f"SELECT 1 FROM public.{table_name} LIMIT 1"))


# --- Additional storage invariants required by P2-A ------------------------


def test_repository_exposes_no_update_or_delete_for_immutable_tables() -> None:
    """Repository offers insert-only helpers for evidence/audit tables; no update/delete."""
    public_names = [n for n in dir(store) if not n.startswith("_")]
    forbidden_prefixes = (
        "update_",
        "delete_",
        "remove_",
        "upsert_",
        "overwrite_",
        "mutate_",
        "purge_",
        "truncate_",
    )
    offending = [name for name in public_names if name.startswith(forbidden_prefixes)]
    assert offending == [], f"Unexpected mutating repository helpers exposed: {offending}"


def test_immutable_rows_cannot_be_updated_or_deleted_via_session(session) -> None:
    """Trigger-free guard blocks ORM/SQL updates and deletes on immutable rows and run identity."""
    run, _ = _admit_default_run(session)
    bar, _ = store.insert_source_bar(
        session,
        run_id=run.id,
        source_snapshot_id=run.source_snapshot_id,
        **_sample_bar_row("BBCA"),
    )
    obs, _ = store.insert_observation(
        session,
        run_id=run.id,
        analysis_version=run.analysis_version,
        source_snapshot_id=run.source_snapshot_id,
        criteria_version=run.criteria_version,
        **_sample_observation_row("BBCA"),
    )
    bm, _ = store.insert_benchmark(
        session,
        run_id=run.id,
        analysis_version=run.analysis_version,
        source_snapshot_id=run.source_snapshot_id,
        entry_session_date=date(2026, 1, 6),
        exit_session_date=date(2026, 1, 6),
        horizon_sessions=1,
        buy_fee_pct=D("0.15"),
        sell_fee_pct=D("0.25"),
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
        components_fingerprint="bm-fp",
        eligible_count=10,
        excluded_count=0,
        availability_reason="ok",
    )
    out, _ = store.insert_outcome(
        session,
        run_id=run.id,
        observation_id=obs.id,
        horizon_sessions=1,
        evaluation_revision=1,
        evaluated_as_of=date(2026, 1, 6),
        source_revision_fingerprint="rev-1",
        entered=True,
        reason="ok",
        entry_price=D("9600"),
        exit_price=D("9700"),
        net_return_pct=D("0.64"),
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
    )
    audit = store.list_audit_events(session, run.id)[0]
    session.commit()

    # ORM attribute mutation on each immutable model raises ImmutableRecordError.
    for obj, attr, val in (
        (bar, "close", D("1")),
        (obs, "eligibility_reason", "tampered"),
        (bm, "availability_reason", "tampered"),
        (out, "reason", "tampered"),
        (audit, "actor", "tampered"),
    ):
        setattr(obj, attr, val)
        with pytest.raises(store.ImmutableRecordError):
            session.flush()
        session.rollback()

    # ORM delete on immutable row raises ImmutableRecordError.
    session.delete(obs)
    with pytest.raises(store.ImmutableRecordError):
        session.flush()
    session.rollback()

    # SQLAlchemy Core UPDATE on immutable table raises ImmutableRecordError.
    for model in (
        StockPickSourceBar,
        StockPickObservation,
        StockPickBenchmark,
        StockPickOutcome,
        StockPickAuditEvent,
    ):
        with pytest.raises(store.ImmutableRecordError):
            session.execute(update(model).values(origin=store.STOCK_PICK_ORIGIN))

    # Mutating a frozen identity field on StockPickRun raises ImmutableRecordError.
    loaded_run = store.get_run(session, run.id)
    loaded_run.source_snapshot_fingerprint = "tampered"
    with pytest.raises(store.ImmutableRecordError):
        session.flush()
    session.rollback()

    # Mutating run status without an audit event in the same transaction raises AuditRequiredError.
    loaded_run = store.get_run(session, run.id)
    loaded_run.status = StockPickRunStatus.PAUSED
    with pytest.raises(store.AuditRequiredError):
        session.flush()
    session.rollback()


def test_origin_fixed_to_public_records_simulation(session) -> None:
    """Every table enforces origin == 'public_records_simulation' in ORM and DB checks."""
    run, _ = _admit_default_run(session)
    session.commit()

    # Raw SQL insert with any other origin is rejected by the database CHECK constraint.
    with pytest.raises(IntegrityError):
        session.execute(
            StockPickSourceBar.__table__.insert().values(
                id=uuid.uuid4(),
                origin="live_broker_fill",
                run_id=run.id,
                source_snapshot_id=run.source_snapshot_id,
                ticker="BBCA",
                session_date=date(2026, 1, 5),
                is_missing_row=False,
                validation_flags=[],
                input_fingerprint="fp",
                created_at=datetime(2026, 1, 5, 10, 0, tzinfo=UTC),
            )
        )
    session.rollback()


def test_decimal_precision_and_nullable_fields_absent_never_zero(session) -> None:
    """Numeric(24,8) prices, Numeric(28,2) volume, Numeric(28,12) returns; absent stays None."""
    bar_cols = StockPickSourceBar.__table__.c
    out_cols = StockPickOutcome.__table__.c
    bm_cols = StockPickBenchmark.__table__.c
    assert (bar_cols.open_price.type.precision, bar_cols.open_price.type.scale) == (24, 8)
    assert (bar_cols.volume.type.precision, bar_cols.volume.type.scale) == (28, 2)
    assert (out_cols.entry_price.type.precision, out_cols.entry_price.type.scale) == (24, 8)
    assert (out_cols.net_return_pct.type.precision, out_cols.net_return_pct.type.scale) == (28, 12)
    assert (bm_cols.proxy_return_pct.type.precision, bm_cols.proxy_return_pct.type.scale) == (
        28,
        12,
    )

    run, _ = _admit_default_run(session)

    # Absent measurements stay None, never coerced to 0; raw zero volume stays Decimal(0).
    bar_missing, _ = store.insert_source_bar(
        session,
        run_id=run.id,
        source_snapshot_id=run.source_snapshot_id,
        ticker="SUSP",
        session_date=date(2026, 1, 5),
        open_price=None,
        high=None,
        low=None,
        close=D("500.12345678"),
        previous_close=None,
        volume=D("0.00"),
        value=None,
        input_fingerprint="fp-susp",
    )
    obs_unavail, _ = store.insert_observation(
        session,
        run_id=run.id,
        analysis_version=run.analysis_version,
        source_snapshot_id=run.source_snapshot_id,
        session_date=date(2026, 1, 5),
        ticker="SUSP",
        screener_horizon="7d",
        eligibility_reason="zero_reachable_ceiling",
        criteria_version=run.criteria_version,
        score=None,
        reachable_ceiling=D("0"),
        ratio=None,
        score_band=None,
        deterministic_rank=None,
        in_top_n=False,
        pick_close=None,
    )
    out_high_prec, _ = store.insert_outcome(
        session,
        run_id=run.id,
        observation_id=obs_unavail.id,
        horizon_sessions=1,
        evaluation_revision=1,
        evaluated_as_of=date(2026, 1, 6),
        source_revision_fingerprint="src-1",
        entered=True,
        reason="ok",
        entry_price=D("1000.12345678"),
        exit_price=D("1095.87654321"),
        net_return_pct=D("9.560659011483"),
        benchmark_return_pct=None,
        excess_return_pct=None,
        outcome_version=run.outcome_version,
        guard_version=run.guard_version,
    )
    session.commit()
    session.expire_all()

    stored_bar = session.get(StockPickSourceBar, bar_missing.id)
    assert stored_bar.open_price is None
    assert stored_bar.previous_close is None
    assert stored_bar.value is None
    assert stored_bar.volume == D("0")
    assert stored_bar.close == D("500.12345678")

    stored_obs = session.get(StockPickObservation, obs_unavail.id)
    assert stored_obs.score is None
    assert stored_obs.ratio is None
    assert stored_obs.score_band is None
    assert stored_obs.deterministic_rank is None
    assert stored_obs.pick_close is None

    stored_out = session.get(StockPickOutcome, out_high_prec.id)
    assert stored_out.entry_price == D("1000.12345678")
    assert stored_out.exit_price == D("1095.87654321")
    assert stored_out.net_return_pct == D("9.560659011483")
    assert stored_out.benchmark_return_pct is None
    assert stored_out.excess_return_pct is None


def test_stock_pick_modules_do_not_import_trading_packages() -> None:
    """Isolation (ADR-021): stock-pick modules never import aidss_trader or aidss_signals."""
    targets = [
        ROOT / "src" / "aidss" / "db" / "models" / "stock_picks.py",
        ROOT / "src" / "aidss" / "picks" / "store.py",
    ]
    for path in targets:
        tree = ast.parse(path.read_text(encoding="utf-8"), filename=str(path))
        for node in ast.walk(tree):
            if isinstance(node, ast.Import):
                for alias in node.names:
                    assert not alias.name.startswith(("aidss_trader", "aidss_signals")), (
                        f"{path.name} imports forbidden package {alias.name}"
                    )
            elif isinstance(node, ast.ImportFrom) and node.module:
                assert not node.module.startswith(("aidss_trader", "aidss_signals")), (
                    f"{path.name} imports from forbidden package {node.module}"
                )


def test_run_lease_release_and_status_transitions_are_audited(session) -> None:
    """Lease release and status transitions require lease ownership and emit audit rows."""
    t0 = datetime(2026, 12, 16, 10, 0, tzinfo=UTC)
    run, _ = _admit_default_run(session, now=t0 - timedelta(seconds=10))
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-1",
        lease_seconds=300,
        actor="worker-1",
        event_key="lease:acquire:1",
        now=t0,
    )

    # Another worker cannot release worker-1's lease.
    assert (
        store.release_run_lease(
            session,
            run.id,
            worker_id="worker-2",
            actor="worker-2",
            event_key="lease:release:bad",
            next_status=StockPickRunStatus.PAUSED,
            now=t0 + timedelta(seconds=10),
        )
        is False
    )

    # Owner worker-1 pauses and releases lease cleanly.
    assert (
        store.release_run_lease(
            session,
            run.id,
            worker_id="worker-1",
            actor="worker-1",
            event_key="lease:release:pause",
            next_status=StockPickRunStatus.PAUSED,
            now=t0 + timedelta(seconds=20),
        )
        is True
    )
    paused = store.get_run(session, run.id)
    assert paused.status is StockPickRunStatus.PAUSED
    assert paused.worker_lease_owner is None
    assert paused.worker_lease_expires_at is None

    # Re-acquire and complete the run.
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-2",
        lease_seconds=300,
        actor="worker-2",
        event_key="lease:acquire:2",
        now=t0 + timedelta(seconds=30),
    )
    completed = store.transition_run_status(
        session,
        run.id,
        worker_id="worker-2",
        status=StockPickRunStatus.COMPLETED,
        actor="worker-2",
        event_key="run:completed",
        now=t0 + timedelta(seconds=40),
    )
    assert completed.status is StockPickRunStatus.COMPLETED
    assert completed.finished_at == t0 + timedelta(seconds=40)
    assert completed.worker_lease_owner is None

    # Completed runs cannot be leased or resumed again.
    with pytest.raises(store.RunStateError):
        store.acquire_run_lease(
            session,
            run.id,
            worker_id="worker-3",
            lease_seconds=300,
            actor="worker-3",
            event_key="lease:after-complete",
            now=t0 + timedelta(seconds=50),
        )

    event_types = [e.event_type for e in store.list_audit_events(session, run.id)]
    assert event_types == [
        "run_admitted",
        "lease_acquired",
        "run_paused",
        "lease_acquired",
        "run_completed",
    ]


def test_unique_identities_match_spec_across_all_six_tables(session) -> None:
    """Every one of the six tables enforces the exact unique identity specified in D1."""

    def _unique_col_sets(model) -> set[tuple[str, ...]]:
        return {
            tuple(c.name for c in cons.columns)
            for cons in model.__table__.constraints
            if isinstance(cons, sa.UniqueConstraint)
        }

    assert ("request_key",) in _unique_col_sets(StockPickRun)
    assert ("source_snapshot_id", "ticker", "session_date") in _unique_col_sets(StockPickSourceBar)
    assert (
        "analysis_version",
        "source_snapshot_id",
        "session_date",
        "ticker",
        "screener_horizon",
    ) in _unique_col_sets(StockPickObservation)
    assert (
        "analysis_version",
        "source_snapshot_id",
        "entry_session_date",
        "exit_session_date",
        "horizon_sessions",
    ) in _unique_col_sets(StockPickBenchmark)
    assert (
        "observation_id",
        "horizon_sessions",
        "evaluation_revision",
    ) in _unique_col_sets(StockPickOutcome)
    assert ("run_id", "event_key") in _unique_col_sets(StockPickAuditEvent)
