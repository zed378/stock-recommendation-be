"""Tests for stock-pick replay owner CLI and read-only session completeness report."""

from __future__ import annotations

import importlib.util
import json
import sys
import uuid
from contextlib import contextmanager
from datetime import UTC, date, datetime, timedelta
from decimal import Decimal
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from aidss.db.models import (
    DailyTradingSummary,
    JobQueueEntry,
    StockPickRunMode,
    StockPickRunStatus,
)
from aidss.jobs.queue import EnqueueResult
from aidss.picks import store
from aidss.picks.registration import registration_from_mapping
from aidss.picks.replay import session_completeness

ROOT = Path(__file__).resolve().parents[1]
OWNER_REG_PATH = ROOT / "deploy" / "analysis" / "stock_pick_registration.json"
REPORT_SCRIPT_PATH = ROOT / "deploy" / "analysis" / "stock_pick_session_report.py"
SIMULATION_LINE = "Simulation from public records; not investment advice."


def _load_report_module():
    spec = importlib.util.spec_from_file_location("stock_pick_session_report", REPORT_SCRIPT_PATH)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules[spec.name] = module
    spec.loader.exec_module(module)
    return module


class _ReadOnlySessionProxy:
    """Wraps a real SQLAlchemy Session and fails loudly on any write or commit attempt."""

    def __init__(self, inner: Session) -> None:
        self._inner = inner
        self.write_calls: list[str] = []

    def execute(self, statement: Any, *args: Any, **kwargs: Any) -> Any:
        if getattr(statement, "is_insert", False) or getattr(statement, "is_update", False):
            self.write_calls.append("execute:dml")
            raise AssertionError("Read-only command attempted a DML execute")
        if getattr(statement, "is_delete", False):
            self.write_calls.append("execute:delete")
            raise AssertionError("Read-only command attempted a DELETE execute")
        return self._inner.execute(statement, *args, **kwargs)

    def scalar(self, statement: Any, *args: Any, **kwargs: Any) -> Any:
        return self._inner.scalar(statement, *args, **kwargs)

    def scalars(self, statement: Any, *args: Any, **kwargs: Any) -> Any:
        return self._inner.scalars(statement, *args, **kwargs)

    def get(self, *args: Any, **kwargs: Any) -> Any:
        return self._inner.get(*args, **kwargs)

    def close(self) -> None:
        return None

    def _forbid(self, name: str) -> Any:
        def _blocked(*_args: Any, **_kwargs: Any) -> Any:
            self.write_calls.append(name)
            raise AssertionError(f"Read-only command must not call session.{name}()")

        return _blocked

    def __getattr__(self, name: str) -> Any:
        if name in {
            "add",
            "add_all",
            "delete",
            "merge",
            "flush",
            "commit",
            "begin",
            "begin_nested",
            "bulk_save_objects",
            "bulk_insert_mappings",
            "bulk_update_mappings",
        }:
            return self._forbid(name)
        return getattr(self._inner, name)


@contextmanager
def _yield_session(sess: Any):
    yield sess


def _fail_session_factory():
    raise AssertionError("Database session should not have been opened")


def _write_invalid_registration(tmp_path: Path) -> Path:
    raw = json.loads(OWNER_REG_PATH.read_text(encoding="utf-8"))
    del raw["chunk_size"]
    path = tmp_path / "broken_registration.json"
    path.write_text(json.dumps(raw), encoding="utf-8")
    return path


def test_cli_exposes_only_show_start_status_no_delete_or_edit() -> None:
    from aidss.picks import replay_cli

    parser = replay_cli._build_parser()
    subparsers_actions = [a for a in parser._actions if hasattr(a, "choices") and a.choices]
    assert len(subparsers_actions) == 1
    assert set(subparsers_actions[0].choices.keys()) == {"show", "start", "status"}

    for forbidden in ("delete", "edit", "reset", "drop", "purge"):
        with pytest.raises(SystemExit) as exc:
            replay_cli.main([forbidden])
        assert exc.value.code != 0


def test_show_prints_all_fields_and_exact_fingerprint_of_owner_registration() -> None:
    from aidss.picks import replay_cli

    raw = json.loads(OWNER_REG_PATH.read_text(encoding="utf-8"))
    expected = registration_from_mapping(raw)
    expected_fp = expected.fingerprint()

    for argv in (
        ["show", "--registration", str(OWNER_REG_PATH)],
        ["show", str(OWNER_REG_PATH)],
    ):
        lines: list[str] = []
        errors: list[str] = []
        rc = replay_cli.main(
            argv,
            session_factory=_fail_session_factory,
            out=lines.append,
            err=errors.append,
        )
        assert rc == 0
        assert not errors
        assert lines[0] == SIMULATION_LINE
        output = "\n".join(lines)
        for field in expected.canonical():
            assert f"{field}:" in output
        assert f"fingerprint: {expected_fp}" in output
        assert "0.15" in output
        assert "0.25" in output
        assert "2025-12-15" in output
        assert "2026-12-14" in output


def test_show_refuses_invalid_registration(tmp_path: Path) -> None:
    from aidss.picks import replay_cli

    broken = _write_invalid_registration(tmp_path)
    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["show", "--registration", str(broken)],
        session_factory=_fail_session_factory,
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    assert any("chunk_size" in msg for msg in errors)


def test_start_refuses_when_disabled_or_setting_missing() -> None:
    from aidss.picks import replay_cli

    calls: list[tuple[Any, ...]] = []

    def fake_enqueue(*args: Any, **kwargs: Any) -> EnqueueResult:
        calls.append((args, kwargs))
        return EnqueueResult(job_id=uuid.uuid4(), created=True)

    for fake_settings in (
        SimpleNamespace(stock_pick_replay_enabled=False),
        SimpleNamespace(),  # attribute absent in worktree Settings
    ):
        lines: list[str] = []
        errors: list[str] = []
        rc = replay_cli.main(
            [
                "start",
                "--request-key",
                "replay-2026-12-17-a",
                "--registration",
                str(OWNER_REG_PATH),
            ],
            settings=fake_settings,
            session_factory=_fail_session_factory,
            enqueue_fn=fake_enqueue,
            out=lines.append,
            err=errors.append,
        )
        assert rc != 0
        assert SIMULATION_LINE in lines
        assert any("stock_pick_replay_enabled" in msg for msg in errors)
        assert calls == []


def test_start_refuses_invalid_registration_even_when_enabled(tmp_path: Path) -> None:
    from aidss.picks import replay_cli

    broken = _write_invalid_registration(tmp_path)
    calls: list[tuple[Any, ...]] = []

    def fake_enqueue(*args: Any, **kwargs: Any) -> EnqueueResult:
        calls.append((args, kwargs))
        return EnqueueResult(job_id=uuid.uuid4(), created=True)

    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["start", "--request-key", "replay-bad-reg", "--registration", str(broken)],
        settings=SimpleNamespace(stock_pick_replay_enabled=True),
        session_factory=_fail_session_factory,
        enqueue_fn=fake_enqueue,
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    assert any("chunk_size" in msg for msg in errors)
    assert calls == []


def test_start_requires_request_key_and_registration_flags() -> None:
    from aidss.picks import replay_cli

    with pytest.raises(SystemExit) as missing_key:
        replay_cli.main(["start", "--registration", str(OWNER_REG_PATH)])
    assert missing_key.value.code != 0

    with pytest.raises(SystemExit) as missing_reg:
        replay_cli.main(["start", "--request-key", "k1"])
    assert missing_reg.value.code != 0

    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["start", "--request-key", "   ", "--registration", str(OWNER_REG_PATH)],
        settings=SimpleNamespace(stock_pick_replay_enabled=True),
        session_factory=_fail_session_factory,
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    assert any("request_key" in msg for msg in errors)


def test_start_enqueues_with_exact_contract_and_is_idempotent_with_fake_enqueue() -> None:
    from aidss.picks import replay_cli

    seen: dict[str, uuid.UUID] = {}
    calls: list[dict[str, Any]] = []
    fake_session = object()

    def fake_enqueue(
        sess: Any,
        job_type: str,
        payload: dict[str, Any] | None = None,
        *,
        dedup_key: str | None = None,
    ) -> EnqueueResult:
        calls.append(
            {
                "session": sess,
                "job_type": job_type,
                "payload": payload,
                "dedup_key": dedup_key,
            }
        )
        assert dedup_key is not None
        if dedup_key in seen:
            return EnqueueResult(job_id=seen[dedup_key], created=False)
        job_id = uuid.uuid4()
        seen[dedup_key] = job_id
        return EnqueueResult(job_id=job_id, created=True)

    enabled = SimpleNamespace(stock_pick_replay_enabled=True)
    argv = [
        "start",
        "--request-key",
        "owner-replay-001",
        "--registration",
        str(OWNER_REG_PATH),
    ]

    first_out: list[str] = []
    rc1 = replay_cli.main(
        argv,
        settings=enabled,
        session_factory=lambda: _yield_session(fake_session),
        enqueue_fn=fake_enqueue,
        out=first_out.append,
    )
    second_out: list[str] = []
    rc2 = replay_cli.main(
        argv,
        settings=enabled,
        session_factory=lambda: _yield_session(fake_session),
        enqueue_fn=fake_enqueue,
        out=second_out.append,
    )

    assert rc1 == 0 and rc2 == 0
    assert first_out[0] == SIMULATION_LINE
    assert second_out[0] == SIMULATION_LINE
    assert len(calls) == 2
    for call in calls:
        assert call["session"] is fake_session
        assert call["job_type"] == "stock_picks.replay"
        assert call["payload"] == {"request_key": "owner-replay-001"}
        assert call["dedup_key"] == "stock-pick-replay:owner-replay-001:0"

    expected_job_id = str(seen["stock-pick-replay:owner-replay-001:0"])
    assert any(expected_job_id in line for line in first_out)
    assert any(expected_job_id in line for line in second_out)
    assert any("deduplicated" in line for line in second_out)


def test_start_is_idempotent_against_real_queue_and_admits_no_run(session: Session) -> None:
    from aidss.picks import replay_cli

    enabled = SimpleNamespace(stock_pick_replay_enabled=True)
    key = "real-queue-replay-001"
    argv = ["start", "--request-key", key, "--registration", str(OWNER_REG_PATH)]

    out1: list[str] = []
    out2: list[str] = []
    rc1 = replay_cli.main(
        argv,
        settings=enabled,
        session_factory=lambda: _yield_session(session),
        out=out1.append,
    )
    rc2 = replay_cli.main(
        argv,
        settings=enabled,
        session_factory=lambda: _yield_session(session),
        out=out2.append,
    )
    assert rc1 == 0 and rc2 == 0

    rows = list(session.scalars(select(JobQueueEntry)).all())
    assert len(rows) == 1
    assert rows[0].job_type == "stock_picks.replay"
    assert rows[0].payload == {"request_key": key}
    assert rows[0].dedup_key == f"stock-pick-replay:{key}:0"
    assert any(str(rows[0].id) in line for line in out1)
    assert any(str(rows[0].id) in line for line in out2)
    assert store.get_run_by_request_key(session, key) is None


def test_status_handles_unknown_request_key_read_only(session: Session) -> None:
    from aidss.picks import replay_cli

    ro = _ReadOnlySessionProxy(session)
    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["status", "--request-key", "no-such-key"],
        session_factory=lambda: _yield_session(ro),
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    combined = "\n".join(lines + errors).lower()
    assert "no-such-key" in combined
    assert "not found" in combined or "unknown" in combined
    assert ro.write_calls == []


def test_status_prints_run_checkpoint_counts_audit_and_redacts_secrets(session: Session) -> None:
    from aidss.picks import replay_cli

    now = datetime(2026, 12, 17, 10, 0, tzinfo=UTC)
    run, created = store.admit_run(
        session,
        mode=StockPickRunMode.REPLAY,
        request_key="status-run-001",
        analysis_version="stock-pick-replay-v1",
        source_snapshot_id=uuid.uuid4(),
        source_snapshot_fingerprint="snap-fp-123",
        registration_config={"analysis_version": "stock-pick-replay-v1"},
        registration_fingerprint="reg-fp-456",
        code_version="code-sha-1",
        criteria_version="criteria-v1",
        outcome_version="outcome-v1",
        guard_version="d2b-1",
        band_rules_version="idx-default",
        actor="worker-1",
        range_start=date(2025, 12, 15),
        range_end=date(2026, 12, 14),
        source_cutoff_date=date(2026, 12, 14),
        now=now,
    )
    assert created is True
    assert store.acquire_run_lease(
        session,
        run.id,
        worker_id="worker-1",
        lease_seconds=300,
        actor="worker-1",
        event_key="lease:1",
        now=now + timedelta(seconds=1),
    )
    store.commit_chunk(
        session,
        run.id,
        worker_id="worker-1",
        chunk_key="2025-12-15:0",
        actor="worker-1",
        checkpoint={"session_date": "2025-12-15", "chunk_index": 0},
        considered_delta=100,
        completed_delta=80,
        unresolved_delta=15,
        excluded_delta=5,
        now=now + timedelta(seconds=2),
    )
    store.transition_run_status(
        session,
        run.id,
        worker_id="worker-1",
        status=StockPickRunStatus.FAILED,
        actor="worker-1",
        event_key="fail:1",
        error_classification="db_error",
        last_error=(
            "connection failed for postgresql://aidss:supersecret@db:5432/aidss "
            "with Bearer tok-secret-999"
        ),
        now=now + timedelta(seconds=3),
    )
    session.flush()

    ro = _ReadOnlySessionProxy(session)
    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["status", "--request-key", "status-run-001"],
        session_factory=lambda: _yield_session(ro),
        out=lines.append,
        err=errors.append,
    )
    assert rc == 0
    assert not errors
    assert lines[0] == SIMULATION_LINE
    output = "\n".join(lines)
    assert "status: failed" in output
    assert "2025-12-15:0" in output
    assert "considered=100" in output
    assert "completed=80" in output
    assert "unresolved=15" in output
    assert "excluded=5" in output
    assert "run_admitted" in output
    assert "chunk_committed" in output
    assert "run_failed" in output
    assert "supersecret" not in output
    assert "tok-secret-999" not in output
    assert "[redacted]" in output
    assert ro.write_calls == []


def test_session_report_never_writes_and_computes_completeness_range_and_totals(
    session: Session, tmp_path: Path
) -> None:
    report_mod = _load_report_module()

    start_day = date(2026, 1, 1)
    # 25 sessions: 20 prior sessions (10 rows each), then 5 sessions testing complete/held_back
    # and in-range vs out-of-range marking.
    counts_by_offset = [10] * 20 + [10, 8, 9, 10, 5]
    dates = [start_day + timedelta(days=i) for i in range(len(counts_by_offset))]

    for session_date, count in zip(dates, counts_by_offset, strict=True):
        for idx in range(count):
            session.add(
                DailyTradingSummary(
                    ticker=f"T{idx:03d}",
                    session_date=session_date,
                    open_price=Decimal("1000"),
                    high=Decimal("1050"),
                    low=Decimal("990"),
                    close=Decimal("1020"),
                    previous_close=Decimal("1000"),
                    volume=Decimal("10000"),
                    value=Decimal("10200000"),
                )
            )
    session.flush()

    reg_data = json.loads(OWNER_REG_PATH.read_text(encoding="utf-8"))
    reg_data["replay_start"] = dates[20].isoformat()
    reg_data["replay_end"] = dates[22].isoformat()
    reg_path = tmp_path / "reg.json"
    reg_path.write_text(json.dumps(reg_data), encoding="utf-8")
    reg = registration_from_mapping(reg_data)

    # Cross-check against aidss.picks.replay.session_completeness directly.
    assert session_completeness(10, [10] * 20, reg.completeness_pct).reason == "ok"
    assert session_completeness(8, [10] * 20, reg.completeness_pct).reason == "incomplete_session"
    assert session_completeness(9, [10] * 19 + [8], reg.completeness_pct).reason == "ok"

    ro = _ReadOnlySessionProxy(session)
    lines: list[str] = []
    errors: list[str] = []
    rc = report_mod.main(
        ["--registration", str(reg_path)],
        session_factory=lambda: _yield_session(ro),
        out=lines.append,
        err=errors.append,
    )

    assert rc == 0
    assert not errors
    assert lines[0] == SIMULATION_LINE
    assert ro.write_calls == []

    output = "\n".join(lines)
    # Check per-session lines for range boundaries and verdicts.
    assert any(dates[0].isoformat() in line and "not_certifiable" in line for line in lines)
    assert any(
        dates[20].isoformat() in line and "10" in line and "complete" in line and "in_range" in line
        for line in lines
    )
    assert any(
        dates[21].isoformat() in line and "8" in line and "held_back" in line and "in_range" in line
        for line in lines
    )
    assert any(
        dates[22].isoformat() in line and "9" in line and "complete" in line and "in_range" in line
        for line in lines
    )
    assert any(
        dates[24].isoformat() in line and "held_back" in line and "in_range" not in line
        for line in lines
    )

    # Check overall totals (complete=3, held_back=2, not_certifiable=20)
    # and in-range totals (complete=2, held_back=1, not_certifiable=0).
    assert "complete: 3" in output
    assert "held_back: 2" in output
    assert "not_certifiable: 20" in output
    assert "in_range_complete: 2" in output
    assert "in_range_held_back: 1" in output
    assert "in_range_not_certifiable: 0" in output


def test_session_report_refuses_invalid_registration_without_opening_session(
    tmp_path: Path,
) -> None:
    report_mod = _load_report_module()
    broken = _write_invalid_registration(tmp_path)

    lines: list[str] = []
    errors: list[str] = []
    rc = report_mod.main(
        ["--registration", str(broken)],
        session_factory=_fail_session_factory,
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    assert any("chunk_size" in msg for msg in errors)


def test_show_prints_only_notice_fields_and_fingerprint() -> None:
    from aidss.picks import replay_cli

    raw = json.loads(OWNER_REG_PATH.read_text(encoding="utf-8"))
    expected = registration_from_mapping(raw)
    lines: list[str] = []
    rc = replay_cli.main(
        ["show", "--registration", str(OWNER_REG_PATH)],
        session_factory=_fail_session_factory,
        out=lines.append,
    )
    assert rc == 0
    assert len(lines) == 1 + len(expected.canonical()) + 1
    assert lines[0] == SIMULATION_LINE
    assert lines[-1] == f"fingerprint: {expected.fingerprint()}"


def test_start_redacts_database_url_and_secrets_on_error() -> None:
    from aidss.picks import replay_cli

    secret_dsn = "postgresql+psycopg://aidss_app:very-secret-pw@db.example.invalid:5432/aidss"

    def broken_enqueue(*_args: Any, **_kwargs: Any) -> EnqueueResult:
        raise RuntimeError(f"failed against {secret_dsn} using Bearer jwt-secret-abc")

    lines: list[str] = []
    errors: list[str] = []
    rc = replay_cli.main(
        ["start", "--request-key", "err-key-1", "--registration", str(OWNER_REG_PATH)],
        settings=SimpleNamespace(
            stock_pick_replay_enabled=True,
            database_url=secret_dsn,
        ),
        session_factory=lambda: _yield_session(object()),
        enqueue_fn=broken_enqueue,
        out=lines.append,
        err=errors.append,
    )
    assert rc != 0
    assert SIMULATION_LINE in lines
    combined = "\n".join(lines + errors)
    assert "very-secret-pw" not in combined
    assert "jwt-secret-abc" not in combined
    assert "db.example.invalid" not in combined
    assert "[redacted]" in combined


def test_session_report_default_session_factory_reads_empty_db_cleanly() -> None:
    report_mod = _load_report_module()
    lines: list[str] = []
    errors: list[str] = []
    rc = report_mod.main(
        ["--registration", str(OWNER_REG_PATH)],
        out=lines.append,
        err=errors.append,
    )
    assert rc == 0
    assert not errors
    assert lines[0] == SIMULATION_LINE
    output = "\n".join(lines)
    assert "total_sessions: 0" in output
    assert "complete: 0" in output
    assert "held_back: 0" in output
    assert "not_certifiable: 0" in output
