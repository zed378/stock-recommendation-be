"""Pure forward-outcome simulation for IDX stock picks (no DB, no I/O)."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal

from aidss.market.idx_rules import auto_reject_band

ZERO = Decimal(0)
ONE = Decimal(1)
HUNDRED = Decimal(100)


@dataclass(frozen=True, slots=True)
class SessionBar:
    session_date: date
    open: Decimal
    high: Decimal
    low: Decimal
    close: Decimal
    previous_close: Decimal | None
    volume: Decimal


@dataclass(frozen=True, slots=True)
class IdxCosts:
    """Explicit transaction costs as percentages of traded value (no defaults)."""

    buy_fee_pct: Decimal
    sell_fee_pct: Decimal


@dataclass(frozen=True, slots=True)
class PickOutcome:
    horizon_sessions: int
    entered: bool
    reason: str
    entry_price: Decimal | None
    exit_price: Decimal | None
    net_return_pct: Decimal | None
    benchmark_return_pct: Decimal | None
    excess_return_pct: Decimal | None


@dataclass(frozen=True, slots=True)
class OutcomeTally:
    picks: int
    not_entered: dict[str, int]
    resolved: int
    unresolved: dict[str, int]
    unresolved_share: Decimal | None
    mean_net_return_pct: Decimal | None
    mean_excess_return_pct: Decimal | None
    win_share: Decimal | None


def summarize_outcomes(outcomes: Sequence[PickOutcome]) -> OutcomeTally:
    not_entered: dict[str, int] = {}
    unresolved: dict[str, int] = {}
    net_returns: list[Decimal] = []
    excess_returns: list[Decimal] = []
    for outcome in outcomes:
        if not outcome.entered:
            not_entered[outcome.reason] = not_entered.get(outcome.reason, 0) + 1
        elif outcome.net_return_pct is None:
            unresolved[outcome.reason] = unresolved.get(outcome.reason, 0) + 1
        else:
            net_returns.append(outcome.net_return_pct)
            if outcome.excess_return_pct is not None:
                excess_returns.append(outcome.excess_return_pct)

    resolved = len(net_returns)
    unresolved_total = sum(unresolved.values())
    entered_total = resolved + unresolved_total
    return OutcomeTally(
        picks=len(outcomes),
        not_entered=not_entered,
        resolved=resolved,
        unresolved=unresolved,
        unresolved_share=(
            Decimal(unresolved_total) / Decimal(entered_total) if entered_total else None
        ),
        mean_net_return_pct=equal_weight_benchmark(net_returns),
        mean_excess_return_pct=equal_weight_benchmark(excess_returns),
        win_share=(
            Decimal(sum(value > ZERO for value in net_returns)) / Decimal(resolved)
            if resolved
            else None
        ),
    )


def equal_weight_benchmark(returns_pct: Sequence[Decimal]) -> Decimal | None:
    """Mean of issuer returns over the same window, or None when empty."""
    if not returns_pct:
        return None
    return sum(returns_pct, ZERO) / Decimal(len(returns_pct))


def forward_outcome(
    bars: Sequence[SessionBar],
    pick_index: int,
    horizon_sessions: int,
    costs: IdxCosts,
    benchmark_return_pct: Decimal | None,
) -> PickOutcome:
    """Simulate entering at the next session's open and exiting at `pick_index + horizon_sessions`.

    Reads only `bars[:pick_index + horizon_sessions + 1]` (never looks ahead past the exit bar).
    """
    if horizon_sessions < 1:
        raise ValueError("horizon_sessions must be at least 1")
    if pick_index < 0 or pick_index >= len(bars):
        raise ValueError("pick_index out of range")

    if pick_index + 1 >= len(bars):
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=False,
            reason="awaiting_entry",
            entry_price=None,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    entry_bar = bars[pick_index + 1]
    if entry_bar.volume <= ZERO:
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=False,
            reason="no_volume",
            entry_price=None,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    ref_close = (
        entry_bar.previous_close if entry_bar.previous_close is not None else bars[pick_index].close
    )
    band = auto_reject_band(ref_close)
    if (
        band is not None
        and entry_bar.open == band.ceiling
        and entry_bar.high == entry_bar.low == entry_bar.open
    ):
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=False,
            reason="locked_at_ara",
            entry_price=None,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    if entry_bar.open <= ZERO:
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=False,
            reason="invalid_entry_price",
            entry_price=None,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    entry_price = entry_bar.open
    exit_index = pick_index + horizon_sessions
    if exit_index >= len(bars):
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=True,
            reason="awaiting_exit",
            entry_price=entry_price,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    exit_bar = bars[exit_index]
    if exit_bar.volume <= ZERO:
        return PickOutcome(
            horizon_sessions=horizon_sessions,
            entered=True,
            reason="exit_suspended",
            entry_price=entry_price,
            exit_price=None,
            net_return_pct=None,
            benchmark_return_pct=benchmark_return_pct,
            excess_return_pct=None,
        )

    exit_price = exit_bar.close
    buy_fee = costs.buy_fee_pct / HUNDRED
    sell_fee = costs.sell_fee_pct / HUNDRED
    net_return_pct = (
        (exit_price * (ONE - sell_fee)) / (entry_price * (ONE + buy_fee)) - ONE
    ) * HUNDRED
    excess = None if benchmark_return_pct is None else net_return_pct - benchmark_return_pct
    return PickOutcome(
        horizon_sessions=horizon_sessions,
        entered=True,
        reason="ok",
        entry_price=entry_price,
        exit_price=exit_price,
        net_return_pct=net_return_pct,
        benchmark_return_pct=benchmark_return_pct,
        excess_return_pct=excess,
    )
