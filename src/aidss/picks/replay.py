"""Point-in-time observations and calendar-aligned simulations, without I/O."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import date
from decimal import Decimal
from typing import Protocol, overload

from aidss.collectors.trading_summary import candles_from_summaries
from aidss.picks.guard import GuardResult, check_prefix, check_window, usable_decimal
from aidss.picks.outcomes import (
    IdxCosts,
    PickOutcome,
    SessionBar,
    equal_weight_benchmark,
    forward_outcome,
)
from aidss.screener.criteria import CRITERIA_BY_HORIZON, Horizon
from aidss.screener.engine import MIN_BARS, horizon_scores


class Summary(Protocol):
    ticker: str
    session_date: date
    open_price: Decimal | None
    high: Decimal | None
    low: Decimal | None
    close: Decimal | None
    previous_close: Decimal | None
    volume: Decimal | None


@dataclass(frozen=True, slots=True)
class Completeness:
    complete: bool
    reason: str
    threshold: Decimal | None


def session_completeness(row_count: int, prior_counts: Sequence[int], pct: Decimal) -> Completeness:
    """Prior counts are chronological stored sessions, excluding the target session."""
    if not usable_decimal(pct) or not 0 < pct <= 100:
        raise ValueError("pct must be a finite percentage in (0, 100]")
    if row_count < 0 or any(count < 0 for count in prior_counts):
        raise ValueError("row counts must be nonnegative")
    if len(prior_counts) < 20:
        return Completeness(False, "insufficient_prior_sessions", None)
    ordered = sorted(prior_counts[-20:])
    median = (Decimal(ordered[9]) + Decimal(ordered[10])) / 2
    threshold = pct / 100 * median
    complete = Decimal(row_count) >= threshold
    return Completeness(complete, "ok" if complete else "incomplete_session", threshold)


def select_prefix(
    summaries: Mapping[str, Sequence[Summary]], session_date: date
) -> dict[str, tuple[Summary, ...]]:
    return {
        ticker: tuple(row for row in rows if row.session_date <= session_date)
        for ticker, rows in summaries.items()
    }


@dataclass(frozen=True, slots=True)
class Observation:
    ticker: str
    session_date: date
    horizon: Horizon
    met: tuple[str, ...]
    unmet: tuple[str, ...]
    unevaluable: tuple[str, ...]
    weights: tuple[tuple[str, Decimal], ...]
    score: Decimal | None
    reachable_ceiling: Decimal | None
    ratio: Decimal | None
    reason: str
    quality: GuardResult


def build_observations(
    summaries: Mapping[str, Sequence[Summary]], session_date: date
) -> tuple[Observation, ...]:
    observations = []
    for ticker, prefix in sorted(select_prefix(summaries, session_date).items()):
        current = next((row for row in reversed(prefix) if row.session_date == session_date), None)
        if current is None or not usable_decimal(current.volume) or current.volume <= 0:
            continue
        quality = check_prefix(prefix, session_date)
        candles = candles_from_summaries(list(prefix))
        scores = horizon_scores(candles) if len(candles) >= MIN_BARS else {}
        for horizon, criteria in CRITERIA_BY_HORIZON.items():
            stored = scores.get(horizon.value)
            reason = "ok"
            score = reachable = ratio = None
            if not isinstance(stored, dict):
                met_keys = []
                blind = {c.key for c in criteria}
                reason = "insufficient_history" if len(candles) < MIN_BARS else "scores_unavailable"
            else:
                met_keys = stored.get("met", [])
                blind = set(stored.get("unevaluable", []))
                by_key = {c.key: c for c in criteria}
                met = [by_key[key] for key in met_keys if key in by_key]
                # Preserve screen_stored's weight sums before freezing their Decimal forms.
                score = Decimal(str(sum(c.weight for c in met)))
                reachable = Decimal(str(sum(c.weight for c in criteria if c.key not in blind)))
                if reachable:
                    ratio = score / reachable
                else:
                    reason = "zero_ceiling"
            observations.append(
                Observation(
                    ticker,
                    session_date,
                    horizon,
                    tuple(key for key in met_keys if key in {c.key for c in criteria}),
                    tuple(c.key for c in criteria if c.key not in met_keys and c.key not in blind),
                    tuple(sorted(blind)),
                    tuple((c.key, Decimal(str(c.weight))) for c in criteria),
                    score,
                    reachable,
                    ratio,
                    reason,
                    quality,
                )
            )
    return tuple(observations)


def assign_band(ratio: Decimal | None, bands: Sequence[tuple[Decimal, Decimal]]) -> int | None:
    if not bands or bands[0][0] != 0 or bands[-1][1] != 1:
        raise ValueError("bands must cover [0, 1]")
    for i, (lower, upper) in enumerate(bands):
        if not usable_decimal(lower) or not usable_decimal(upper) or lower >= upper:
            raise ValueError("band boundaries must be finite and increasing")
        if i and lower != bands[i - 1][1]:
            raise ValueError("bands must be contiguous")
    if ratio is None:
        return None
    if not usable_decimal(ratio) or not 0 <= ratio <= 1:
        raise ValueError("ratio must be in [0, 1]")
    for i, (lower, upper) in enumerate(bands):
        if lower <= ratio < upper or (i == len(bands) - 1 and ratio == upper):
            return i
    raise ValueError("ratio is outside the configured bands")


def rank_observations(
    observations: Sequence[Observation], top_n: int
) -> dict[Horizon, tuple[Observation, ...]]:
    if top_n < 1:
        raise ValueError("top_n must be positive")
    return {
        horizon: tuple(
            sorted(
                (o for o in observations if o.horizon == horizon and o.ratio is not None),
                key=lambda o: (-o.ratio, o.ticker),
            )[:top_n]
        )
        for horizon in CRITERIA_BY_HORIZON
    }


@dataclass(frozen=True, slots=True)
class CalendarBars:
    bars: tuple[SessionBar | None, ...]
    issues: tuple[str | None, ...]


class _CalendarSequence(Sequence[SessionBar]):
    """Expose authentic bars at calendar indices; missing evidence cannot be read."""

    def __init__(self, bars: Sequence[SessionBar | None]):
        self.bars = bars

    def __len__(self) -> int:
        return len(self.bars)

    @overload
    def __getitem__(self, index: int) -> SessionBar: ...

    @overload
    def __getitem__(self, index: slice) -> Sequence[SessionBar]: ...

    def __getitem__(self, index: int | slice) -> SessionBar | Sequence[SessionBar]:
        if isinstance(index, slice):
            return tuple(self[i] for i in range(*index.indices(len(self))))
        bar = self.bars[index]
        if bar is None:
            raise ValueError("missing session bar")
        return bar


def _raw_issue(row: Summary) -> str | None:
    values = (row.open_price, row.high, row.low, row.close, row.volume)
    if not all(usable_decimal(value) for value in values):
        return "missing_input"
    if row.volume < 0 or row.close <= 0:
        return "invalid_ohlc"
    if row.volume > 0 and (
        row.low <= 0
        or row.high < row.low
        or not row.low <= row.close <= row.high
        or (row.open_price > 0 and not row.low <= row.open_price <= row.high)
    ):
        return "invalid_ohlc"
    return None


def align_session_bars(rows: Sequence[Summary], calendar: Sequence[date]) -> CalendarBars:
    if any(a >= b for a, b in zip(calendar, calendar[1:], strict=False)):
        raise ValueError("calendar must be strictly increasing")
    by_date = {row.session_date: row for row in rows}
    if len(by_date) != len(rows):
        raise ValueError("duplicate issuer session")
    bars = []
    issues = []
    for session_date in calendar:
        row = by_date.get(session_date)
        issue = "missing_row" if row is None else _raw_issue(row)
        issues.append(issue)
        bars.append(
            None
            if issue
            else SessionBar(
                session_date,
                row.open_price,
                row.high,
                row.low,
                row.close,
                row.previous_close if usable_decimal(row.previous_close) else None,
                row.volume,
            )
        )
    return CalendarBars(tuple(bars), tuple(issues))


@dataclass(frozen=True, slots=True)
class AdaptedOutcome:
    outcome: PickOutcome | None
    reason: str
    quality: GuardResult


def adapt_outcome(
    rows: Sequence[Summary],
    calendar: Sequence[date],
    pick_index: int,
    horizon_sessions: int,
    costs: IdxCosts,
    benchmark_return_pct: Decimal | None,
) -> AdaptedOutcome:
    if not 0 <= pick_index < len(calendar) or horizon_sessions < 1:
        raise ValueError("invalid pick index or horizon")
    exit_index = pick_index + horizon_sessions
    dates = calendar[pick_index : exit_index + 1]
    # Never validate later raw records: they cannot affect this measurement.
    raw = [row for row in rows if dates[0] <= row.session_date <= dates[-1]]
    aligned = align_session_bars(raw, dates)
    quality = check_window(raw, dates[1], dates[-1]) if len(dates) > 1 else GuardResult(0, 0, 0)
    if aligned.bars[0] is None:
        return AdaptedOutcome(None, aligned.issues[0], quality)
    if len(dates) > 1 and aligned.bars[1] is None:
        reason = "missing_entry_data" if aligned.issues[1] == "missing_row" else aligned.issues[1]
        return AdaptedOutcome(None, reason, quality)
    entry_bars = _CalendarSequence(aligned.bars[:2])
    initial = forward_outcome(entry_bars, 0, horizon_sessions, costs, benchmark_return_pct)
    if not initial.entered:
        return AdaptedOutcome(initial, initial.reason, quality)
    if len(dates) <= horizon_sessions:
        return AdaptedOutcome(initial, "awaiting_exit", quality)
    if any(issue is not None for issue in aligned.issues[2:]):
        issue = aligned.issues[-1]
        reason = "missing_exit_data" if issue == "missing_row" else issue or "missing_window_data"
        unresolved = replace(
            initial,
            reason="awaiting_exit",
            exit_price=None,
            net_return_pct=None,
            excess_return_pct=None,
        )
        return AdaptedOutcome(unresolved, reason, quality)
    outcome = forward_outcome(
        _CalendarSequence(aligned.bars), 0, horizon_sessions, costs, benchmark_return_pct
    )
    if not quality.clean:
        outcome = replace(outcome, net_return_pct=None, excess_return_pct=None)
        return AdaptedOutcome(outcome, quality.reason, quality)
    return AdaptedOutcome(outcome, outcome.reason, quality)


@dataclass(frozen=True, slots=True)
class BenchmarkProxy:
    label: str
    return_pct: Decimal | None
    eligible: int
    components: tuple[tuple[str, Decimal], ...]
    exclusions: tuple[tuple[str, int], ...]


def benchmark_proxy(
    summaries: Mapping[str, Sequence[Summary]],
    calendar: Sequence[date],
    pick_index: int,
    horizon_sessions: int,
    costs: IdxCosts,
) -> BenchmarkProxy:
    if not 0 <= pick_index < len(calendar) or horizon_sessions < 1:
        raise ValueError("invalid pick index or horizon")
    components = []
    exclusions: dict[str, int] = {}
    eligible = 0
    exit_index = pick_index + horizon_sessions
    if exit_index < len(calendar):
        entry_date, exit_date = calendar[pick_index + 1], calendar[exit_index]
        for ticker, rows in sorted(summaries.items()):
            endpoints = {
                r.session_date: r for r in rows if r.session_date in (entry_date, exit_date)
            }
            if not all(
                d in endpoints and usable_decimal(endpoints[d].volume) and endpoints[d].volume > 0
                for d in (entry_date, exit_date)
            ):
                continue
            eligible += 1
            # Benchmark eligibility needs endpoint records, not a pick-day listing or bar.
            window_dates = calendar[pick_index + 1 : exit_index + 1]
            raw = [r for r in rows if entry_date <= r.session_date <= exit_date]
            aligned = align_session_bars(raw, window_dates)
            quality = check_window(raw, entry_date, exit_date)
            reason = next((issue for issue in aligned.issues if issue), None)
            if reason is None:
                if not quality.clean:
                    reason = quality.reason
                else:
                    # A verified entry reference makes the absent pick-day bar unreachable.
                    bars = _CalendarSequence((None,) + aligned.bars)
                    outcome = forward_outcome(bars, 0, horizon_sessions, costs, None)
                    if not outcome.entered:
                        reason = outcome.reason
                    else:
                        components.append((ticker, outcome.net_return_pct))
            if reason:
                exclusions[reason] = exclusions.get(reason, 0) + 1
    return BenchmarkProxy(
        "Equal-weight public-records proxy, net of stated costs",
        equal_weight_benchmark([value for _, value in components]),
        eligible,
        tuple(components),
        tuple(sorted(exclusions.items())),
    )
