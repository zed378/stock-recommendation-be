from __future__ import annotations

from datetime import UTC, timedelta

import pytest
from sqlalchemy import select, text

from aidss_trader.backtest import runner
from aidss_trader.backtest.engine import run_backtest
from aidss_trader.db.models import BacktestRunRow
from aidss_trader.market_data.candles import ingest_candles
from aidss_trader.market_data.pairs import store_pair_rules
from aidss_trader.strategy.base import Signal, SignalKind
from tests.trader.test_sizing_ledger_paper_backtest import config, trending

STEP = timedelta(hours=4)


class Recorder:
    def __init__(self):
        self.seen = []

    def version_id(self):
        return "recorder"

    def min_history(self):
        return 3

    def evaluate(self, candles, position):
        self.seen.append((candles, position))
        if position.long:
            return Signal(SignalKind.EXIT, "exit")
        return Signal(SignalKind.ENTRY, "entry", stop_hint=candles[-1].close - 20_000_000)


def test_history_is_the_latest_300_bars_through_each_decision():
    bars = trending(320, 0)
    strategy = Recorder()
    decisions = []
    run_backtest(bars, config(strategy=strategy), on_decision=lambda i, n: decisions.append((i, n)))
    assert decisions == [(i, min(i + 1, 300)) for i in range(2, 319)]
    for (i, n), (history, _) in zip(decisions, strategy.seen, strict=True):
        assert history == bars[i + 1 - n : i + 1]


def test_first_bar_start_matches_unbounded_run():
    bars = trending(225, 25)
    baseline = run_backtest(bars, config())
    assert baseline.trades
    assert run_backtest(bars, config(), trade_from=bars[0].open_time) == baseline


def test_window_warms_history_but_starts_flat_and_bounds_fills():
    bars = trending()[30:]
    strategy = Recorder()
    cfg = config(strategy=strategy)
    result = run_backtest(bars, cfg, trade_from=bars[10].open_time, trade_to=bars[14].open_time)
    assert len(result.equity_curve) == 5
    assert result.equity_curve[0] == cfg.start_equity_idr
    assert result.final_equity == result.equity_curve[-1]
    assert all(not p.long and p.last_exit_at is None for h, p in strategy.seen if len(h) <= 11)
    assert strategy.seen[-4][0] == bars[:11]
    assert strategy.seen[-1][0][-1] == bars[13]
    assert [t.entry_time for t in result.trades] == [bars[11].open_time, bars[13].open_time]
    assert result.metrics["trades"] == 2
    assert result == run_backtest(
        bars[:15], config(strategy=Recorder()), trade_from=bars[10].open_time
    )
    assert (
        result.data_fingerprint
        != run_backtest(bars[:15], config(strategy=Recorder())).data_fingerprint
    )


def test_start_after_last_bar_has_no_exposure():
    bars = trending()
    result = run_backtest(bars, config(), trade_from=bars[-1].open_time + STEP)
    assert not result.trades and not result.equity_curve and not result.open_position.quantity
    assert result.final_equity == config().start_equity_idr


def test_reversed_window_raises_value_error():
    bars = trending()
    with pytest.raises(ValueError):
        run_backtest(bars, config(), trade_from=bars[1].open_time, trade_to=bars[0].open_time)


def test_latest_contiguous_counts_only_stored_bars_before_last_gap():
    bars = trending()
    assert runner.latest_contiguous([], STEP) == ([], 0)
    assert runner.latest_contiguous(bars, STEP) == (bars, 0)
    assert runner.latest_contiguous(bars[:10] + bars[11:], STEP) == (bars[11:], 10)


def stored_run(session, bars, **kwargs):
    cfg = config()
    now = bars[-1].open_time + STEP
    store_pair_rules(session, {cfg.pair: cfg.rules}, now)
    ingest_candles(session, cfg.pair, "4H", bars, now=now)
    session.flush()
    inputs = runner.Inputs(cfg.paper, cfg.start_equity_idr, cfg.limits, [cfg.pair])
    return runner.run_strategy(
        session, cfg.strategy, inputs, strategy_id="test", record=True, by="test", **kwargs
    )


def test_runner_skips_short_segment_and_reports_dropped_bars(session):
    bars = trending()
    result = stored_run(session, bars[:-3] + bars[-2:])
    assert result.skipped == ["BTCIDR"] and not result.pairs
    assert result.dropped_bars == {"BTCIDR": len(bars) - 3}
    assert session.scalar(select(BacktestRunRow)) is None


def test_legacy_null_window_reads_as_all(session):
    stored_run(session, trending())
    session.execute(text('UPDATE backtest_run SET "window" = NULL'))
    session.expire_all()
    row = session.scalars(select(BacktestRunRow)).one()
    assert row.window == "all"
    assert session.execute(text('SELECT "window" FROM backtest_run')).one() == (None,)


@pytest.mark.parametrize("window", ["all", "holdout", "development"])
def test_runner_records_actual_period_after_gap(session, window):
    bars = trending()
    bounds = {}
    if window == "holdout":
        bounds = dict(window=window, trade_from=bars[20].open_time)
    if window == "development":
        bounds = dict(window=window, trade_to=bars[35].open_time)
    stored = bars[:5] + bars[6:]
    if window == "development":
        stored.pop(-3)
    result = stored_run(session, stored, **bounds)
    assert result.dropped_bars == {"BTCIDR": 5}
    row = session.scalars(select(BacktestRunRow)).one()
    assert row.origin == "BACKTEST" and row.window == window
    start = bounds.get("trade_from", bars[6].open_time)
    end = bounds.get("trade_to", bars[-1].open_time)
    assert row.period_start.replace(tzinfo=UTC) == start
    assert row.period_end.replace(tzinfo=UTC) == end
    assert row.candles_used == (end - start) // STEP + 1
