"""Stock picks and monitoring (Section 14.4, 9, 10).

Two surfaces that would be easy to build as a signal feed and are deliberately
not one:

  * **/stock-picks** returns a screen - assets meeting stated conditions, each
    carrying the conditions it met. Every response repeats that it is not a
    forecast, because a ranked list of tickers is read as one unless it says
    otherwise on the same screen.
  * **/alerts** returns observations. An alert says a level was crossed or a
    stance changed; what that means is decided on the analysis screen, where
    the confidence and the counter-evidence are.
"""

from __future__ import annotations

import uuid
from dataclasses import asdict
from datetime import UTC, date, datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session

from aidss.api.deps import CommitBeforeResponse, get_db, require_permission
from aidss.api.schemas import (
    AlertBatchRequest,
    AlertBatchResponse,
    AlertResponse,
    MarketOverviewResponse,
    MarketScanResponse,
    Page,
    QuoteSnapshotResponse,
    StockPickResponse,
    StrategyResponse,
    TranslationRequest,
)
from aidss.collectors.normalization import normalize_ticker
from aidss.db.models import (
    Alert,
    AlertKind,
    AnalysisResult,
    Asset,
    Recommendation,
    User,
    Watchlist,
    WatchlistItem,
)
from aidss.domain.types import PriceProvenance
from aidss.llm.provisioning import build_gateway
from aidss.llm.router import Sensitivity
from aidss.market.overview import DEFAULT_MOVERS_LIMIT, load_market_overview
from aidss.monitoring.poller import latest_quotes, poll_watched_assets, recent_alerts
from aidss.monitoring.scan import results_for, scan_provenance
from aidss.plugins.registry import get_market_data_provider
from aidss.prompts.translation import translate
from aidss.recommendations.evidence import recommendation_provenance
from aidss.recommendations.strategy import build_strategy
from aidss.screener import Horizon, screen_stored
from aidss.security.rbac import Permission

router = APIRouter(tags=["market"], route_class=CommitBeforeResponse)


# --- stock picks -----------------------------------------------------------


@router.get("/stock-picks", response_model=StockPickResponse)
def stock_picks(
    horizon: Horizon = Query(default=Horizon.D7),
    limit: int = Query(default=20, ge=1, le=100),
    min_score: float = Query(default=0.0, ge=0.0),
    watchlist_only: bool = Query(default=False),
    near_limit_only: bool = Query(
        default=False,
        description=(
            "Only assets that have consumed most of the session's upward "
            "auto-rejection band. Proximity is measured; it is not a prediction "
            "that the limit will be reached."
        ),
    ),
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> StockPickResponse:
    """Rank the whole exchange by how many of the horizon's conditions each meets.

    The universe is every issuer with enough session history - about eight
    hundred - not the dozen with imported price bars. It used to be the latter,
    which made a whole-market screener into a watchlist viewer: a list that can
    only show names somebody already follows cannot surface one they have not
    thought of, and that is the only thing a screener is for.

    Read from the stored market scan rather than computed here. An indicator
    snapshot is ~44 ms and the criteria need one per issuer, so screening the
    exchange live is half a minute - on every page load and every horizon
    toggle. The scan already computes that snapshot for every issuer, so the
    four horizons are evaluated there and this is a query.
    """
    tickers: list[str] | None = None
    if watchlist_only:
        # Now a filter over the same pass rather than a different universe, so
        # a criterion means the same thing whichever way the box is ticked.
        tickers = [
            row[0]
            for row in session.execute(
                select(Asset.ticker)
                .join(WatchlistItem, WatchlistItem.asset_id == Asset.id)
                .join(Watchlist, Watchlist.id == WatchlistItem.watchlist_id)
                .where(Watchlist.user_id == user.id)
                .distinct()
            ).all()
        ]

    result = screen_stored(
        session,
        horizon,
        limit=limit,
        tickers=tickers,
        min_score=min_score,
        near_limit_only=near_limit_only,
    )
    return StockPickResponse(**result.as_dict())


# --- position-aware strategy ----------------------------------------------


@router.get("/assets/{ticker}/strategy", response_model=StrategyResponse)
def asset_strategy(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> StrategyResponse:
    """What the stored stance implies, read from both sides of a position.

    Both readings are returned regardless of what the caller actually holds.
    Seeing the case you are *not* in is what makes the asymmetry visible: an
    asset worth keeping but not worth buying today is a real and common
    situation, and returning only the reader's own side would hide it.
    """
    asset = session.scalar(
        select(Asset).where(
            Asset.ticker == normalize_ticker(ticker), Asset.exchange == exchange
        )
    )
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=f"Asset {ticker!r} is not registered"
        )

    row = session.execute(
        select(Recommendation, AnalysisResult)
        .join(AnalysisResult, AnalysisResult.id == Recommendation.analysis_result_id)
        .where(AnalysisResult.asset_id == asset.id)
        .order_by(Recommendation.created_at.desc())
        .limit(1)
    ).first()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No stored recommendation for {asset.ticker}. Run an analysis first - "
                "the strategy is derived from one, never produced independently."
            ),
        )

    recommendation, result = row
    view = build_strategy(
        recommendation.label,
        recommendation.confidence,
        support_level=recommendation.support_level,
        resistance_level=recommendation.resistance_level,
        target_price=recommendation.target_price,
        suggested_stop=recommendation.suggested_stop,
    )
    payload = view.as_dict()
    payload["ticker"] = asset.ticker
    payload["analysis_result_id"] = result.id
    payload["as_of"] = recommendation.created_at
    return StrategyResponse(**payload, **recommendation_provenance(result).as_payload())


# --- monitoring ------------------------------------------------------------


@router.post("/translate", response_model=dict)
def translate_payload(
    payload: TranslationRequest,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> dict:
    """Render a stored analysis in the other language.

    A *rendering*, not a second analysis. Generating the analysis twice could
    produce two different stances for one asset with equal authority, and a
    reader seeing "beli" beside "hold" would have no way to resolve it. The
    original stays authoritative; this returns prose only, with the labels,
    prices, and confidence carried through untouched.
    """
    try:
        result = translate(
            build_gateway(session),
            payload.fields,
            payload.language,
            sensitivity=Sensitivity.SENSITIVE if payload.is_personal else Sensitivity.PUBLIC,
        )
    except ValueError as exc:
        # A partial or instruction-bearing translation is refused rather than
        # shown: half an analysis reads as a whole one that happens to be
        # missing its counter-evidence.
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=f"The translation could not be produced: {exc}",
        ) from exc
    return result.as_dict()


@router.get("/monitoring/quotes", response_model=list[QuoteSnapshotResponse])
def monitored_quotes(
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> list[QuoteSnapshotResponse]:
    """The latest observation for every asset this user follows."""
    rows = session.execute(
        select(WatchlistItem.asset_id, Asset.ticker, Asset.exchange)
        .join(Watchlist, Watchlist.id == WatchlistItem.watchlist_id)
        .join(Asset, Asset.id == WatchlistItem.asset_id)
        .where(Watchlist.user_id == user.id)
        .distinct()
    ).all()

    by_id = {asset_id: (ticker, exchange) for asset_id, ticker, exchange in rows}
    quotes = latest_quotes(session, list(by_id))

    responses: list[QuoteSnapshotResponse] = []
    for asset_id, (ticker, exchange) in sorted(by_id.items(), key=lambda kv: kv[1][0]):
        snapshot = quotes.get(asset_id)
        responses.append(
            QuoteSnapshotResponse(
                ticker=ticker,
                exchange=exchange,
                # None rather than a stale figure dressed as current: an asset
                # never polled has no observation, and inventing one from the
                # last daily bar would present yesterday's close as a quote.
                price=snapshot.price if snapshot else None,
                previous_close=snapshot.previous_close if snapshot else None,
                quoted_at=snapshot.quoted_at if snapshot else None,
                observed_at=snapshot.observed_at if snapshot else None,
                source=snapshot.source if snapshot else None,
                is_delayed=snapshot.is_delayed if snapshot else True,
            )
        )
    return responses


@router.post("/monitoring/poll", response_model=dict)
def poll_now(
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> dict:
    """Observe this user's followed assets now, rather than waiting for the worker.

    Scoped to the caller's own watchlist: a manual poll is a person looking at
    their screen, and letting it sweep every asset in the system would let one
    user spend everyone's provider quota.
    """
    asset_ids = [
        row[0]
        for row in session.execute(
            select(WatchlistItem.asset_id)
            .join(Watchlist, Watchlist.id == WatchlistItem.watchlist_id)
            .where(Watchlist.user_id == user.id)
            .distinct()
        ).all()
    ]
    report = poll_watched_assets(session, get_market_data_provider(), asset_ids=asset_ids)
    return report.as_dict()


def _alert_to_response(alert: Alert, ticker: str) -> AlertResponse:
    context = alert.context
    provenance = PriceProvenance()
    if context and "price_provenance" in context:
        # Strip the storage key from the response without changing the stored alert.
        context = context.copy()
        provenance = PriceProvenance.from_payload(context.pop("price_provenance"))
        context = context or None
    return AlertResponse(
        **provenance.as_payload(),
        id=alert.id,
        ticker=ticker,
        kind=alert.kind,
        direction=alert.direction,
        message=alert.message,
        observed_price=alert.observed_price,
        reference_price=alert.reference_price,
        context=context,
        triggered_at=alert.triggered_at,
        acknowledged_at=alert.acknowledged_at,
    )


@router.get("/alerts", response_model=list[AlertResponse])
def list_alerts(
    unacknowledged_only: bool = Query(default=False),
    search: str | None = Query(default=None, description="Matches the ticker code"),
    limit: int = Query(default=50, ge=1, le=200),
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> list[AlertResponse]:
    alerts = recent_alerts(
        session,
        user.id,
        limit=limit,
        unacknowledged_only=unacknowledged_only,
        search=search,
    )
    tickers = {
        asset_id: ticker
        for asset_id, ticker in session.execute(
            select(Asset.id, Asset.ticker).where(
                Asset.id.in_([a.asset_id for a in alerts] or [uuid.uuid4()])
            )
        ).all()
    }
    return [_alert_to_response(alert, tickers.get(alert.asset_id, "?")) for alert in alerts]


@router.post("/alerts/acknowledge", response_model=AlertBatchResponse)
def acknowledge_alerts(
    payload: AlertBatchRequest,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> AlertBatchResponse:
    """Acknowledge several alerts at once.

    One statement rather than one request per alert. A client loop over fifty
    alerts is fifty round trips that can fail in the middle, leaving the list
    half-acknowledged with nothing recording where it stopped.

    Scoped by user id in the same WHERE clause as the ids: an id is a bearer
    token for the row it names, so filtering by ownership afterwards - or not
    at all - is how one account acknowledges another's alerts.
    """
    now = datetime.now(UTC)
    affected = session.execute(
        update(Alert)
        .where(
            Alert.id.in_(payload.ids),
            Alert.user_id == user.id,
            # Already-acknowledged alerts are skipped rather than re-stamped,
            # so the timestamp keeps meaning "when this was first seen".
            Alert.acknowledged_at.is_(None),
        )
        .values(acknowledged_at=now)
    ).rowcount
    session.flush()
    return AlertBatchResponse(affected=affected or 0)


@router.post("/alerts/acknowledge-all", response_model=AlertBatchResponse)
def acknowledge_all_alerts(
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> AlertBatchResponse:
    """Acknowledge every unacknowledged alert this user has.

    A separate endpoint from the one taking ids, deliberately. Folding it in as
    "an empty list means all" makes the destructive scope depend on whether a
    client's selection happened to be empty.
    """
    affected = session.execute(
        update(Alert)
        .where(Alert.user_id == user.id, Alert.acknowledged_at.is_(None))
        .values(acknowledged_at=datetime.now(UTC))
    ).rowcount
    session.flush()
    return AlertBatchResponse(affected=affected or 0)


@router.post("/alerts/delete", response_model=AlertBatchResponse)
def delete_alerts(
    payload: AlertBatchRequest,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> AlertBatchResponse:
    """Delete several alerts.

    POST rather than DELETE with a body: request bodies on DELETE are permitted
    but widely dropped by proxies, and a delete that silently becomes a
    delete-nothing is a bad way to find that out.
    """
    affected = session.execute(
        delete(Alert).where(Alert.id.in_(payload.ids), Alert.user_id == user.id)
    ).rowcount
    session.flush()
    return AlertBatchResponse(affected=affected or 0)


@router.post("/alerts/delete-all", response_model=AlertBatchResponse)
def delete_all_alerts(
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> AlertBatchResponse:
    """Delete every alert this user has.

    Only this user's. The clause is not a filter that could be relaxed later;
    it is the whole difference between clearing your own list and clearing
    everybody's.
    """
    affected = session.execute(delete(Alert).where(Alert.user_id == user.id)).rowcount
    session.flush()
    return AlertBatchResponse(affected=affected or 0)


@router.post("/alerts/{alert_id}/acknowledge", status_code=status.HTTP_204_NO_CONTENT)
def acknowledge_alert(
    alert_id: uuid.UUID,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> None:
    alert = session.scalar(
        # Scoped by user id, so knowing an id is not enough to acknowledge
        # somebody else's alert.
        select(Alert).where(Alert.id == alert_id, Alert.user_id == user.id)
    )
    if alert is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Alert not found")
    alert.acknowledged_at = datetime.now(UTC)
    session.flush()


@router.get("/market-scan", response_model=Page[MarketScanResponse])
def market_scan(
    scope: Literal["watchlist", "global"] = Query(
        default="global",
        description=(
            "`watchlist` narrows to the tickers you follow; `global` is the whole "
            "exchange. Same scan, one filter apart."
        ),
    ),
    matched: list[str] = Query(  # noqa: B008 - FastAPI resolves this per request
        default_factory=list,
        description="Criteria to require. Repeatable; several are combined with OR.",
    ),
    search: str | None = Query(default=None, description="Matches the ticker code"),
    limit: int = Query(default=50, ge=1, le=500),
    offset: int = Query(default=0, ge=0),
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> Page[MarketScanResponse]:
    """The latest whole-market scan, optionally narrowed to what you watch.

    One pass over the exchange answers both questions. The alternative - a
    monitoring screen that evaluates conditions for watched tickers and a
    screener that applies its own rules to its own candidates - is how a
    criterion comes to mean one thing in one place and something subtly
    different in the other.
    """
    kinds: list[AlertKind] = []
    for value in matched:
        try:
            kinds.append(AlertKind(value))
        except ValueError as exc:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=f"{value!r} is not a known criterion",
            ) from exc

    tickers: list[str] | None = None
    if scope == "watchlist":
        tickers = list(
            session.scalars(
                select(Asset.ticker)
                .join(WatchlistItem, WatchlistItem.asset_id == Asset.id)
                .join(Watchlist, Watchlist.id == WatchlistItem.watchlist_id)
                .where(Watchlist.user_id == user.id)
                .distinct()
            ).all()
        )

    rows, total = results_for(
        session,
        tickers=tickers,
        matched_any=kinds or None,
        search=search,
        limit=limit,
        offset=offset,
    )
    return Page(
        items=[
            MarketScanResponse(
                ticker=row.ticker,
                session_date=row.session_date,
                **scan_provenance(row).as_payload(),
                close=row.close,
                matched=[str(value) for value in (row.matched or [])],
                matched_count=row.matched_count,
                signals=row.signals or {},
            )
            for row in rows
        ],
        total=total,
        limit=limit,
        offset=offset,
    )


@router.get("/market-scan/criteria", response_model=list[str])
def scan_criteria(
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> list[str]:
    """Every criterion the scan can report, for a filter to offer.

    Read from the enum rather than hard-coded, so a criterion added to the
    rules appears in the filter without a second edit somewhere else.
    """
    return sorted(kind.value for kind in AlertKind)


# --- market overview -------------------------------------------------------


@router.get("/market-overview", response_model=MarketOverviewResponse)
def market_overview(
    session_date: date | None = Query(
        default=None,
        description="End-of-session date to summarize. Defaults to the newest stored session.",
    ),
    movers_limit: int = Query(default=DEFAULT_MOVERS_LIMIT, ge=1, le=50),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> MarketOverviewResponse:
    """End-of-session breadth, totals, movers, and sector performance.

    Read-only over stored `daily_trading_summaries` and sector metadata from
    `assets` (falling back to `issuers` when an issuer has no `Asset` row or
    blank sector). Every figure reports how many issuers it covers, how many
    were excluded and why, and whether the session looks incomplete against the
    previous 20 stored sessions.
    """
    overview = load_market_overview(
        session,
        on_date=session_date,
        movers_limit=movers_limit,
    )
    return MarketOverviewResponse(**asdict(overview))
