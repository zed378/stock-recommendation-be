"""Asset, market data ingestion, and indicator endpoints (Section 8).

Note what is absent here and must stay absent: there is no ``/orders``,
``/execute``, or any other endpoint capable of sending an instruction to a
broker. That absence is an architectural hard constraint (Section 3, 4, 10),
not a feature scheduled for later.
"""

from __future__ import annotations

from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, or_, select
from sqlalchemy.orm import Session

from aidss.api.deps import CommitBeforeResponse, get_db, require_permission
from aidss.api.schemas import (
    AssetCreate,
    AssetResponse,
    CandleResponse,
    FundamentalIngestResponse,
    FundamentalMetricResponse,
    IndicatorSnapshotResponse,
    IngestRequest,
    IngestResponse,
    TickerSearchResult,
)
from aidss.collectors.market_data import (
    FundamentalCollector,
    MarketDataCollector,
    load_candles,
)
from aidss.collectors.normalization import normalize_ticker
from aidss.collectors.registration import SOURCE, directory_entry, register, seed_prices
from aidss.db.models import Asset, FundamentalMetric, Issuer, User
from aidss.domain.types import Timeframe
from aidss.indicators.engine import IndicatorEngine
from aidss.indicators.features import compute_features, persist_features
from aidss.plugins.errors import ProviderUnavailableError
from aidss.plugins.registry import get_market_data_provider
from aidss.security.rbac import Permission

router = APIRouter(prefix="/assets", tags=["assets"], route_class=CommitBeforeResponse)

DISCLAIMER = (
    "Deterministically computed indicators and features for informational "
    "purposes only. This is not investment advice from a licensed adviser, and "
    "the platform never places orders on your behalf."
)


def _resolve_asset(session: Session, ticker: str, exchange: str) -> Asset:
    asset = session.scalar(
        select(Asset).where(Asset.ticker == normalize_ticker(ticker), Asset.exchange == exchange)
    )
    if asset is None:
        # Says what to do, not only what is wrong. The scan and the screener
        # link to every listed issuer, so arriving here is the ordinary case
        # rather than a mistake - and "not registered" told the reader nothing
        # about the button that fixes it.
        listed = directory_entry(session, ticker) is not None
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"{normalize_ticker(ticker)} is listed on {exchange} but not yet "
                "added to your platform. Add it to load its stored history."
                if listed
                else f"Asset {ticker!r} on exchange {exchange!r} is not registered"
            ),
        )
    return asset


@router.post("/{ticker}/register", response_model=dict, status_code=status.HTTP_201_CREATED)
def register_issuer(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> dict:
    """Add a listed issuer, seeding its history from stored exchange sessions.

    A POST rather than something a GET does on the way past: reading a page
    must not create rows, or walking the URL space would mint an asset for
    every four-letter string somebody tried.

    Restricted to issuers in the exchange's own directory. That is what keeps a
    typo from advertising an instrument that does not exist, and it costs
    nothing - the directory is the complete list of listed companies.
    """
    result = register(session, ticker, exchange=exchange)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"{normalize_ticker(ticker)} is not in the exchange's listed-company "
                "directory. Check the code, or sync the directory from the admin screen."
            ),
        )
    return result.as_payload()


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get("/search", response_model=list[TickerSearchResult])
def search_tickers(
    q: str = Query(min_length=1, max_length=80, description="Matches ticker code or company name"),
    limit: int = Query(default=15, ge=1, le=25),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> list[TickerSearchResult]:
    """Read-only ticker lookup for any role allowed to read analysis.

    `/admin/issuers` stays restricted to admins, so the header search reads
    only non-editorial fields from listed issuers and active assets here.
    """
    term = q.strip()
    if not term:
        return []

    lower_term = term.lower()
    escaped = _escape_like(lower_term)
    prefix = f"{escaped}%"
    contains = f"%{escaped}%"

    issuer_ticker = func.lower(Issuer.ticker)
    issuer_name = func.lower(Issuer.name)
    issuer_rank = case(
        (issuer_ticker == lower_term, 0),
        (issuer_ticker.like(prefix, escape="\\"), 1),
        (issuer_ticker.like(contains, escape="\\"), 2),
        else_=3,
    )
    issuers = session.scalars(
        select(Issuer)
        .where(
            Issuer.is_listed.is_(True),
            or_(
                issuer_ticker.like(contains, escape="\\"),
                issuer_name.like(contains, escape="\\"),
            ),
        )
        .order_by(issuer_rank, Issuer.ticker)
        .limit(limit)
    ).all()

    asset_ticker = func.lower(Asset.ticker)
    asset_name = func.lower(Asset.name)
    asset_rank = case(
        (asset_ticker == lower_term, 0),
        (asset_ticker.like(prefix, escape="\\"), 1),
        (asset_ticker.like(contains, escape="\\"), 2),
        else_=3,
    )
    assets = session.scalars(
        select(Asset)
        .where(
            Asset.is_active.is_(True),
            or_(
                asset_ticker.like(contains, escape="\\"),
                asset_name.like(contains, escape="\\"),
            ),
        )
        .order_by(asset_rank, Asset.ticker)
        .limit(limit)
    ).all()

    issuer_tickers = [row.ticker for row in issuers]
    registered_by_ticker = (
        {
            ticker: exchange
            for ticker, exchange in session.execute(
                select(Asset.ticker, Asset.exchange).where(
                    Asset.ticker.in_(issuer_tickers),
                    Asset.is_active.is_(True),
                )
            ).all()
        }
        if issuer_tickers
        else {}
    )

    merged: dict[str, TickerSearchResult] = {}
    for row in issuers:
        exchange = registered_by_ticker.get(row.ticker, "IDX")
        merged[row.ticker] = TickerSearchResult(
            ticker=row.ticker,
            name=row.name,
            exchange=exchange,
            sector=row.sector,
            sub_sector=row.sub_sector,
            registered=row.ticker in registered_by_ticker,
        )

    for row in assets:
        existing = merged.get(row.ticker)
        if existing is None:
            merged[row.ticker] = TickerSearchResult(
                ticker=row.ticker,
                name=row.name,
                exchange=row.exchange,
                sector=row.sector,
                sub_sector=None,
                registered=True,
            )
        else:
            merged[row.ticker] = existing.model_copy(
                update={
                    "registered": True,
                    "exchange": row.exchange,
                    "name": existing.name or row.name,
                    "sector": existing.sector or row.sector,
                }
            )

    def _rank(item: TickerSearchResult) -> tuple[int, str]:
        code = item.ticker.lower()
        if code == lower_term:
            return (0, item.ticker)
        if code.startswith(lower_term):
            return (1, item.ticker)
        if lower_term in code:
            return (2, item.ticker)
        return (3, item.ticker)

    return sorted(merged.values(), key=_rank)[:limit]


@router.get("", response_model=list[AssetResponse])
def list_assets(
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_MARKET_DATA)),
) -> list[Asset]:
    return list(session.scalars(select(Asset).order_by(Asset.ticker)).all())


@router.post("", response_model=AssetResponse, status_code=status.HTTP_201_CREATED)
def create_asset(
    payload: AssetCreate,
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.MANAGE_OWN_DATA)),
) -> Asset:
    ticker = normalize_ticker(payload.ticker)
    existing = session.scalar(
        select(Asset).where(Asset.ticker == ticker, Asset.exchange == payload.exchange)
    )
    if existing is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Asset already exists")

    asset = Asset(**{**payload.model_dump(), "ticker": ticker})
    session.add(asset)
    session.flush()
    return asset


@router.post("/{ticker}/ingest", response_model=IngestResponse)
def ingest_market_data(
    ticker: str,
    payload: IngestRequest,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.TRIGGER_INGESTION)),
) -> IngestResponse:
    """Run the Phase 2 + Phase 3 pipeline for one asset, synchronously.

    Synchronous execution is fine for a single asset over a bounded range.
    Bulk backfills belong on the job queue (Section 2.6, Asynchronous
    Processing) rather than on a request thread.
    """
    collector = MarketDataCollector(get_market_data_provider())
    asset = collector.get_or_create_asset(session, ticker, exchange=exchange)

    end = datetime.now(UTC)
    start = end - timedelta(days=payload.days)

    try:
        report = collector.collect(session, asset, payload.timeframe, start, end)
    except ProviderUnavailableError as exc:
        # The provider has nothing for this symbol, or is refusing. Before
        # giving up, try the exchange's own session records - which the
        # whole-market scan has been storing for every listed issuer, and which
        # are already in the next table.
        #
        # This branch is the difference between a button that works and one
        # that cannot: raising here rolls the transaction back, and the roll
        # back takes with it the `Asset` row created three lines above. An
        # issuer the provider does not carry could never be registered however
        # many times somebody pressed it.
        seeded = seed_prices(session, asset)
        if seeded == 0:
            raise HTTPException(
                status_code=status.HTTP_502_BAD_GATEWAY,
                detail={
                    "message": (
                        f"{str(exc)}. No stored exchange sessions for "
                        f"{asset.ticker} either, so there is nothing to fall back on."
                    ),
                    "retryable": exc.retryable,
                },
            ) from exc

        candles = load_candles(session, asset.id, payload.timeframe)
        indicators = IndicatorEngine().persist(
            session, asset.id, payload.timeframe, candles
        )
        persist_features(session, asset.id, payload.timeframe, candles)
        return IngestResponse(
            ticker=asset.ticker,
            timeframe=payload.timeframe,
            provider=SOURCE,
            fetched=seeded,
            inserted=seeded,
            updated=0,
            rejected=0,
            rejection_reasons=[
                f"price provider unavailable ({exc}); used the exchange's own "
                "stored session records instead"
            ],
            indicators_inserted=indicators.inserted,
            indicators_updated=indicators.updated,
        )

    candles = load_candles(session, asset.id, payload.timeframe)
    indicator_report = IndicatorEngine().persist(session, asset.id, payload.timeframe, candles)
    persist_features(session, asset.id, payload.timeframe, candles)

    return IngestResponse(
        ticker=asset.ticker,
        timeframe=payload.timeframe,
        provider=report.provider,
        fetched=report.fetched,
        inserted=report.inserted,
        updated=report.updated,
        rejected=report.rejected,
        rejection_reasons=report.rejection_reasons or [],
        indicators_inserted=indicator_report.inserted,
        indicators_updated=indicator_report.updated,
    )


@router.post("/{ticker}/fundamentals/ingest", response_model=FundamentalIngestResponse)
def ingest_fundamentals(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.TRIGGER_INGESTION)),
) -> FundamentalIngestResponse:
    """Fetch reported financial metrics for one issuer.

    Separate from the price ingest because the cadences differ: prices change
    every session, fundamentals every quarter. Running them together would mean
    either fetching fundamentals far too often or prices far too rarely.
    """
    collector = FundamentalCollector(get_market_data_provider())
    asset = MarketDataCollector(get_market_data_provider()).get_or_create_asset(
        session, ticker, exchange=exchange
    )

    try:
        report = collector.collect(session, asset)
    except ProviderUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail={"message": str(exc), "retryable": exc.retryable},
        ) from exc

    return FundamentalIngestResponse(
        ticker=report.ticker,
        fetched=report.fetched,
        inserted=report.inserted,
        updated=report.updated,
        unsupported=report.unsupported,
        note=(
            "The active market data provider publishes no fundamental data for this "
            "issuer. The Fundamental Analyzer will continue to report insufficient "
            "coverage, which is the accurate result."
            if report.unsupported
            else f"{report.fetched} metrics stored."
        ),
    )


@router.get("/{ticker}/fundamentals", response_model=list[FundamentalMetricResponse])
def list_fundamentals(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_MARKET_DATA)),
) -> list[FundamentalMetricResponse]:
    asset = _resolve_asset(session, ticker, exchange)
    rows = session.scalars(
        select(FundamentalMetric)
        .where(FundamentalMetric.asset_id == asset.id)
        .order_by(FundamentalMetric.period.desc(), FundamentalMetric.metric_name)
    ).all()
    return [
        FundamentalMetricResponse(
            metric=row.metric_name,
            period=row.period,
            period_type=row.period_type,
            value=row.value,
            source=row.source,
        )
        for row in rows
    ]


@router.get("/{ticker}/candles", response_model=list[CandleResponse])
def get_candles(
    ticker: str,
    timeframe: Timeframe = Query(default=Timeframe.D1),
    exchange: str = Query(default="IDX"),
    limit: int = Query(default=200, ge=1, le=5000),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_MARKET_DATA)),
) -> list[CandleResponse]:
    asset = _resolve_asset(session, ticker, exchange)
    candles = load_candles(session, asset.id, timeframe, limit=limit)
    # Candle is a slotted dataclass, so it has no __dict__ to unpack from.
    return [
        CandleResponse(
            timestamp=c.timestamp,
            data_source=c.source,
            latest_data_at=c.timestamp,
            open=c.open,
            high=c.high,
            low=c.low,
            close=c.close,
            volume=c.volume,
        )
        for c in candles
    ]


@router.get("/{ticker}/indicators", response_model=IndicatorSnapshotResponse)
def get_indicator_snapshot(
    ticker: str,
    timeframe: Timeframe = Query(default=Timeframe.D1),
    exchange: str = Query(default="IDX"),
    lookback: int = Query(default=400, ge=60, le=5000),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_MARKET_DATA)),
) -> IndicatorSnapshotResponse:
    """Current indicator values plus derived features.

    This payload is the exact shape the Context Builder will consume in
    Phase 4: every number here is already settled, so the AI layer only has to
    interpret it rather than compute it (Section 2.7, 5.3).
    """
    asset = _resolve_asset(session, ticker, exchange)
    candles = load_candles(session, asset.id, timeframe, limit=lookback)
    if not candles:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"No price data stored for {asset.ticker}; run /assets/{ticker}/ingest first",
        )

    return IndicatorSnapshotResponse(
        ticker=asset.ticker,
        timeframe=timeframe,
        **candles[-1].provenance.as_payload(),
        snapshot=IndicatorEngine().snapshot(candles),
        features=compute_features(candles),
        disclaimer=DISCLAIMER,
    )
