"""Read-only market overview over stored IDX end-of-session trading summaries.

Every aggregate is computed deterministically in ``Decimal`` from
``daily_trading_summaries`` plus sector metadata from ``assets`` (with
``issuers`` as fallback for listed companies that have not been registered as
an ``Asset``).

Three choices shape the module:

  * **Missing or zero-as-missing values are excluded and counted.** On IDX,
    untraded issuers still get a row with zero volume and a carried-forward
    close, and some traded rows report zero for close, previous close, or
    value. Treating those zeroes as real observations inflates "unchanged" and
    drags averages towards zero, so each metric excludes unusable rows and
    reports the exact count and reason.
  * **Completeness reuses ``aidss.picks.replay.session_completeness``.** A
    session is labelled ``incomplete_session`` when its stored row count is
    below 90% of the median of the previous 20 stored sessions. When fewer than
    20 prior sessions exist, ``is_incomplete`` stays ``None`` rather than
    claiming completeness either way.
  * **Descriptive observations only.** No index (no IHSG series exists here),
    no real-time claim, and no regime label.
"""

from __future__ import annotations

from collections import Counter, defaultdict
from collections.abc import Sequence
from dataclasses import dataclass, field
from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Protocol

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from aidss.db.models import Asset, DailyTradingSummary, Issuer
from aidss.picks.guard import usable_decimal
from aidss.picks.replay import session_completeness

DEFAULT_EXCHANGE = "IDX"
PRIOR_WINDOW = 20
COMPLETENESS_PCT = Decimal("90")
DEFAULT_MOVERS_LIMIT = 10

ZERO = Decimal(0)
TWO = Decimal(2)
HUNDRED = Decimal(100)
PCT_SCALE = Decimal("0.01")

BASE_CAVEAT = (
    "End-of-session aggregates computed from stored exchange trading summaries "
    "(daily_trading_summaries). Figures are descriptive observations for the "
    "stated session date, not an index, not real-time quotes, and not "
    "investment advice. Rows with missing or zero-as-missing fields are "
    "excluded and counted rather than treated as zero. Stored prices are "
    "unadjusted for corporate actions."
)


class SummaryRecord(Protocol):
    ticker: str
    session_date: date
    close: Decimal | None
    previous_close: Decimal | None
    volume: Decimal | None
    value: Decimal | None


@dataclass(frozen=True, slots=True)
class TickerMeta:
    name: str | None = None
    sector: str | None = None


@dataclass(frozen=True, slots=True)
class OverviewCoverage:
    total_rows: int
    covered: int
    excluded: int
    excluded_reasons: dict[str, int] = field(default_factory=dict)


@dataclass(frozen=True, slots=True)
class SessionCompleteness:
    row_count: int
    prior_sessions_available: int
    prior_window: int
    threshold_pct: Decimal
    prior_median_row_count: Decimal | None
    threshold_row_count: Decimal | None
    is_incomplete: bool | None
    status: str


@dataclass(frozen=True, slots=True)
class MarketBreadth:
    advancers: int | None
    decliners: int | None
    unchanged: int | None
    advancers_pct: Decimal | None
    decliners_pct: Decimal | None
    unchanged_pct: Decimal | None
    coverage: OverviewCoverage


@dataclass(frozen=True, slots=True)
class MarketTotals:
    total_value: Decimal | None
    value_coverage: OverviewCoverage
    total_volume: Decimal | None
    volume_coverage: OverviewCoverage


@dataclass(frozen=True, slots=True)
class MarketMover:
    ticker: str
    name: str | None
    sector: str | None
    close: Decimal | None
    previous_close: Decimal | None
    change: Decimal | None
    change_pct: Decimal | None
    volume: Decimal | None
    value: Decimal | None


@dataclass(frozen=True, slots=True)
class MarketMovers:
    limit: int
    gainers: list[MarketMover]
    losers: list[MarketMover]
    price_change_coverage: OverviewCoverage
    by_value: list[MarketMover]
    value_coverage: OverviewCoverage
    by_volume: list[MarketMover]
    volume_coverage: OverviewCoverage


@dataclass(frozen=True, slots=True)
class SectorPerformanceItem:
    sector: str
    issuers_covered: int
    advancers: int
    decliners: int
    unchanged: int
    equal_weight_change_pct: Decimal
    median_change_pct: Decimal
    total_value: Decimal | None
    value_covered: int
    value_excluded: int
    total_volume: Decimal | None
    volume_covered: int


@dataclass(frozen=True, slots=True)
class SectorPerformance:
    sectors: list[SectorPerformanceItem]
    coverage: OverviewCoverage


@dataclass(frozen=True, slots=True)
class MarketOverview:
    session_date: date | None
    source: str
    sector_source: str
    completeness: SessionCompleteness
    coverage: OverviewCoverage
    breadth: MarketBreadth
    totals: MarketTotals
    top_movers: MarketMovers
    sector_performance: SectorPerformance
    caveat: str


@dataclass(frozen=True, slots=True)
class _EvaluatedRow:
    ticker: str
    name: str | None
    sector: str | None
    close: Decimal | None
    previous_close: Decimal | None
    change: Decimal | None
    change_pct: Decimal | None
    volume: Decimal | None
    value: Decimal | None
    price_exclusion: str | None
    value_exclusion: str | None
    volume_exclusion: str | None


def _clean_text(value: str | None) -> str | None:
    if value is None:
        return None
    stripped = value.strip()
    return stripped or None


def _positive_decimal(value: Decimal | None) -> Decimal | None:
    if not usable_decimal(value) or value is None or value <= ZERO:
        return None
    return value


def _round_pct(value: Decimal) -> Decimal:
    rounded = value.quantize(PCT_SCALE, rounding=ROUND_HALF_UP)
    # Avoid emitting "-0.00" when a tiny negative move rounds to zero.
    return ZERO.quantize(PCT_SCALE) if rounded == ZERO else rounded


def _median(values: Sequence[Decimal]) -> Decimal:
    ordered = sorted(values)
    mid = len(ordered) // 2
    if len(ordered) % 2 == 1:
        return ordered[mid]
    return (ordered[mid - 1] + ordered[mid]) / TWO


def _coverage(total_rows: int, covered: int, reasons: Counter[str]) -> OverviewCoverage:
    excluded = total_rows - covered
    return OverviewCoverage(
        total_rows=total_rows,
        covered=covered,
        excluded=excluded,
        excluded_reasons=dict(sorted(reasons.items())),
    )


def _completeness(row_count: int, prior_counts: Sequence[int]) -> SessionCompleteness:
    prior_available = len(prior_counts)
    if row_count == 0:
        return SessionCompleteness(
            row_count=0,
            prior_sessions_available=prior_available,
            prior_window=PRIOR_WINDOW,
            threshold_pct=COMPLETENESS_PCT,
            prior_median_row_count=None,
            threshold_row_count=None,
            is_incomplete=None,
            status="no_data",
        )

    result = session_completeness(row_count, prior_counts, COMPLETENESS_PCT)
    if result.reason == "insufficient_prior_sessions":
        return SessionCompleteness(
            row_count=row_count,
            prior_sessions_available=prior_available,
            prior_window=PRIOR_WINDOW,
            threshold_pct=COMPLETENESS_PCT,
            prior_median_row_count=None,
            threshold_row_count=None,
            is_incomplete=None,
            status="insufficient_prior_sessions",
        )

    # Compute the median directly so repeating fractions never appear from
    # dividing `result.threshold` back by 0.90.
    ordered = sorted(prior_counts[-PRIOR_WINDOW:])
    prior_median = (Decimal(ordered[9]) + Decimal(ordered[10])) / TWO
    return SessionCompleteness(
        row_count=row_count,
        prior_sessions_available=prior_available,
        prior_window=PRIOR_WINDOW,
        threshold_pct=COMPLETENESS_PCT,
        prior_median_row_count=prior_median,
        threshold_row_count=result.threshold,
        is_incomplete=not result.complete,
        status="complete" if result.complete else "incomplete_session",
    )


def _evaluate_row(row: SummaryRecord, meta: TickerMeta | None) -> _EvaluatedRow:
    ticker = row.ticker.strip().upper()
    volume_raw = row.volume
    if not usable_decimal(volume_raw) or volume_raw is None or volume_raw < ZERO:
        volume_val: Decimal | None = None
        volume_exclusion: str | None = "missing_volume"
    elif volume_raw == ZERO:
        volume_val = None
        volume_exclusion = "zero_volume"
    else:
        volume_val = volume_raw
        volume_exclusion = None

    close_val = _positive_decimal(row.close)
    prev_close_val = _positive_decimal(row.previous_close)
    value_val = _positive_decimal(row.value)

    if volume_exclusion is not None:
        value_exclusion: str | None = volume_exclusion
        price_exclusion: str | None = volume_exclusion
    else:
        value_exclusion = "missing_value" if value_val is None else None
        if close_val is None:
            price_exclusion = "missing_close"
        elif prev_close_val is None:
            price_exclusion = "missing_previous_close"
        else:
            price_exclusion = None

    change: Decimal | None = None
    change_pct: Decimal | None = None
    if price_exclusion is None and close_val is not None and prev_close_val is not None:
        change = close_val - prev_close_val
        change_pct = (change / prev_close_val) * HUNDRED

    return _EvaluatedRow(
        ticker=ticker,
        name=_clean_text(meta.name) if meta else None,
        sector=_clean_text(meta.sector) if meta else None,
        close=close_val,
        previous_close=prev_close_val,
        change=change,
        change_pct=change_pct,
        volume=volume_val,
        value=value_val,
        price_exclusion=price_exclusion,
        value_exclusion=value_exclusion,
        volume_exclusion=volume_exclusion,
    )


def _to_mover(entry: _EvaluatedRow) -> MarketMover:
    return MarketMover(
        ticker=entry.ticker,
        name=entry.name,
        sector=entry.sector,
        close=entry.close,
        previous_close=entry.previous_close,
        change=entry.change,
        change_pct=_round_pct(entry.change_pct) if entry.change_pct is not None else None,
        volume=entry.volume,
        value=entry.value,
    )


def _build_caveat(session_date: date | None, completeness: SessionCompleteness) -> str:
    parts = [BASE_CAVEAT]
    if session_date is None:
        parts.append("No stored exchange trading summaries are available.")
    elif completeness.status == "no_data":
        parts.append(
            f"No stored exchange trading summaries were found for {session_date.isoformat()}."
        )
    elif completeness.status == "incomplete_session":
        parts.append(
            "This session appears incomplete: stored row count is below 90% of the "
            "median of the previous 20 stored sessions."
        )
    elif completeness.status == "insufficient_prior_sessions":
        parts.append(
            "Session completeness could not be checked because fewer than 20 prior "
            "stored sessions exist."
        )
    return " ".join(parts)


def compute_market_overview(
    session_date: date | None,
    rows: Sequence[SummaryRecord],
    *,
    metadata: dict[str, TickerMeta] | None = None,
    prior_counts: Sequence[int] = (),
    movers_limit: int = DEFAULT_MOVERS_LIMIT,
) -> MarketOverview:
    """Aggregate one session's summary rows into a self-describing overview."""
    meta_by_ticker = metadata or {}
    total_rows = len(rows)
    completeness = _completeness(total_rows, prior_counts)

    price_reasons: Counter[str] = Counter()
    value_reasons: Counter[str] = Counter()
    volume_reasons: Counter[str] = Counter()
    sector_reasons: Counter[str] = Counter()

    price_rows: list[_EvaluatedRow] = []
    value_rows: list[_EvaluatedRow] = []
    volume_rows: list[_EvaluatedRow] = []
    by_sector: dict[str, list[_EvaluatedRow]] = defaultdict(list)

    for row in rows:
        ticker = row.ticker.strip().upper()
        evaluated = _evaluate_row(row, meta_by_ticker.get(ticker))

        if evaluated.volume_exclusion is not None:
            volume_reasons[evaluated.volume_exclusion] += 1
        else:
            volume_rows.append(evaluated)

        if evaluated.value_exclusion is not None:
            value_reasons[evaluated.value_exclusion] += 1
        else:
            value_rows.append(evaluated)

        if evaluated.price_exclusion is not None:
            price_reasons[evaluated.price_exclusion] += 1
            sector_reasons[evaluated.price_exclusion] += 1
        else:
            price_rows.append(evaluated)
            if evaluated.sector is None:
                sector_reasons["missing_sector"] += 1
            else:
                by_sector[evaluated.sector].append(evaluated)

    price_coverage = _coverage(total_rows, len(price_rows), price_reasons)
    value_coverage = _coverage(total_rows, len(value_rows), value_reasons)
    volume_coverage = _coverage(total_rows, len(volume_rows), volume_reasons)
    sector_covered = sum(len(items) for items in by_sector.values())
    sector_coverage = _coverage(total_rows, sector_covered, sector_reasons)

    if price_rows:
        advancers = sum(1 for r in price_rows if r.change is not None and r.change > ZERO)
        decliners = sum(1 for r in price_rows if r.change is not None and r.change < ZERO)
        unchanged = sum(1 for r in price_rows if r.change is not None and r.change == ZERO)
        denom = Decimal(len(price_rows))
        breadth = MarketBreadth(
            advancers=advancers,
            decliners=decliners,
            unchanged=unchanged,
            advancers_pct=_round_pct(Decimal(advancers) / denom * HUNDRED),
            decliners_pct=_round_pct(Decimal(decliners) / denom * HUNDRED),
            unchanged_pct=_round_pct(Decimal(unchanged) / denom * HUNDRED),
            coverage=price_coverage,
        )
    else:
        breadth = MarketBreadth(
            advancers=None,
            decliners=None,
            unchanged=None,
            advancers_pct=None,
            decliners_pct=None,
            unchanged_pct=None,
            coverage=price_coverage,
        )

    total_value = (
        sum((r.value for r in value_rows if r.value is not None), ZERO) if value_rows else None
    )
    total_volume = (
        sum((r.volume for r in volume_rows if r.volume is not None), ZERO) if volume_rows else None
    )
    totals = MarketTotals(
        total_value=total_value,
        value_coverage=value_coverage,
        total_volume=total_volume,
        volume_coverage=volume_coverage,
    )

    # Sort on unrounded Decimal values so display rounding never swaps ranks.
    gainers = sorted(
        (r for r in price_rows if r.change_pct is not None and r.change_pct > ZERO),
        key=lambda r: (-(r.change_pct or ZERO), r.ticker),
    )[:movers_limit]
    losers = sorted(
        (r for r in price_rows if r.change_pct is not None and r.change_pct < ZERO),
        key=lambda r: (r.change_pct or ZERO, r.ticker),
    )[:movers_limit]
    by_value = sorted(
        value_rows,
        key=lambda r: (-(r.value or ZERO), r.ticker),
    )[:movers_limit]
    by_volume = sorted(
        volume_rows,
        key=lambda r: (-(r.volume or ZERO), r.ticker),
    )[:movers_limit]
    top_movers = MarketMovers(
        limit=movers_limit,
        gainers=[_to_mover(r) for r in gainers],
        losers=[_to_mover(r) for r in losers],
        price_change_coverage=price_coverage,
        by_value=[_to_mover(r) for r in by_value],
        value_coverage=value_coverage,
        by_volume=[_to_mover(r) for r in by_volume],
        volume_coverage=volume_coverage,
    )

    sector_items_with_sort_key: list[tuple[Decimal, str, SectorPerformanceItem]] = []
    for sector_name, entries in by_sector.items():
        changes = [r.change_pct for r in entries if r.change_pct is not None]
        mean_change = sum(changes, ZERO) / Decimal(len(changes))
        median_change = _median(changes)
        sector_values = [r.value for r in entries if r.value is not None]
        sector_volumes = [r.volume for r in entries if r.volume is not None]
        sector_items_with_sort_key.append(
            (
                mean_change,
                sector_name,
                SectorPerformanceItem(
                    sector=sector_name,
                    issuers_covered=len(entries),
                    advancers=sum(1 for r in entries if r.change is not None and r.change > ZERO),
                    decliners=sum(1 for r in entries if r.change is not None and r.change < ZERO),
                    unchanged=sum(1 for r in entries if r.change is not None and r.change == ZERO),
                    equal_weight_change_pct=_round_pct(mean_change),
                    median_change_pct=_round_pct(median_change),
                    total_value=sum(sector_values, ZERO) if sector_values else None,
                    value_covered=len(sector_values),
                    value_excluded=len(entries) - len(sector_values),
                    total_volume=sum(sector_volumes, ZERO) if sector_volumes else None,
                    volume_covered=len(sector_volumes),
                ),
            )
        )
    sector_items_with_sort_key.sort(key=lambda item: (-item[0], item[1]))
    sector_performance = SectorPerformance(
        sectors=[item for _, _, item in sector_items_with_sort_key],
        coverage=sector_coverage,
    )

    return MarketOverview(
        session_date=session_date,
        source="daily_trading_summaries",
        sector_source="assets.sector_with_issuers_fallback",
        completeness=completeness,
        coverage=price_coverage,
        breadth=breadth,
        totals=totals,
        top_movers=top_movers,
        sector_performance=sector_performance,
        caveat=_build_caveat(session_date, completeness),
    )


def load_market_overview(
    session: Session,
    *,
    on_date: date | None = None,
    movers_limit: int = DEFAULT_MOVERS_LIMIT,
    exchange: str = DEFAULT_EXCHANGE,
) -> MarketOverview:
    """Load one stored session (newest by default) and return its overview."""
    target_date = on_date or session.scalar(select(func.max(DailyTradingSummary.session_date)))
    if target_date is None:
        return compute_market_overview(None, [], movers_limit=movers_limit)

    prior_rows = session.execute(
        select(DailyTradingSummary.session_date, func.count())
        .where(DailyTradingSummary.session_date < target_date)
        .group_by(DailyTradingSummary.session_date)
        .order_by(DailyTradingSummary.session_date.desc())
        .limit(PRIOR_WINDOW)
    ).all()
    prior_counts = [int(count) for _, count in reversed(prior_rows)]

    rows = list(
        session.scalars(
            select(DailyTradingSummary).where(DailyTradingSummary.session_date == target_date)
        ).all()
    )
    if not rows:
        return compute_market_overview(
            target_date,
            [],
            prior_counts=prior_counts,
            movers_limit=movers_limit,
        )

    tickers = sorted({row.ticker.strip().upper() for row in rows if row.ticker})
    assets = {
        asset.ticker.strip().upper(): asset
        for asset in session.scalars(
            select(Asset).where(Asset.exchange == exchange, Asset.ticker.in_(tickers))
        ).all()
    }
    issuers = {
        issuer.ticker.strip().upper(): issuer
        for issuer in session.scalars(
            select(Issuer).where(Issuer.ticker.in_(tickers))
        ).all()
    }

    metadata: dict[str, TickerMeta] = {}
    for ticker in tickers:
        asset = assets.get(ticker)
        issuer = issuers.get(ticker)
        metadata[ticker] = TickerMeta(
            name=_clean_text(asset.name if asset else None)
            or _clean_text(issuer.name if issuer else None),
            sector=_clean_text(asset.sector if asset else None)
            or _clean_text(issuer.sector if issuer else None),
        )

    return compute_market_overview(
        target_date,
        rows,
        metadata=metadata,
        prior_counts=prior_counts,
        movers_limit=movers_limit,
    )
