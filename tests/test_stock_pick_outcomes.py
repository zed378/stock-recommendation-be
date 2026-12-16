"""Tests for pure stock-pick forward-outcome simulation (Task D2)."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from aidss.picks import outcomes as outcomes_module
from aidss.picks.outcomes import (
    IdxCosts,
    PickOutcome,
    SessionBar,
    equal_weight_benchmark,
    forward_outcome,
)

D = Decimal


def _bar(
    day_offset: int,
    *,
    open_: str,
    high: str,
    low: str,
    close: str,
    previous_close: str | None = None,
    volume: str = "100000",
) -> SessionBar:
    return SessionBar(
        session_date=date(2026, 1, 1) + timedelta(days=day_offset),
        open=D(open_),
        high=D(high),
        low=D(low),
        close=D(close),
        previous_close=None if previous_close is None else D(previous_close),
        volume=D(volume),
    )


def test_hand_computed_outcome_and_costs() -> None:
    # Pick on bar 0 (close 900, ignored for entry). Entry = bar 1 open (1000).
    # Exit = bar 3 close (1100) for horizon_sessions=3.
    # buy_fee = 0.15% (0.0015), sell_fee = 0.25% (0.0025).
    # net_return_pct = (1100 * 0.9975 / (1000 * 1.0015) - 1) * 100
    bars = [
        _bar(0, open_="890", high="910", low="880", close="900"),
        _bar(1, open_="1000", high="1020", low="990", close="1010", previous_close="900"),
        _bar(2, open_="1010", high="1050", low="1000", close="1040", previous_close="1010"),
        _bar(3, open_="1040", high="1110", low="1030", close="1100", previous_close="1040"),
    ]
    costs = IdxCosts(buy_fee_pct=D("0.15"), sell_fee_pct=D("0.25"))
    out = forward_outcome(bars, 0, horizon_sessions=3, costs=costs, benchmark_return_pct=D("2.0"))

    expected_net = (
        (D("1100") * (D(1) - D("0.0025"))) / (D("1000") * (D(1) + D("0.0015"))) - D(1)
    ) * D(100)
    assert isinstance(out, PickOutcome)
    assert out.horizon_sessions == 3
    assert out.entered is True
    assert out.entry_price == D("1000")
    assert out.exit_price == D("1100")
    assert out.net_return_pct == expected_net
    assert out.benchmark_return_pct == D("2.0")
    assert out.excess_return_pct == expected_net - D("2.0")


def test_entry_uses_next_open_not_pick_day_close() -> None:
    bars = [
        _bar(0, open_="1000", high="1000", low="1000", close="1000"),
        _bar(1, open_="1200", high="1250", low="1190", close="1200", previous_close="1000"),
    ]
    costs = IdxCosts(buy_fee_pct=D("0"), sell_fee_pct=D("0"))
    out = forward_outcome(bars, 0, horizon_sessions=1, costs=costs, benchmark_return_pct=None)
    assert out.entered is True
    assert out.entry_price == D("1200")
    assert out.exit_price == D("1200")
    assert out.net_return_pct == D("0")
    assert out.excess_return_pct is None


def test_incomplete_window_returns_none_never_partial() -> None:
    bars = [
        _bar(0, open_="1000", high="1010", low="990", close="1000"),
        _bar(1, open_="1020", high="1030", low="1010", close="1025", previous_close="1000"),
    ]
    costs = IdxCosts(buy_fee_pct=D("0.1"), sell_fee_pct=D("0.2"))

    no_entry = forward_outcome(
        bars, 1, horizon_sessions=1, costs=costs, benchmark_return_pct=D("1")
    )
    assert no_entry.entered is False
    assert no_entry.net_return_pct is None
    assert no_entry.exit_price is None

    no_exit = forward_outcome(bars, 0, horizon_sessions=7, costs=costs, benchmark_return_pct=D("1"))
    assert no_exit.entered is True
    assert no_exit.entry_price == D("1020")
    assert no_exit.exit_price is None
    assert no_exit.net_return_pct is None
    assert no_exit.excess_return_pct is None


def test_locked_at_ara_blocks_entry() -> None:
    # previous_close=1000 -> auto_reject_band ceiling = 1250 (+25%).
    # Next open=1250, high=1250, low=1250 -> locked at ARA.
    bars = [
        _bar(0, open_="990", high="1010", low="980", close="1000"),
        _bar(1, open_="1250", high="1250", low="1250", close="1250", previous_close="1000"),
        _bar(2, open_="1250", high="1300", low="1240", close="1280", previous_close="1250"),
    ]
    costs = IdxCosts(buy_fee_pct=D("0"), sell_fee_pct=D("0"))
    out = forward_outcome(bars, 0, horizon_sessions=2, costs=costs, benchmark_return_pct=D("0"))
    assert out.entered is False
    assert out.reason == "locked_at_ara"
    assert out.net_return_pct is None


def test_zero_volume_entry_blocks_entry_and_exit_stays_unresolved() -> None:
    costs = IdxCosts(buy_fee_pct=D("0"), sell_fee_pct=D("0"))
    zero_entry = [
        _bar(0, open_="1000", high="1010", low="990", close="1000"),
        _bar(1, open_="1000", high="1000", low="1000", close="1000", volume="0"),
    ]
    out1 = forward_outcome(zero_entry, 0, 1, costs, None)
    assert out1.entered is False
    assert out1.reason == "no_volume"
    assert out1.entry_price is None
    assert out1.exit_price is None
    assert out1.net_return_pct is None
    assert out1.excess_return_pct is None

    zero_exit = [
        _bar(0, open_="1000", high="1010", low="990", close="1000"),
        _bar(1, open_="1010", high="1020", low="1000", close="1015", volume="5000"),
        _bar(2, open_="1015", high="1015", low="1015", close="1015", volume="0"),
    ]
    out2 = forward_outcome(zero_exit, 0, 2, costs, D("2.5"))
    assert out2.entered is True
    assert out2.reason == "exit_suspended"
    assert out2.entry_price == D("1010")
    assert out2.exit_price is None
    assert out2.net_return_pct is None
    assert out2.excess_return_pct is None
    assert out2.benchmark_return_pct == D("2.5")


def test_no_lookahead_past_exit_horizon_and_equal_weight_benchmark() -> None:
    bars_clean = [
        _bar(0, open_="1000", high="1010", low="990", close="1000"),
        _bar(1, open_="1000", high="1020", low="990", close="1010", previous_close="1000"),
        _bar(2, open_="1010", high="1060", low="1005", close="1050", previous_close="1010"),
    ]
    bars_with_absurd_future = bars_clean + [
        _bar(3, open_="9999999", high="9999999", low="1", close="9999999", volume="0"),
        _bar(4, open_="1", high="1", low="1", close="1", volume="0"),
    ]
    costs = IdxCosts(buy_fee_pct=D("0.1"), sell_fee_pct=D("0.2"))
    o1 = forward_outcome(bars_clean, 0, 2, costs, D("1.5"))
    o2 = forward_outcome(bars_with_absurd_future, 0, 2, costs, D("1.5"))
    assert o1 == o2

    assert equal_weight_benchmark([]) is None
    assert equal_weight_benchmark([D("1.0"), D("3.0"), D("-1.0")]) == D("1.0")


def test_summarize_outcomes_counts_and_exact_decimal_statistics() -> None:
    outcomes = [
        PickOutcome(7, False, "no_volume", None, None, None, None, None),
        PickOutcome(7, False, "no_volume", None, None, None, None, None),
        PickOutcome(7, False, "locked_at_ara", None, None, None, None, None),
        PickOutcome(7, True, "ok", D("100"), D("110"), D("10"), D("2"), D("8")),
        PickOutcome(7, True, "ok", D("100"), D("96"), D("-4"), D("2"), D("-6")),
        PickOutcome(7, True, "ok", D("100"), D("100"), D("0"), None, None),
        PickOutcome(7, True, "ok", D("100"), D("102"), D("2"), None, None),
        PickOutcome(7, True, "awaiting_exit", D("100"), None, None, None, None),
        PickOutcome(7, True, "exit_suspended", D("100"), None, None, D("2"), None),
        PickOutcome(7, True, "exit_suspended", D("100"), None, None, None, None),
        PickOutcome(7, True, "exit_suspended", D("100"), None, None, None, None),
    ]

    assert outcomes_module.summarize_outcomes(outcomes) == outcomes_module.OutcomeTally(
        picks=11,
        not_entered={"no_volume": 2, "locked_at_ara": 1},
        resolved=4,
        unresolved={"awaiting_exit": 1, "exit_suspended": 3},
        unresolved_share=D("0.5"),
        mean_net_return_pct=D("2"),
        mean_excess_return_pct=D("1"),
        win_share=D("0.5"),
    )


def test_summarize_outcomes_empty() -> None:
    assert outcomes_module.summarize_outcomes([]) == outcomes_module.OutcomeTally(
        picks=0,
        not_entered={},
        resolved=0,
        unresolved={},
        unresolved_share=None,
        mean_net_return_pct=None,
        mean_excess_return_pct=None,
        win_share=None,
    )


def test_summarize_outcomes_nothing_resolved() -> None:
    outcomes = [
        PickOutcome(7, False, "awaiting_entry", None, None, None, None, None),
        PickOutcome(7, True, "awaiting_exit", D("100"), None, None, None, None),
        PickOutcome(7, True, "exit_suspended", D("100"), None, None, None, None),
    ]
    assert outcomes_module.summarize_outcomes(outcomes) == outcomes_module.OutcomeTally(
        picks=3,
        not_entered={"awaiting_entry": 1},
        resolved=0,
        unresolved={"awaiting_exit": 1, "exit_suspended": 1},
        unresolved_share=D("1"),
        mean_net_return_pct=None,
        mean_excess_return_pct=None,
        win_share=None,
    )


def test_summarize_outcomes_nothing_entered() -> None:
    outcomes = [PickOutcome(7, False, "no_volume", None, None, None, None, None)]
    assert outcomes_module.summarize_outcomes(outcomes) == outcomes_module.OutcomeTally(
        picks=1,
        not_entered={"no_volume": 1},
        resolved=0,
        unresolved={},
        unresolved_share=None,
        mean_net_return_pct=None,
        mean_excess_return_pct=None,
        win_share=None,
    )


def test_summarize_outcomes_means_ignore_absurd_unresolved_row() -> None:
    outcomes = [PickOutcome(7, True, "ok", D("100"), D("110"), D("10"), None, None)]
    before = outcomes_module.summarize_outcomes(outcomes)
    outcomes.append(
        PickOutcome(
            7,
            True,
            "exit_suspended",
            D("999999999"),
            None,
            None,
            D("-999999999"),
            D("999999999"),
        )
    )
    after = outcomes_module.summarize_outcomes(outcomes)

    assert after.picks == before.picks + 1
    assert after.unresolved == {"exit_suspended": 1}
    assert before.unresolved_share == D("0")
    assert after.unresolved_share == D("0.5")
    assert after.not_entered == before.not_entered == {}
    assert after.resolved == before.resolved == 1
    assert after.mean_net_return_pct == before.mean_net_return_pct == D("10")
    assert after.mean_excess_return_pct == before.mean_excess_return_pct is None
    assert after.win_share == before.win_share == D("1")
