"""Tests for the idempotent 4H candle backfill module and deploy script (S3 Task 1)."""

from __future__ import annotations

import importlib.util
import inspect
import sys
from dataclasses import fields
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from pathlib import Path

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from aidss_trader.audit.log import verify_chain
from aidss_trader.connector.client import IndodaxClient
from aidss_trader.connector.throttle import Throttle
from aidss_trader.connector.types import Candle as ApiCandle
from aidss_trader.db.models import AuditLog, Candle
from aidss_trader.market_data.backfill import PairBackfill, backfill_pair
from aidss_trader.market_data.candles import ingest_candles
from aidss_trader.runtime.settings_store import Allowlist, set_allowlist
from tests.trader.mock_exchange import MockExchange

D = Decimal
ROOT = Path(__file__).resolve().parents[2]
SCRIPT = ROOT / "deploy" / "trader" / "backfill_candles.py"
MODULE = ROOT / "src" / "aidss_trader" / "market_data" / "backfill.py"


def load_script():
    spec = importlib.util.spec_from_file_location("backfill_candles", SCRIPT)
    assert spec is not None and spec.loader is not None
    module = importlib.util.module_from_spec(spec)
    sys.modules["backfill_candles"] = module
    spec.loader.exec_module(module)
    return module


def make_candle(
    open_time: datetime,
    *,
    open_: str = "100",
    high: str = "110",
    low: str = "90",
    close: str = "105",
    volume: str = "12.5",
) -> ApiCandle:
    return ApiCandle(
        open_time=open_time,
        open=D(open_),
        high=D(high),
        low=D(low),
        close=D(close),
        volume=D(volume),
    )


def make_series(
    start: datetime,
    count: int,
    *,
    skip_indices: set[int] | None = None,
    step_hours: int = 4,
) -> list[ApiCandle]:
    skipped = skip_indices or set()
    out: list[ApiCandle] = []
    for i in range(count):
        if i in skipped:
            continue
        t = start + timedelta(hours=step_hours * i)
        price = D("1000") + D(i)
        out.append(
            ApiCandle(
                open_time=t,
                open=price,
                high=price + D("10"),
                low=price - D("10"),
                close=price + D("5"),
                volume=D("2.5"),
            )
        )
    return out


class FakeClient:
    """In-memory fake implementing get_ohlc with inclusive [start_s, end_s] range semantics."""

    def __init__(self, series_by_pair: dict[str, list[ApiCandle]]) -> None:
        self.series_by_pair = {k.upper(): list(v) for k, v in series_by_pair.items()}
        self.calls: list[tuple[str, str, int, int]] = []

    def get_ohlc(self, symbol: str, timeframe: str, start_s: int, end_s: int) -> list[ApiCandle]:
        self.calls.append((symbol, timeframe, start_s, end_s))
        rows = self.series_by_pair.get(symbol.upper(), [])
        return [c for c in rows if start_s <= int(c.open_time.timestamp()) <= end_s]


def test_pair_backfill_interface_and_signature_match_plan() -> None:
    assert [f.name for f in fields(PairBackfill)] == [
        "pair",
        "inserted",
        "duplicates",
        "conflicts",
        "rejected",
        "first",
        "last",
        "count",
        "gaps",
    ]
    sig = inspect.signature(backfill_pair)
    assert list(sig.parameters) == [
        "session",
        "client",
        "pair",
        "start",
        "end",
        "now",
        "chunk_days",
        "pause_s",
        "sleep",
    ]
    assert sig.parameters["chunk_days"].default == 365
    assert sig.parameters["pause_s"].default == 1.0


def test_chunking_and_pacing_over_long_series(session: Session) -> None:
    start = datetime(2025, 5, 16, 0, 0, tzinfo=UTC)
    # 550 days of 4H bars = 3300 bars -> requires 2 chunks at 365 days.
    bars = make_series(start, 3300)
    end = start + timedelta(days=550)
    now = end + timedelta(hours=8)
    client = FakeClient({"BTCIDR": bars})
    sleeps: list[float] = []

    result = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        end,
        now=now,
        chunk_days=365,
        pause_s=1.25,
        sleep=sleeps.append,
    )

    assert len(client.calls) == 2
    for symbol, tf, s_ts, e_ts in client.calls:
        assert symbol == "BTCIDR"
        assert tf == "4H"
        assert 0 < e_ts - s_ts <= 365 * 86400
    assert client.calls[0][2] == int(start.timestamp())
    assert client.calls[-1][3] == int(end.timestamp())
    assert sleeps == [1.25]

    assert result.pair == "BTCIDR"
    assert result.inserted == 3300
    assert result.duplicates == 0
    assert result.conflicts == []
    assert result.rejected == []
    assert result.first == bars[0].open_time
    assert result.last == bars[-1].open_time
    assert result.count == 3300
    assert result.gaps == []
    assert session.scalar(select(func.count()).select_from(Candle)) == 3300


def test_backfill_is_idempotent_on_second_run(session: Session) -> None:
    start = datetime(2025, 5, 16, 0, 0, tzinfo=UTC)
    bars = make_series(start, 60)  # 10 days
    end = start + timedelta(days=10)
    now = end + timedelta(hours=8)
    client = FakeClient({"BTCIDR": bars})

    first = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        end,
        now=now,
        chunk_days=4,
        pause_s=0.5,
        sleep=lambda _: None,
    )
    second = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        end,
        now=now,
        chunk_days=4,
        pause_s=0.5,
        sleep=lambda _: None,
    )

    assert first.inserted == 60 and first.duplicates == 0
    assert second.inserted == 0 and second.duplicates == 60
    assert (second.first, second.last, second.count, second.gaps) == (
        first.first,
        first.last,
        first.count,
        first.gaps,
    )
    assert session.scalar(select(func.count()).select_from(Candle)) == 60


def test_conflict_is_reported_never_overwritten_and_exits_nonzero(session: Session) -> None:
    start = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    now = start + timedelta(days=5)
    existing_time = start + timedelta(hours=8)
    ingest_candles(
        session,
        "BTCIDR",
        "4H",
        [make_candle(existing_time, close="105")],
        now=now,
        check_alignment=True,
    )
    session.commit()

    fetched = [
        make_candle(start, close="101"),
        make_candle(start + timedelta(hours=4), close="102"),
        make_candle(existing_time, close="999", high="1000"),  # conflicts with stored 105
        make_candle(start + timedelta(hours=12), close="104"),
    ]
    client = FakeClient({"BTCIDR": fetched})

    result = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        start + timedelta(days=1),
        now=now,
        sleep=lambda _: None,
    )

    assert result.conflicts == [existing_time]
    assert result.inserted == 3
    stored_close = session.scalar(
        select(Candle.close).where(Candle.pair == "BTCIDR", Candle.open_time == existing_time)
    )
    assert stored_close == D("105")

    # Script exit code must be non-zero whenever a conflict exists (dry-run and --apply).
    script = load_script()
    out_dry: list[str] = []
    rc_dry = script.main(
        [
            "backfill_candles.py",
            "--pairs",
            "BTCIDR",
            "--start",
            "2026-01-01",
            "--end",
            "2026-01-02",
        ],
        session=session,
        client=client,
        now=now,
        sleep=lambda _: None,
        out=out_dry.append,
    )
    assert rc_dry != 0
    assert any("conflict" in line.lower() for line in out_dry)

    rc_apply = script.main(
        [
            "backfill_candles.py",
            "--apply",
            "--pairs",
            "BTCIDR",
            "--start",
            "2026-01-01",
            "--end",
            "2026-01-02",
        ],
        session=session,
        client=client,
        now=now,
        sleep=lambda _: None,
        out=lambda _: None,
    )
    assert rc_apply != 0
    stored_close_after = session.scalar(
        select(Candle.close).where(Candle.pair == "BTCIDR", Candle.open_time == existing_time)
    )
    assert stored_close_after == D("105")


def test_unaligned_malformed_and_unfinished_candles_are_never_stored(session: Session) -> None:
    start = datetime(2026, 2, 1, 0, 0, tzinfo=UTC)
    # 08:00 is closed at 12:00, so with now=10:00, 08:00 is unfinished!
    now = start + timedelta(hours=10)
    unaligned = make_candle(start + timedelta(minutes=7))
    malformed = make_candle(start + timedelta(hours=4), high="80", low="90")
    unfinished = make_candle(start + timedelta(hours=8))
    good = make_candle(start)

    client = FakeClient({"BTCIDR": [good, unaligned, malformed, unfinished]})
    result = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        start + timedelta(days=1),
        now=now,
        sleep=lambda _: None,
    )

    assert result.inserted == 1
    assert result.count == 1
    assert len(result.rejected) == 2
    reasons = {t: r for t, r in result.rejected}
    assert "aligned" in reasons[unaligned.open_time]
    assert "high below low" in reasons[malformed.open_time]
    assert session.scalar(select(func.count()).select_from(Candle)) == 1
    only_time = session.scalar(select(Candle.open_time))
    assert only_time is not None
    assert only_time.replace(tzinfo=UTC) == start


def test_missing_slots_are_reported_in_gaps(session: Session) -> None:
    start = datetime(2026, 3, 1, 0, 0, tzinfo=UTC)
    bars = make_series(start, 6, skip_indices={2, 3})
    end = start + timedelta(days=1)
    now = end + timedelta(hours=8)
    client = FakeClient({"BTCIDR": bars})

    result = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        end,
        now=now,
        sleep=lambda _: None,
    )

    assert result.count == 4
    assert result.gaps == [
        start + timedelta(hours=8),
        start + timedelta(hours=12),
    ]


def test_dry_run_writes_nothing_and_creates_no_audit_entry(session: Session) -> None:
    start = datetime(2026, 4, 1, 0, 0, tzinfo=UTC)
    now = start + timedelta(days=3)
    set_allowlist(session, Allowlist(pairs=("BTCIDR",)), by="owner", now=now)
    # Seed one pre-existing candle to confirm dry run leaves existing rows intact.
    ingest_candles(session, "BTCIDR", "4H", [make_candle(start)], now=now, check_alignment=True)
    session.commit()
    audit_before = session.scalar(select(func.count()).select_from(AuditLog))

    bars = [
        make_candle(start),
        make_candle(start + timedelta(hours=4)),
        make_candle(start + timedelta(hours=12)),
    ]
    client = FakeClient({"BTCIDR": bars})
    script = load_script()
    said: list[str] = []

    rc = script.main(
        ["backfill_candles.py", "--start", "2026-04-01", "--end", "2026-04-02"],
        session=session,
        client=client,
        now=now,
        sleep=lambda _: None,
        out=said.append,
    )

    assert rc == 0
    assert session.scalar(select(func.count()).select_from(Candle)) == 1
    assert session.scalar(select(func.count()).select_from(AuditLog)) == audit_before
    assert any("dry run" in line.lower() for line in said)
    # Gap at +8h should still be reported in dry run output.
    assert any("2026-04-01T08:00:00+00:00" in line for line in said)


def test_apply_writes_candles_and_records_single_audit_entry(session: Session) -> None:
    start = datetime(2026, 4, 1, 0, 0, tzinfo=UTC)
    now = start + timedelta(days=3)
    set_allowlist(session, Allowlist(pairs=("BTCIDR", "ETHIDR")), by="owner", now=now)
    session.commit()
    audit_before = session.scalar(select(func.count()).select_from(AuditLog))

    btc_bars = make_series(start, 4)
    eth_bars = make_series(start, 4, skip_indices={1})
    client = FakeClient({"BTCIDR": btc_bars, "ETHIDR": eth_bars})
    sleeps: list[float] = []
    script = load_script()

    rc = script.main(
        ["backfill_candles.py", "--apply", "--start", "2026-04-01", "--end", "2026-04-02"],
        session=session,
        client=client,
        now=now,
        sleep=sleeps.append,
        out=lambda _: None,
    )

    assert rc == 0
    assert session.scalar(select(func.count()).select_from(Candle)) == 7
    assert sleeps == [1.0]  # pause between the two pairs

    assert session.scalar(select(func.count()).select_from(AuditLog)) == audit_before + 1
    entry = session.scalar(
        select(AuditLog).where(AuditLog.action == "candles.backfill").order_by(AuditLog.seq.desc())
    )
    assert entry is not None
    assert entry.after is not None
    assert set(entry.after["pairs"]) == {"BTCIDR", "ETHIDR"}
    assert entry.after["counts"]["BTCIDR"]["inserted"] == 4
    assert entry.after["counts"]["ETHIDR"]["inserted"] == 3
    assert entry.after["conflicts"] == {}
    assert entry.after["gaps"]["ETHIDR"] == [(start + timedelta(hours=4)).isoformat()]
    assert verify_chain(session) >= 1


def test_script_defaults_start_to_2025_05_16_and_refuses_empty_allowlist(session: Session) -> None:
    script = load_script()
    now = datetime(2025, 5, 20, 0, 0, tzinfo=UTC)
    client = FakeClient({"BTCIDR": []})

    with pytest.raises(SystemExit):
        script.main(
            ["backfill_candles.py"],
            session=session,
            client=client,
            now=now,
            sleep=lambda _: None,
            out=lambda _: None,
        )

    set_allowlist(session, Allowlist(pairs=("BTCIDR",)), by="owner", now=now)
    session.commit()
    rc = script.main(
        ["backfill_candles.py"],
        session=session,
        client=client,
        now=now,
        sleep=lambda _: None,
        out=lambda _: None,
    )
    assert rc == 0
    assert client.calls
    assert client.calls[0][2] == int(datetime(2025, 5, 16, 0, 0, tzinfo=UTC).timestamp())


def test_backfill_validates_bounds(session: Session) -> None:
    start = datetime(2026, 1, 2, 0, 0, tzinfo=UTC)
    end = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    now = datetime(2026, 1, 5, 0, 0, tzinfo=UTC)
    client = FakeClient({})

    with pytest.raises(ValueError, match="chunk_days"):
        backfill_pair(session, client, "BTCIDR", end, start, now=now, chunk_days=0)
    with pytest.raises(ValueError, match="pause_s"):
        backfill_pair(session, client, "BTCIDR", end, start, now=now, pause_s=-1.0)
    with pytest.raises(ValueError, match="start"):
        backfill_pair(session, client, "BTCIDR", start, end, now=now)


def test_integration_with_mock_exchange_makes_only_unsigned_ohlc_calls(session: Session) -> None:
    start = datetime(2026, 1, 1, 0, 0, tzinfo=UTC)
    end = start + timedelta(days=5)
    now = end + timedelta(hours=8)
    mock = MockExchange(now_ms=int(now.timestamp() * 1000))
    mock.candles[("BTCIDR", "240")] = [
        (
            int((start + timedelta(hours=4 * i)).timestamp()),
            "1000000000",
            "1010000000",
            "990000000",
            "1005000000",
            "1.25",
        )
        for i in range(12)
    ]
    client = IndodaxClient(
        exchange_base_url="https://trade.invalid",
        public_base_url="https://pub.invalid",
        credentials=None,
        throttle=Throttle(1.0),
        timeout_s=5.0,
        clock_check_interval_s=60.0,
        max_skew_ms=250,
        clock=mock.client_clock(),
        sleep=lambda _: None,
        transport=mock.transport(),
    )

    result = backfill_pair(
        session,
        client,
        "BTCIDR",
        start,
        end,
        now=now,
        chunk_days=3,
        pause_s=0.0,
        sleep=lambda _: None,
    )

    assert result.inserted == 12
    assert result.count == 12
    assert mock.requests
    assert all(req["path"] == "/tradingview/history_v2" for req in mock.requests)
    assert all("Sign" not in req["headers"] for req in mock.requests)


def test_backfill_files_never_reference_orders_or_credentials() -> None:
    for path in (MODULE, SCRIPT):
        text = path.read_text(encoding="utf-8")
        for banned in (
            "create_order",
            "cancel_order",
            "get_account",
            "CredentialStore",
            "KillSwitch",
            "withdraw",
        ):
            assert banned not in text, (path.name, banned)
