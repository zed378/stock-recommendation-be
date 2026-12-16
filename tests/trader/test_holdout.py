"""S3 Task 3: Holdout setting, API routes, windowed backtests, and promotion gate.

Test values only; nothing here touches a real exchange.
"""

from __future__ import annotations

import time
from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal as D

import pytest
from sqlalchemy import select, text

from aidss_trader.backtest.evidence import backtest_evidence
from aidss_trader.config import save_risk_limits
from aidss_trader.connector.types import Candle
from aidss_trader.db.models import AuditLog, BacktestRunRow
from aidss_trader.market_data.candles import ingest_candles
from aidss_trader.market_data.pairs import PairRules, store_pair_rules
from aidss_trader.promotion import Promotion, SuppliedEvidence, Thresholds
from aidss_trader.runtime.settings_store import (
    HOLDOUT_KEY,
    Allowlist,
    LiquidityFilter,
    StrategyDef,
    get_holdout_start,
    holdout_loosens,
    set_allowlist,
    set_holdout_start,
    set_paper_settings,
    set_strategy_def,
    set_strategy_params,
)
from aidss_trader.strategy.ema_adx import EmaAdxParams
from tests.trader.test_runtime_wiring import LIMITS, PAPER_VALUES
from tests.trader.test_t5_operator_surface import (
    WINNERS,
    Api,
    Clock,
    paper_round_trips,
    store_backtest,
)

STEP = timedelta(hours=4)
PAST = datetime(2026, 6, 1, 0, 0, tzinfo=UTC)
EMA_PARAMS = EmaAdxParams(3, 6, 3, D("20"), 3, D("2"), 0)
DONCHIAN_PARAMS = {
    "entry_period": "5",
    "exit_period": "3",
    "atr_period": "3",
    "atr_stop_multiple": "2",
    "cooldown_s": "0",
}
GATE_THRESHOLDS = Thresholds(
    min_edge_probability=D("0.5"),
    min_paper_trades=3,
    max_paper_drawdown_pct=D("20"),
    backtest_min_return_pct=D("1"),
    max_live_capital_idr=D("5000000"),
    max_slippage_pct=D("0.5"),
)


def _bars(start: datetime, count: int) -> list[Candle]:
    """Deterministic 4H candles with rises and pullbacks so trend strategies take trades."""
    out: list[Candle] = []
    price = D("1000000000")
    for i in range(count):
        # Cycle of 14 bars up, 6 bars down so entries and exits fire in both windows.
        phase = i % 20
        step = D("15000000") if phase < 14 else D("-18000000")
        price = max(D("500000000"), price + step)
        out.append(
            Candle(
                open_time=start + STEP * i,
                open=price,
                high=price + D("8000000"),
                low=price - D("8000000"),
                close=price + (D("4000000") if phase < 14 else D("-4000000")),
                volume=D("5"),
            )
        )
    return out


def _pair_rules(pair: str) -> PairRules:
    return PairRules(
        pair=pair,
        ticker_id=pair.lower().replace("idr", "_idr"),
        quantity_increment=D("0.0001"),
        price_increment=D("1000"),
        min_base_idr=D("10000"),
        min_traded_qty=D("0.0001"),
        maintenance=False,
        suspended=False,
        blocked_reasons=(),
    )


def _wait_job(api: Api, job_id: str) -> dict:
    for _ in range(200):
        r = api.call("GET", f"/backtests/{job_id}")
        assert r.status_code == 200, r.text
        data = r.json()["data"]
        if data["state"] != "RUNNING":
            return data
        time.sleep(0.02)
    raise AssertionError(f"backtest job {job_id} did not finish")


def _seed_backtest_world(
    api: Api,
    *,
    pairs: dict[str, tuple[datetime, int]],
    with_second_strategy: bool = False,
) -> None:
    now = datetime.now(UTC)
    with api.factory() as s:
        save_risk_limits(s, LIMITS, set_by="owner")
        set_paper_settings(s, PAPER_VALUES, by="owner")
        set_allowlist(
            s,
            Allowlist(tuple(sorted(pairs)), LiquidityFilter(D("1000000000"), D("1"))),
            by="owner",
        )
        set_strategy_params(s, "ema_adx", EMA_PARAMS, by="owner")
        if with_second_strategy:
            set_strategy_def(
                s,
                StrategyDef("dc_fast", "donchian_breakout", "DC Fast", DONCHIAN_PARAMS),
                by="owner",
            )
        store_pair_rules(s, {p: _pair_rules(p) for p in pairs}, now)
        for pair, (start, count) in pairs.items():
            ingest_candles(s, pair, "4H", _bars(start, count), now=now, check_alignment=True)
        s.commit()


# ------------------------------------------------------------------ setting unit tests


def test_holdout_setting_unset_set_clear_and_audited(session) -> None:
    assert get_holdout_start(session) is None
    wib = timezone(timedelta(hours=7))
    local_ts = datetime(2026, 6, 1, 11, 0, tzinfo=wib)  # 04:00 UTC
    now = datetime(2026, 11, 14, 12, 0, tzinfo=UTC)
    set_holdout_start(session, local_ts, by="owner", now=now)
    stored = get_holdout_start(session)
    assert stored == datetime(2026, 6, 1, 4, 0, tzinfo=UTC)
    assert stored.tzinfo == UTC

    set_holdout_start(session, None, by="owner", now=now + timedelta(minutes=1))
    assert get_holdout_start(session) is None

    audits = session.scalars(
        select(AuditLog)
        .where(AuditLog.action == "setting.change", AuditLog.subject_id == HOLDOUT_KEY)
        .order_by(AuditLog.seq)
    ).all()
    assert len(audits) == 2
    assert audits[0].before is None
    assert audits[0].after == {"holdout_start": "2026-06-01T04:00:00+00:00"}
    assert audits[1].after == {"holdout_start": None}


def test_holdout_setting_rejects_naive_and_future(session) -> None:
    now = datetime(2026, 11, 14, 12, 0, tzinfo=UTC)
    with pytest.raises(ValueError):
        set_holdout_start(session, datetime(2026, 6, 1, 0, 0), by="owner", now=now)
    with pytest.raises(ValueError):
        set_holdout_start(session, now + timedelta(seconds=1), by="owner", now=now)
    assert get_holdout_start(session) is None


def test_holdout_loosens_direction_rules() -> None:
    t1 = datetime(2026, 5, 1, 0, 0, tzinfo=UTC)
    t2 = datetime(2026, 6, 1, 0, 0, tzinfo=UTC)
    assert not holdout_loosens(None, None)
    assert not holdout_loosens(None, t1)  # setting where none existed is tighter
    assert not holdout_loosens(t2, t1)  # moving earlier gives MORE holdout (tighter)
    assert not holdout_loosens(t1, t1)  # unchanged
    assert holdout_loosens(t1, t2)  # moving later releases holdout back to development
    assert holdout_loosens(t1, None)  # clearing holdout is loosening


# ------------------------------------------------------------------ permissions & API validation


def test_holdout_routes_permissions_and_idempotency() -> None:
    api = Api()
    _seed_backtest_world(api, pairs={"BTCIDR": (PAST, 30)})
    assert api.call("GET", "/backtest-holdout", token=None).status_code == 401
    assert (
        api.call("PUT", "/backtest-holdout", token=None, body={"holdout_start": None}).status_code
        == 401
    )
    assert api.call("GET", "/backtest-holdout", token="tok-viewer").status_code == 200
    assert (
        api.call(
            "PUT",
            "/backtest-holdout",
            token="tok-viewer",
            body={"holdout_start": PAST.isoformat()},
        ).status_code
        == 403
    )
    assert (
        api.call(
            "POST",
            "/backtests",
            token="tok-viewer",
            body={"strategy_ids": ["ema_adx"], "window": "all"},
        ).status_code
        == 403
    )
    assert (
        api.call("GET", "/strategy-defs/ema_adx/backtests", token="tok-viewer").status_code == 200
    )
    no_key = api.http.put(
        "/trader/v1/backtest-holdout",
        headers={"Authorization": "Bearer tok-trader"},
        json={"holdout_start": PAST.isoformat()},
    )
    assert no_key.status_code == 400
    assert no_key.json()["error"]["code"] == "idempotency_key_required"


def test_holdout_get_common_history_and_suggested_start() -> None:
    api = Api()
    empty = api.call("GET", "/backtest-holdout")
    assert empty.status_code == 200
    assert empty.json()["meta"]["origin"] == "BACKTEST"
    assert empty.json()["data"] == {
        "holdout_start": None,
        "history_start": None,
        "history_end": None,
        "suggested_start": None,
        "strategies_tested": 0,
        "runs": 0,
    }

    # BTCIDR: slots [0..100] (101 bars), ETHIDR: slots [20..80] (61 bars).
    # Common span: slots [20..80] = 60 slots; 75% of 60 = 45 -> slot 65.
    # Extra pair SOLIDR not in allowlist must be ignored.
    now = datetime.now(UTC)
    with api.factory() as s:
        set_allowlist(
            s,
            Allowlist(("BTCIDR", "ETHIDR"), LiquidityFilter(D("1000000000"), D("1"))),
            by="owner",
        )
        ingest_candles(s, "BTCIDR", "4H", _bars(PAST, 101), now=now, check_alignment=True)
        ingest_candles(
            s, "ETHIDR", "4H", _bars(PAST + STEP * 20, 61), now=now, check_alignment=True
        )
        ingest_candles(s, "SOLIDR", "4H", _bars(PAST + STEP * 50, 5), now=now, check_alignment=True)
        s.commit()

    got = api.call("GET", "/backtest-holdout").json()["data"]
    assert got["holdout_start"] is None
    assert got["history_start"] == (PAST + STEP * 20).isoformat()
    assert got["history_end"] == (PAST + STEP * 80).isoformat()
    assert got["suggested_start"] == (PAST + STEP * 65).isoformat()
    assert got["strategies_tested"] == 0 and got["runs"] == 0
    # Computed on request, never stored:
    with api.factory() as s:
        assert get_holdout_start(s) is None

    # Non-divisible span (61 slots -> 75% = 45.75 -> floored to 45 -> slot 65).
    with api.factory() as s:
        ingest_candles(s, "ETHIDR", "4H", _bars(PAST + STEP * 81, 1), now=now, check_alignment=True)
        s.commit()
    got2 = api.call("GET", "/backtest-holdout").json()["data"]
    assert got2["history_end"] == (PAST + STEP * 81).isoformat()
    assert got2["suggested_start"] == (PAST + STEP * 65).isoformat()

    # Non-overlapping pairs -> nulls.
    with api.factory() as s:
        set_allowlist(
            s,
            Allowlist(("BTCIDR", "FARIDR"), LiquidityFilter(D("1000000000"), D("1"))),
            by="owner",
        )
        ingest_candles(
            s, "FARIDR", "4H", _bars(PAST + STEP * 120, 10), now=now, check_alignment=True
        )
        s.commit()
    no_overlap = api.call("GET", "/backtest-holdout").json()["data"]
    assert no_overlap["history_start"] is None
    assert no_overlap["history_end"] is None
    assert no_overlap["suggested_start"] is None


def test_holdout_put_step_up_and_validation() -> None:
    api = Api()
    t1 = PAST + STEP * 10
    t2 = PAST + STEP * 20
    t3 = PAST + STEP * 30

    # Setting when unset needs no step-up; non-UTC input is converted to UTC.
    wib_t2 = t2.astimezone(timezone(timedelta(hours=7))).isoformat()
    r = api.call("PUT", "/backtest-holdout", body={"holdout_start": wib_t2})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["holdout_start"] == t2.isoformat()

    # Moving earlier needs no step-up.
    r = api.call("PUT", "/backtest-holdout", body={"holdout_start": t1.isoformat()})
    assert r.status_code == 200, r.text
    assert r.json()["data"]["holdout_start"] == t1.isoformat()

    # Moving later without a step-up grant is refused and leaves the stored value intact.
    denied = api.call("PUT", "/backtest-holdout", body={"holdout_start": t3.isoformat()})
    assert denied.status_code == 403
    assert denied.json()["error"]["code"] == "step_up_required"
    assert api.call("GET", "/backtest-holdout").json()["data"]["holdout_start"] == t1.isoformat()

    # Moving later with a RAISE_LIMIT grant succeeds.
    accepted = api.call(
        "PUT",
        "/backtest-holdout",
        body={"holdout_start": t3.isoformat()},
        step_up=api.grant("RAISE_LIMIT"),
    )
    assert accepted.status_code == 200, accepted.text
    assert accepted.json()["data"]["holdout_start"] == t3.isoformat()

    # Clearing without a grant is refused; clearing with a grant succeeds.
    clear_denied = api.call("PUT", "/backtest-holdout", body={"holdout_start": None})
    assert clear_denied.status_code == 403
    assert clear_denied.json()["error"]["code"] == "step_up_required"
    clear_ok = api.call(
        "PUT",
        "/backtest-holdout",
        body={"holdout_start": None},
        step_up=api.grant("RAISE_LIMIT"),
    )
    assert clear_ok.status_code == 200
    assert clear_ok.json()["data"]["holdout_start"] is None

    # Bad values (naive, date-only, future, garbage, empty) -> 400 bad_value.
    future = (datetime.now(UTC) + timedelta(days=2)).isoformat()
    for bad in ("2026-06-01T00:00:00", "2026-06-01", future, "not-a-timestamp", ""):
        res = api.call("PUT", "/backtest-holdout", body={"holdout_start": bad})
        assert res.status_code == 400, (bad, res.text)
        assert res.json()["error"]["code"] == "bad_value"

    # Audit entries recorded for every accepted change.
    with api.factory() as s:
        audits = s.scalars(
            select(AuditLog).where(
                AuditLog.action == "setting.change", AuditLog.subject_id == HOLDOUT_KEY
            )
        ).all()
        assert len(audits) == 4


# ------------------------------------------------------------------ windowed backtests & counters


def test_backtests_require_holdout_for_development_and_holdout_windows() -> None:
    api = Api()
    _seed_backtest_world(api, pairs={"BTCIDR": (PAST, 40)})
    for window in ("development", "holdout"):
        r = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": window})
        assert r.status_code == 409, r.text
        assert r.json()["error"]["code"] == "no_holdout"

    # Default / "all" works even with no holdout set.
    r = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"]})
    assert r.status_code == 202, r.text
    job = _wait_job(api, r.json()["data"]["id"])
    assert job["state"] == "DONE"


def test_development_and_holdout_runs_windows_counters_and_by_window() -> None:
    api = Api()
    # BTCIDR starts at slot 0 (100 bars), ETHIDR starts at slot 10 (90 bars).
    # Common history_start is slot 10; holdout_start is slot 60.
    _seed_backtest_world(
        api,
        pairs={
            "BTCIDR": (PAST, 100),
            "ETHIDR": (PAST + STEP * 10, 90),
        },
        with_second_strategy=True,
    )
    history_start = PAST + STEP * 10
    holdout_start = PAST + STEP * 60
    last_bar = PAST + STEP * 99

    r = api.call("PUT", "/backtest-holdout", body={"holdout_start": holdout_start.isoformat()})
    assert r.status_code == 200, r.text

    # 1. Development run: trades [history_start, holdout_start), never touches >= holdout_start.
    dev_start = api.call(
        "POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "development"}
    )
    assert dev_start.status_code == 202, dev_start.text
    dev_job = _wait_job(api, dev_start.json()["data"]["id"])
    assert dev_job["state"] == "DONE", dev_job

    with api.factory() as s:
        dev_rows = s.scalars(
            select(BacktestRunRow).where(BacktestRunRow.window == "development")
        ).all()
        assert len(dev_rows) == 2
        dev_by_pair = {row.pair: row for row in dev_rows}
        for row in dev_rows:
            assert row.period_start.replace(tzinfo=UTC) == history_start
            assert row.period_end.replace(tzinfo=UTC) == holdout_start - STEP
            assert row.period_end.replace(tzinfo=UTC) < holdout_start
            assert row.trades > 0

    # Changing candles at or after holdout_start must leave a development run bit-identical.
    with api.factory() as s:
        from aidss_trader.db.models import Candle as CandleRow

        for c in s.scalars(select(CandleRow).where(CandleRow.open_time >= holdout_start)).all():
            c.close = c.close * D("2")
            c.high = c.high * D("2")
        s.commit()
    dev_again = api.call(
        "POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "development"}
    )
    assert dev_again.status_code == 202
    assert _wait_job(api, dev_again.json()["data"]["id"])["state"] == "DONE"
    with api.factory() as s:
        latest_dev = s.scalars(
            select(BacktestRunRow)
            .where(BacktestRunRow.window == "development")
            .order_by(BacktestRunRow.ran_at.desc())
        ).all()[:2]
        for row in latest_dev:
            prev = dev_by_pair[row.pair]
            assert row.data_fingerprint == prev.data_fingerprint
            assert row.total_return_pct == prev.total_return_pct
            assert row.trades == prev.trades

    # Counter must not move for development runs.
    info = api.call("GET", "/backtest-holdout").json()["data"]
    assert info["strategies_tested"] == 0 and info["runs"] == 0

    # 2. First holdout run for ema_adx (2 pairs -> 2 holdout runs, 1 strategy).
    ho1 = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "holdout"})
    assert ho1.status_code == 202, ho1.text
    assert _wait_job(api, ho1.json()["data"]["id"])["state"] == "DONE"

    with api.factory() as s:
        ho_rows = s.scalars(select(BacktestRunRow).where(BacktestRunRow.window == "holdout")).all()
        assert len(ho_rows) == 2
        for row in ho_rows:
            assert row.period_start.replace(tzinfo=UTC) == holdout_start
            assert row.period_end.replace(tzinfo=UTC) == last_bar

    info = api.call("GET", "/backtest-holdout").json()["data"]
    assert info["strategies_tested"] == 1 and info["runs"] == 2

    # 3. Second holdout run for ema_adx -> strategies_tested stays 1, runs rises to 4.
    ho2 = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "holdout"})
    assert ho2.status_code == 202, ho2.text
    assert _wait_job(api, ho2.json()["data"]["id"])["state"] == "DONE"
    info = api.call("GET", "/backtest-holdout").json()["data"]
    assert info["strategies_tested"] == 1 and info["runs"] == 4

    # 4. Holdout run for second strategy dc_fast -> strategies_tested becomes 2, runs rises to 6.
    ho3 = api.call("POST", "/backtests", body={"strategy_ids": ["dc_fast"], "window": "holdout"})
    assert ho3.status_code == 202, ho3.text
    assert _wait_job(api, ho3.json()["data"]["id"])["state"] == "DONE"
    info = api.call("GET", "/backtest-holdout").json()["data"]
    assert info["strategies_tested"] == 2 and info["runs"] == 6

    # 5. GET /strategy-defs/ema_adx/backtests exposes window, period_start, period_end, by_window.
    bt = api.call("GET", "/strategy-defs/ema_adx/backtests").json()["data"]
    assert len(bt["pairs"]) == 2
    for row in bt["pairs"]:
        assert row["window"] == "holdout"
        assert row["period_start"] == holdout_start.isoformat()
        assert row["period_end"] == last_bar.isoformat()
    by_w = bt["by_window"]
    assert set(by_w) == {"development", "holdout", "all"}
    assert by_w["development"] is not None and by_w["development"]["pairs"] == 2
    assert by_w["holdout"] is not None and by_w["holdout"]["pairs"] == 2
    assert by_w["all"] is None

    # 6. Running "all" populates by_window["all"] as well.
    all_job = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "all"})
    assert all_job.status_code == 202
    assert _wait_job(api, all_job.json()["data"]["id"])["state"] == "DONE"
    bt2 = api.call("GET", "/strategy-defs/ema_adx/backtests").json()["data"]
    assert bt2["by_window"]["all"] is not None and bt2["by_window"]["all"]["pairs"] == 2
    assert bt2["by_window"]["development"] is not None
    assert bt2["by_window"]["holdout"] is not None


def test_legacy_null_window_appears_under_all_in_by_window() -> None:
    api = Api()
    _seed_backtest_world(api, pairs={"BTCIDR": (PAST, 30)})
    r = api.call("POST", "/backtests", body={"strategy_ids": ["ema_adx"], "window": "all"})
    assert r.status_code == 202
    assert _wait_job(api, r.json()["data"]["id"])["state"] == "DONE"

    with api.factory() as s:
        s.execute(text('UPDATE backtest_run SET "window" = NULL'))
        s.commit()

    bt = api.call("GET", "/strategy-defs/ema_adx/backtests").json()["data"]
    assert bt["pairs"][0]["window"] == "all"
    assert bt["by_window"]["all"] is not None
    assert bt["by_window"]["development"] is None
    assert bt["by_window"]["holdout"] is None


# ------------------------------------------------------------------ promotion gate


def _promo_ready(session, clock: Clock) -> Promotion:
    promo = Promotion(session, now=clock)
    promo.register("ema_adx", "v1")
    clock.advance(weeks=5)
    paper_round_trips(session, WINNERS, clock.t - timedelta(days=1))
    return promo


def _bt_gate(promo: Promotion):
    gates = promo.gates(
        "ema_adx", "APPROVAL", GATE_THRESHOLDS, SuppliedEvidence(paper_drawdown_pct=D("5"))
    )
    return next(g for g in gates if g.name == "backtest")


def _store_windowed_backtest(
    session,
    version: str,
    pair: str,
    return_pct: D,
    at: datetime,
    *,
    window: str | None,
    trades: int = 3,
) -> None:
    store_backtest(session, version, pair, return_pct, at, trades=trades)
    row = session.scalars(
        select(BacktestRunRow)
        .where(
            BacktestRunRow.strategy_version == version,
            BacktestRunRow.pair == pair,
            BacktestRunRow.ran_at == at,
        )
        .order_by(BacktestRunRow.ran_at.desc())
    ).first()
    assert row is not None
    row.window = window
    session.flush()


def test_gate_without_holdout_unchanged_and_says_not_held_out(session) -> None:
    clock = Clock()
    promo = _promo_ready(session, clock)
    store_backtest(session, "v1", "BTCIDR", D("4"), clock.t)

    ev = backtest_evidence(session, "ema_adx", "v1")
    assert ev is not None
    assert ev.return_pct == D("4")
    assert ev.held_out is False
    assert "not held out" in ev.describe()

    g = _bt_gate(promo)
    assert g.passed
    assert "not held out" in (g.measured or "")


def test_gate_with_holdout_reads_only_holdout_runs_and_never_falls_back(session) -> None:
    clock = Clock()
    promo = _promo_ready(session, clock)
    set_holdout_start(session, PAST, by="owner", now=clock.t)

    # Big positive "all" and "development" runs must NEVER satisfy the gate once holdout is set.
    _store_windowed_backtest(
        session, "v1", "BTCIDR", D("50"), clock.t - timedelta(hours=2), window="all"
    )
    _store_windowed_backtest(
        session, "v1", "BTCIDR", D("40"), clock.t - timedelta(hours=1), window="development"
    )
    # Holdout run for a different version must also be ignored.
    _store_windowed_backtest(session, "v0", "BTCIDR", D("25"), clock.t, window="holdout")

    assert backtest_evidence(session, "ema_adx", "v1") is None
    g = _bt_gate(promo)
    assert not g.passed
    assert g.reason == "no evidence"

    # A failing holdout run is read (not "no evidence") and says "held out".
    _store_windowed_backtest(
        session, "v1", "BTCIDR", D("-2"), clock.t + timedelta(seconds=1), window="holdout"
    )
    ev_fail = backtest_evidence(session, "ema_adx", "v1")
    assert ev_fail is not None and ev_fail.return_pct == D("-2") and ev_fail.held_out is True
    assert "held out" in ev_fail.describe() and "not held out" not in ev_fail.describe()
    g_fail = _bt_gate(promo)
    assert not g_fail.passed and g_fail.reason == ""
    assert "held out" in (g_fail.measured or "") and "not held out" not in (g_fail.measured or "")

    # A newer passing holdout run passes the gate.
    _store_windowed_backtest(
        session, "v1", "BTCIDR", D("5"), clock.t + timedelta(seconds=2), window="holdout"
    )
    g_pass = _bt_gate(promo)
    assert g_pass.passed
    assert "held out" in (g_pass.measured or "") and "not held out" not in (g_pass.measured or "")
