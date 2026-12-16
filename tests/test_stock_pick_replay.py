from __future__ import annotations

from dataclasses import replace
from datetime import date, timedelta
from decimal import Decimal
from types import SimpleNamespace

import pytest

from aidss.picks.outcomes import IdxCosts
from aidss.screener.criteria import CRITERIA_BY_HORIZON, Horizon

D = Decimal
BANDS = ((D(0), D(".25")), (D(".25"), D(".5")), (D(".5"), D(".75")), (D(".75"), D(1)))
COSTS = IdxCosts(D(".15"), D(".25"))
START = date(2026, 1, 1)


@pytest.fixture
def replay():
    from aidss.picks import replay

    return replay


def row(i, ticker="AAA", **changes):
    fields = dict(
        ticker=ticker,
        session_date=START + timedelta(days=i),
        open_price=D(100),
        high=D(110),
        low=D(90),
        close=D(100),
        previous_close=D(100),
        volume=D(10),
    )
    fields.update(changes)
    return SimpleNamespace(**fields)


def history(ticker="AAA"):
    return [row(i, ticker) for i in range(60)]


def test_session_completeness_requires_twenty_prior_sessions_and_explicit_pct(replay):
    assert replay.session_completeness(90, [100] * 20, D(90)).complete
    assert not replay.session_completeness(89, [100] * 20, D(90)).complete
    assert (
        replay.session_completeness(100, [100] * 19, D(90)).reason == "insufficient_prior_sessions"
    )
    assert replay.session_completeness(90, [9999] + [100] * 20, D(90)).complete
    assert replay.session_completeness(91, [100] * 10 + [102] * 10, D(90)).threshold == D("90.9")
    with pytest.raises(TypeError):
        replay.session_completeness(100, [100] * 20)


def test_replay_truncates_before_horizon_scores(replay, monkeypatch):
    calls = []
    original = replay.horizon_scores

    def score(candles):
        calls.append(len(candles))
        assert candles[-1].timestamp.date() == START + timedelta(days=59)
        return original(candles)

    monkeypatch.setattr(replay, "horizon_scores", score)
    rows = history() + [row(60, close=D(999999))]
    assert len(replay.select_prefix({"AAA": rows}, START + timedelta(days=59))["AAA"]) == 60
    observations = replay.build_observations({"AAA": rows}, START + timedelta(days=59))
    assert len(observations) == 4
    assert calls == [60]


def test_future_bars_cannot_change_pick_membership(replay):
    source = {"BBB": history("BBB"), "AAA": history()}
    t = START + timedelta(days=59)
    before = replay.build_observations(source, t)
    future = {
        ticker: rows + [row(60, ticker, close=D(999999999), volume=D(999999999))]
        for ticker, rows in source.items()
    }
    after = replay.build_observations(future, t)
    assert before == after
    assert replay.rank_observations(before, 1) == replay.rank_observations(after, 1)


def test_replay_ignores_absent_or_stale_market_scan(replay, monkeypatch):
    from aidss.screener import engine

    def forbidden(*args, **kwargs):
        pytest.fail("stored scan must never be accessed")

    monkeypatch.setattr(engine, "screen_stored", forbidden)
    assert len(replay.build_observations({"AAA": history()}, START + timedelta(days=59))) == 4


def test_replay_uses_session_universe_not_current_survivors(replay):
    gone = history("GONE")
    for item in gone:
        item.is_listed = False
    source = {
        "GONE": gone,
        "NEW": [row(60, "NEW")],
        "HALT": history("HALT")[:-1] + [row(59, "HALT", volume=D(0))],
    }
    observations = replay.build_observations(source, START + timedelta(days=59))
    assert {o.ticker for o in observations} == {"GONE"}


def test_replay_records_all_issuer_horizons_and_unevaluable_keys(replay):
    observations = replay.build_observations(
        {"AAA": history(), "SHORT": [row(59, "SHORT")]}, START + timedelta(days=59)
    )
    assert len(observations) == 8
    for obs in observations:
        keys = {c.key for c in CRITERIA_BY_HORIZON[obs.horizon]}
        assert set(obs.met) | set(obs.unmet) | set(obs.unevaluable) == keys
        assert not set(obs.met) & set(obs.unevaluable)
        assert dict(obs.weights) == {
            c.key: D(str(c.weight)) for c in CRITERIA_BY_HORIZON[obs.horizon]
        }
        if obs.ticker == "SHORT":
            assert obs.ratio is None and obs.reason == "insufficient_history"
    long = next(o for o in observations if o.ticker == "AAA" and o.horizon == Horizon.D30)
    assert long.unevaluable


def test_ratio_zero_ceiling_and_ticker_ties(replay, monkeypatch):
    monkeypatch.setattr(
        replay,
        "horizon_scores",
        lambda candles: {
            h.value: {"met": [], "unevaluable": [c.key for c in criteria]}
            for h, criteria in CRITERIA_BY_HORIZON.items()
        },
    )
    obs = replay.build_observations({"AAA": history()}, START + timedelta(days=59))
    assert all(o.ratio is None and o.reason == "zero_ceiling" for o in obs)
    assert all(not group for group in replay.rank_observations(obs, 20).values())
    available = [
        replace(obs[0], ticker=t, ratio=D(".5"), reason="ok") for t in ("ZZZ", "AAA", "BBB")
    ]
    assert [o.ticker for o in replay.rank_observations(available + list(obs), 2)[Horizon.D1]] == [
        "AAA",
        "BBB",
    ]


@pytest.mark.parametrize(
    "ratio,expected",
    [("0", 0), (".2499", 0), (".25", 1), (".5", 2), (".75", 3), ("1", 3), (None, None)],
)
def test_band_assignment_uses_explicit_owner_boundaries(replay, ratio, expected):
    assert replay.assign_band(D(ratio) if ratio is not None else None, BANDS) == expected


def test_empty_scores_are_unavailable_and_prefix_flags_are_retained(replay, monkeypatch):
    rows = history()
    rows[20] = row(20, close=D(50))
    observations = replay.build_observations({"AAA": rows}, START + timedelta(days=59))
    assert all(not o.quality.clean and o.quality.flagged == 1 for o in observations)
    monkeypatch.setattr(replay, "horizon_scores", lambda candles: {})
    observations = replay.build_observations({"AAA": history()}, START + timedelta(days=59))
    assert all(o.ratio is None and o.reason == "scores_unavailable" for o in observations)


def test_outcome_calendar_keeps_zero_volume_sessions(replay):
    rows = [
        row(0),
        row(1),
        row(2, volume=D(0), open_price=D(0), high=D(0), low=D(0)),
        row(3, close=D(110)),
    ]
    calendar = tuple(r.session_date for r in rows)
    aligned = replay.align_session_bars(rows, calendar)
    assert len(aligned.bars) == 4 and aligned.bars[2].volume == 0
    result = replay.adapt_outcome(rows, calendar, 0, 2, COSTS, None)
    assert result.outcome.entered and result.outcome.reason == "exit_suspended"
    assert result.outcome.net_return_pct is None


def test_missing_raw_open_is_not_substituted(replay):
    rows = [row(0), row(1, open_price=None)]
    calendar = tuple(r.session_date for r in rows)
    result = replay.adapt_outcome(rows, calendar, 0, 1, COSTS, None)
    assert result.reason == "missing_input" and result.outcome is None
    rows[1] = row(1, open_price=D(0))
    assert (
        replay.adapt_outcome(rows, calendar, 0, 1, COSTS, None).outcome.reason
        == "invalid_entry_price"
    )


def test_missing_exit_row_stays_unresolved(replay):
    calendar = tuple(START + timedelta(days=i) for i in range(4))
    rows = [row(0), row(1), row(3, close=D(110))]
    assert replay.align_session_bars(rows, calendar).bars[2] is None
    result = replay.adapt_outcome(rows, calendar, 0, 2, COSTS, D(3))
    assert result.reason == "missing_exit_data"
    assert result.outcome.entered and result.outcome.net_return_pct is None
    assert result.outcome.benchmark_return_pct == D(3)


def test_delisted_exit_never_disappears(replay):
    rows = [row(0, "GONE"), row(1, "GONE")]
    calendar = tuple(START + timedelta(days=i) for i in range(5))
    for horizon in (2, 3, 4):
        result = replay.adapt_outcome(rows, calendar, 0, horizon, COSTS, None)
        assert result.reason == "missing_exit_data" and result.outcome.entered


def test_benchmark_uses_full_endpoint_intersection(replay):
    calendar = (START, START + timedelta(days=1), START + timedelta(days=2))
    source = {
        "AAA": [row(0), row(1), row(2, close=D(110))],
        "BBB": [row(1, "BBB"), row(2, "BBB", close=D(90))],
        "ENTRY_ONLY": [row(1, "ENTRY_ONLY")],
        "EXIT_ONLY": [row(2, "EXIT_ONLY")],
    }
    result = replay.benchmark_proxy(source, calendar, 0, 2, IdxCosts(D(0), D(0)))
    assert result.components == (("AAA", D(10)), ("BBB", D(-10)))
    assert result.return_pct == D(0) and result.eligible == 2


def test_benchmark_costs_and_exclusions_are_explicit(replay):
    calendar = (START, START + timedelta(days=1))
    source = {
        "OK": [row(0), row(1)],
        "SPLIT": [row(0), row(1, close=D(50), low=D(50))],
        "BAD": [row(0), row(1, open_price=None)],
        "LOCK": [row(0), row(1, open_price=D(135), high=D(135), low=D(135), close=D(135))],
        "REF": [row(0), row(1, previous_close=None)],
    }
    result = replay.benchmark_proxy(source, calendar, 0, 1, COSTS)
    expected = (D(100) * D(".9975") / (D(100) * D("1.0015")) - 1) * 100
    assert result.components == (("OK", expected),)
    assert result.return_pct == expected and result.eligible == 5
    assert dict(result.exclusions) == {
        "corporate_action_suspected": 1,
        "missing_input": 1,
        "locked_at_ara": 1,
        "unavailable": 1,
    }
    assert replay.benchmark_proxy({}, calendar, 0, 1, COSTS).return_pct is None


def test_proxy_never_labelled_ihsg(replay):
    result = replay.benchmark_proxy({}, (START,), 0, 1, COSTS)
    assert result.label == "Equal-weight public-records proxy, net of stated costs"
    assert "ihsg" not in result.label.lower()


@pytest.mark.parametrize(
    "changes", [{"close": D("NaN")}, {"high": D(99)}, {"close": D(-1)}, {"volume": None}]
)
def test_invalid_raw_values_are_quality_exclusions(replay, changes):
    rows = [row(0), row(1, **changes)]
    result = replay.adapt_outcome(rows, (START, START + timedelta(days=1)), 0, 1, COSTS, None)
    assert result.outcome is None and result.reason in {"missing_input", "invalid_ohlc"}


def test_benchmark_does_not_fabricate_pick_day_bar(replay, monkeypatch):
    original = replay.forward_outcome
    calendar = tuple(START + timedelta(days=i) for i in range(3))

    def checked(bars, pick_index, horizon_sessions, costs, benchmark):
        with pytest.raises(ValueError, match="missing"):
            bars[pick_index]
        assert bars[pick_index + 1].session_date == calendar[1]
        assert bars[pick_index + horizon_sessions].session_date == calendar[2]
        return original(bars, pick_index, horizon_sessions, costs, benchmark)

    monkeypatch.setattr(replay, "forward_outcome", checked)
    result = replay.benchmark_proxy({"NEW": [row(1, "NEW"), row(2, "NEW")]}, calendar, 0, 2, COSTS)
    assert len(result.components) == 1
