"""Fail-closed halt when an active credential cannot be read (KEYHALT-O).

In-memory SQLite and throwaway Fernet keys written to tmp_path only.
No network, no exchange calls, and no real credentials.
"""

from __future__ import annotations

import logging
from datetime import UTC, datetime
from pathlib import Path

import pytest
from cryptography.fernet import Fernet
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

import aidss_trader.db.models  # noqa: F401
from aidss_trader.audit import verify_chain
from aidss_trader.config.settings import TraderSettings
from aidss_trader.credentials import (
    CredentialStore,
    MasterKeyUnavailable,
    load_master_key,
)
from aidss_trader.db.base import Base
from aidss_trader.db.models import AuditLog, Credential, KillSwitchEvent, TradingStateRow
from aidss_trader.killswitch import KillSwitch
from aidss_trader.runtime.assembly import build_client, build_runtime
from aidss_trader.service import run

SENTINEL_KEY = "SYNTHETIC-TEST-KEY-9876543210-DO-NOT-LEAK"
SENTINEL_SECRET = "SYNTHETIC-TEST-SECRET-0123456789-DO-NOT-LEAK"


def _make_factory() -> sessionmaker[Session]:
    engine = create_engine(
        "sqlite+pysqlite://",
        poolclass=StaticPool,
        connect_args={"check_same_thread": False},
    ).execution_options(schema_translate_map={"trading": None})
    Base.metadata.create_all(engine)
    return sessionmaker(engine, expire_on_commit=False)


def _set_running(factory: sessionmaker[Session]) -> None:
    with factory() as s:
        ks = KillSwitch(s, None)
        ks.ensure_initialized()
        ks.resume("test setup", "owner")


def _store_credential(factory: sessionmaker[Session], key_file: Path, kind: str = "indodax") -> str:
    fernet = load_master_key(key_file)
    with factory() as s:
        CredentialStore(s, fernet).put(kind, key=SENTINEL_KEY, secret=SENTINEL_SECRET)
        s.commit()
        row = s.scalar(
            select(Credential).where(Credential.kind == kind, Credential.active.is_(True))
        )
        assert row is not None
        return row.ciphertext


def _settings(tmp_path: Path, master_key_file: Path | None) -> TraderSettings:
    return TraderSettings(
        database_url="sqlite://",
        master_key_file=master_key_file,
        heartbeat_file=tmp_path / "hb",
    )


def _state_row(factory: sessionmaker[Session]) -> TradingStateRow | None:
    with factory() as s:
        return s.get(TradingStateRow, "trader")


def _halt_events(factory: sessionmaker[Session]) -> list[KillSwitchEvent]:
    with factory() as s:
        return list(s.scalars(select(KillSwitchEvent)))


def _audit_rows(factory: sessionmaker[Session]) -> list[AuditLog]:
    with factory() as s:
        return list(s.scalars(select(AuditLog).order_by(AuditLog.seq)))


def _simulate_startup(settings: TraderSettings, factory: sessionmaker[Session]):
    """Mirror __main__.py startup: load master key (tolerating failure) and build runtime."""
    try:
        fernet = load_master_key(settings.master_key_file)
    except MasterKeyUnavailable:
        fernet = None
    return build_runtime(settings, factory, fernet)


def test_halt_at_startup_when_credential_stored_and_key_unreadable(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)

    # Simulate container uid lacking read permission on a mode-600 key file.
    original_read_bytes = Path.read_bytes

    def deny_key(self: Path) -> bytes:
        if self == key_file:
            raise PermissionError(13, "Permission denied", str(self))
        return original_read_bytes(self)

    monkeypatch.setattr(Path, "read_bytes", deny_key)

    settings = _settings(tmp_path, key_file)
    _simulate_startup(settings, factory)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    events = _halt_events(factory)
    assert len(events) == 1 and events[0].tier == "HALT"
    audits = _audit_rows(factory)
    assert len(audits) == 1
    with factory() as s:
        assert verify_chain(s) == 1


def test_halt_at_startup_when_credential_stored_and_ciphertext_cannot_decrypt(
    tmp_path: Path,
) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)

    # Replace master key with a different valid Fernet key.
    key_file.write_bytes(Fernet.generate_key())

    settings = _settings(tmp_path, key_file)
    _simulate_startup(settings, factory)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: CredentialUnreadable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_halt_mid_run_when_key_file_disappears(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)

    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)

    # First tick: key is readable, Trader stays RUNNING.
    tick = {"n": 0}

    def stop() -> bool:
        tick["n"] += 1
        if tick["n"] == 2:
            key_file.unlink()
        return tick["n"] > 2

    run(settings, factory, sleep=lambda _s: None, stop=stop, runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_halt_mid_run_via_runtime_cycle_when_key_disappears(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)

    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    runtime.cycle()
    assert _state_row(factory).state == "RUNNING"  # type: ignore[union-attr]

    key_file.unlink()
    runtime.cycle()

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_no_halt_when_no_credential_is_stored(tmp_path: Path) -> None:
    factory = _make_factory()
    _set_running(factory)
    missing = tmp_path / "missing.key"
    settings = _settings(tmp_path, missing)

    runtime = _simulate_startup(settings, factory)
    ticks = iter([False, False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "RUNNING"
    assert _halt_events(factory) == []
    assert _audit_rows(factory) == []


def test_no_halt_when_only_retired_credential_exists(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)
    with factory() as s:
        assert CredentialStore(s, load_master_key(key_file)).remove("indodax")
        s.commit()

    key_file.unlink()
    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    ticks = iter([False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "RUNNING"
    assert _halt_events(factory) == []
    assert _audit_rows(factory) == []


def test_idempotent_no_repeated_halt_or_audit_rows(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)
    key_file.unlink()

    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    # Run several service loop ticks AND direct runtime cycles while still unreadable.
    ticks = iter([False, False, False, False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)
    runtime.cycle()
    runtime.cycle()

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1
    with factory() as s:
        assert verify_chain(s) == 1


def test_does_not_resume_automatically_when_key_returns(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    raw_key = Fernet.generate_key()
    key_file.write_bytes(raw_key)
    _set_running(factory)
    _store_credential(factory, key_file)

    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)

    # Disappear -> halt.
    key_file.unlink()
    ticks_down = iter([False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks_down), runtime=runtime)
    assert _state_row(factory).state == "HALTED"  # type: ignore[union-attr]

    # Restore exact original key -> must stay HALTED across multiple cycles.
    key_file.write_bytes(raw_key)
    ticks_back = iter([False, False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks_back), runtime=runtime)
    runtime.cycle()

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1

    # Owner resume still works once the key is readable again.
    with factory() as s:
        KillSwitch(s, None).resume("fixed key file permissions", "owner")
    assert _state_row(factory).state == "RUNNING"  # type: ignore[union-attr]
    ticks_resumed = iter([False, True])
    run(
        settings,
        factory,
        sleep=lambda _s: None,
        stop=lambda: next(ticks_resumed),
        runtime=runtime,
    )
    assert _state_row(factory).state == "RUNNING"  # type: ignore[union-attr]


def test_reason_audit_and_logs_never_contain_secret_text(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.DEBUG)
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    raw_key = Fernet.generate_key()
    key_file.write_bytes(raw_key)
    _set_running(factory)
    ciphertext = _store_credential(factory, key_file)

    # Case 1: wrong key (CredentialUnreadable).
    wrong_key = Fernet.generate_key()
    key_file.write_bytes(wrong_key)
    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    ticks = iter([False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)

    # Case 2: corrupted key file content (MasterKeyUnavailable).
    corrupt_secret = "SUPER-SECRET-CORRUPT-KEY-CONTENT-ZZZ"
    key_file.write_text(corrupt_secret, encoding="utf-8")
    ticks2 = iter([False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks2), runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"

    audit_blob = "\n".join(
        f"{a.actor} {a.action} {a.before} {a.after}" for a in _audit_rows(factory)
    )
    event_blob = "\n".join(f"{e.tier} {e.trigger} {e.requested_by}" for e in _halt_events(factory))
    full_blob = "\n".join([row.reason, audit_blob, event_blob, caplog.text])

    for secret in (
        SENTINEL_KEY,
        SENTINEL_SECRET,
        raw_key.decode(),
        wrong_key.decode(),
        ciphertext,
        corrupt_secret,
    ):
        assert secret not in full_blob


def test_does_not_downgrade_higher_killswitch_tier_or_spam_audit(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _store_credential(factory, key_file)
    with factory() as s:
        KillSwitch(s, None, now=lambda: datetime(2026, 12, 17, tzinfo=UTC)).activate(
            "CANCEL", "owner", "owner"
        )
    events_before = len(_halt_events(factory))
    audits_before = len(_audit_rows(factory))

    key_file.unlink()
    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    ticks = iter([False, False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "CANCELLING"
    assert len(_halt_events(factory)) == events_before
    assert len(_audit_rows(factory)) == audits_before


def test_halt_at_startup_when_master_key_setting_is_none(tmp_path: Path) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)

    settings = _settings(tmp_path, None)
    _simulate_startup(settings, factory)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_updates_reason_when_already_halted_for_other_reason_and_is_idempotent(
    tmp_path: Path,
) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    with factory() as s:
        KillSwitch(s, None).ensure_initialized()
    _store_credential(factory, key_file)
    key_file.unlink()

    settings = _settings(tmp_path, key_file)
    runtime = _simulate_startup(settings, factory)
    ticks = iter([False, False, True])
    run(settings, factory, sleep=lambda _s: None, stop=lambda: next(ticks), runtime=runtime)

    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_startup_with_exchange_urls_and_unreadable_key_halts_and_leaves_no_client(
    tmp_path: Path,
) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _set_running(factory)
    _store_credential(factory, key_file)
    key_file.unlink()

    settings = TraderSettings(
        database_url="sqlite://",
        master_key_file=key_file,
        heartbeat_file=tmp_path / "hb",
        exchange_base_url="https://exchange.test",
        public_base_url="https://public.test",
    )
    runtime = _simulate_startup(settings, factory)

    assert runtime.client is None
    row = _state_row(factory)
    assert row is not None
    assert row.state == "HALTED"
    assert row.reason == "credential unreadable: MasterKeyUnavailable"
    assert len(_halt_events(factory)) == 1
    assert len(_audit_rows(factory)) == 1


def test_client_credentials_reloads_key_file_and_fails_closed_when_removed(
    tmp_path: Path,
) -> None:
    factory = _make_factory()
    key_file = tmp_path / "master.key"
    key_file.write_bytes(Fernet.generate_key())
    _store_credential(factory, key_file)

    settings = TraderSettings(
        database_url="sqlite://",
        master_key_file=key_file,
        heartbeat_file=tmp_path / "hb",
        exchange_base_url="https://exchange.test",
        public_base_url="https://public.test",
    )
    client = build_client(settings, factory, load_master_key(key_file))
    assert client is not None
    assert client._credentials() == (SENTINEL_KEY, SENTINEL_SECRET)  # type: ignore[attr-defined]

    key_file.unlink()
    with pytest.raises(MasterKeyUnavailable):
        client._credentials()  # type: ignore[attr-defined]
