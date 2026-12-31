"""Multi-agent analysis endpoints (Phase 4, Section 8).

``POST`` runs the agents and stores the result; ``GET`` returns the most
recent stored run. Splitting them matters because a run costs real money -
re-reading an existing analysis should never trigger new model calls.
"""

from __future__ import annotations

import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from aidss.agents.engine import AnalysisEngine
from aidss.agents.trading_agents import settle_pending_decisions
from aidss.api.deps import CommitBeforeResponse, get_db, require_permission
from aidss.api.schemas import (
    AgentSkipResponse,
    AnalysisRequest,
    AnalysisResponse,
    AnalysisUsageResponse,
    JobAcceptedResponse,
    KronosForecastRequest,
    KronosForecastResponse,
    RecommendationResponse,
    SocialSentimentSnapshotResponse,
    TradingDecisionResponse,
)
from aidss.collectors.market_data import load_candles
from aidss.collectors.normalization import normalize_ticker
from aidss.collectors.vendors import fetch_reddit_posts, fetch_stocktwits_messages
from aidss.config import get_settings
from aidss.db.models import AnalysisResult, Asset, TradingDecisionLog, User
from aidss.domain.types import PriceProvenance, Timeframe
from aidss.forecasting import (
    KronosForecaster,
    KronosInsufficientDataError,
    KronosUnavailableError,
)
from aidss.jobs.queue import enqueue
from aidss.llm.errors import GatewayError
from aidss.llm.provisioning import build_gateway
from aidss.security.rbac import Permission

router = APIRouter(prefix="/assets", tags=["analysis"], route_class=CommitBeforeResponse)

ANALYSIS_DISCLAIMER = (
    "AI-generated analysis for informational purposes only. It is not investment "
    "advice from a licensed adviser. Every figure it interprets was computed "
    "deterministically; the narrative around them is model-generated and should be "
    "weighed accordingly. All buy and sell decisions are yours, made outside this "
    "system - the platform has no ability to place an order."
)


def _resolve_asset(session: Session, ticker: str, exchange: str) -> Asset:
    asset = session.scalar(
        select(Asset).where(Asset.ticker == normalize_ticker(ticker), Asset.exchange == exchange)
    )
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Asset {ticker!r} on exchange {exchange!r} is not registered",
        )
    return asset


@router.post("/{ticker}/analysis", response_model=AnalysisResponse)
def run_analysis(
    ticker: str,
    payload: AnalysisRequest,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> AnalysisResponse:
    """Run the multi-agent flow over one asset and wait for it.

    Kept for scripts and for callers that genuinely want the result in the
    response, but the interface no longer uses it: a full run outlives the
    request timeout of anything sitting in front of the server, and behind a
    proxy that limit is not ours to raise. `POST .../analysis/background` is
    what the button calls.

    Translation is not done inline here either, for the same reason it is not
    done inline in the job: it doubles the time before the reader has anything,
    to render a language they may never switch to. The follow-up job is queued
    exactly as the background path queues it, so both routes leave the system
    in the same state.
    """
    asset = _resolve_asset(session, ticker, payload.exchange)

    try:
        engine = AnalysisEngine(session, build_gateway(session))
    except GatewayError as exc:
        # A misconfigured AI layer is a 503, not a 500: the request was fine,
        # the capability is not currently available.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"AI layer is not available: {exc}",
        ) from exc

    run = engine.analyze(
        asset,
        payload.timeframe,
        user_id=user.id,
        include_recommendation=payload.include_recommendation,
        translate_output=False,
        mode=payload.mode,
        max_debate_rounds=payload.max_debate_rounds,
        max_risk_rounds=payload.max_risk_rounds,
        include_social_vendors=payload.include_social_vendors,
    )

    if run.runs and run.analysis_result_id is not None:
        # Same follow-up the queued path enqueues, so one route does not quietly
        # produce a bilingual analysis while the other produces a monolingual
        # one. Deduplicated per analysis, so a caller that also queues it gets
        # the job that already exists.
        enqueue(
            session,
            "analysis.translate",
            {
                "analysis_result_id": str(run.analysis_result_id),
                "user_id": str(user.id),
                "ticker": run.asset_ticker,
            },
            dedup_key=f"translate:{run.analysis_result_id}",
        )

    if not run.runs:
        # Every agent skipped or failed. Reporting 200 with an empty body would
        # look like a successful analysis that happens to say nothing.
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "message": "No agent produced output for this asset",
                "skipped": [{"agent": s.agent, "reason": s.reason} for s in run.skipped],
                "failed": [{"agent": f.agent, "reason": f.reason} for f in run.failed],
            },
        )

    return _to_response(run.asset_ticker, run.timeframe, run.analysis_result_id, run.as_payload())


@router.get("/{ticker}/analysis", response_model=AnalysisResponse)
def get_latest_analysis(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> AnalysisResponse:
    """Return the most recent stored analysis without calling any model."""
    asset = _resolve_asset(session, ticker, exchange)
    result = session.scalar(
        select(AnalysisResult)
        .where(AnalysisResult.asset_id == asset.id)
        .order_by(AnalysisResult.generated_at.desc())
    )
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"No analysis stored for {asset.ticker}; POST to this path to run one",
        )

    stored = (result.context_snapshot or {}).get("result", {})
    return _to_response(
        asset.ticker,
        Timeframe(stored.get("timeframe", Timeframe.D1.value)),
        result.id,
        stored,
    )


@router.get("/{ticker}/recommendation", response_model=RecommendationResponse)
def get_recommendation(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> RecommendationResponse:
    """The latest stored recommendation (Section 8).

    Read from the stored analysis payload rather than the ``recommendations``
    row, because the payload also carries the calibration breakdown and the
    method behind each price - the parts that make a score explainable rather
    than merely visible.
    """
    asset = _resolve_asset(session, ticker, exchange)
    result = session.scalar(
        select(AnalysisResult)
        .where(AnalysisResult.asset_id == asset.id)
        .order_by(AnalysisResult.generated_at.desc())
    )
    stored = ((result.context_snapshot if result else None) or {}).get("result", {})
    recommendation = stored.get("recommendation")

    if not recommendation:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=(
                f"No recommendation stored for {asset.ticker}; "
                f"POST to /assets/{ticker}/analysis to produce one"
            ),
        )
    return RecommendationResponse(**recommendation)


def _to_response(
    ticker: str, timeframe: Timeframe, result_id: uuid.UUID | None, payload: dict
) -> AnalysisResponse:
    recommendation = payload.get("recommendation")
    return AnalysisResponse(
        ticker=ticker,
        timeframe=timeframe,
        analysis_result_id=result_id,
        data_source=payload.get("data_source"),
        latest_data_at=payload.get("latest_data_at"),
        is_delayed=payload.get("is_delayed"),
        recommendation=RecommendationResponse(**recommendation) if recommendation else None,
        agents=payload.get("agents", {}),
        skipped=[AgentSkipResponse(**s) for s in payload.get("skipped", [])],
        failed=[AgentSkipResponse(**f) for f in payload.get("failed", [])],
        usage=AnalysisUsageResponse(
            **payload.get("usage", {"total_tokens": 0, "estimated_cost": "0"})
        ),
        disclaimer=ANALYSIS_DISCLAIMER,
        mode=payload.get("mode", "standard"),
        trading_agents=payload.get("trading_agents"),
    )


@router.post(
    "/{ticker}/analysis/background",
    response_model=JobAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def queue_analysis(
    ticker: str,
    payload: AnalysisRequest,
    session: Session = Depends(get_db),
    user: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> JobAcceptedResponse:
    """Queue the analysis instead of running it on the request thread.

    Section 2.6 puts heavy work on the job queue. A full multi-agent run is
    several model calls; holding a connection open for it makes the request
    timeout the real limit on how thorough the analysis can be.

    Deduplicated per (asset, timeframe, minute): a double-click, or a retrying
    client, gets the job that already exists rather than a second run of the
    same work at full price.
    """
    asset = _resolve_asset(session, ticker, payload.exchange)
    minute = datetime.now(UTC).strftime("%Y-%m-%dT%H:%M")

    result = enqueue(
        session,
        "analysis.run",
        {
            "asset_id": str(asset.id),
            "timeframe": payload.timeframe.value,
            "user_id": str(user.id),
            "include_recommendation": payload.include_recommendation,
            "mode": payload.mode,
            "max_debate_rounds": payload.max_debate_rounds,
            "max_risk_rounds": payload.max_risk_rounds,
            "include_social_vendors": payload.include_social_vendors,
        },
        dedup_key=f"analysis:{asset.id}:{payload.timeframe.value}:{payload.mode}:{minute}",
    )

    return JobAcceptedResponse(
        job_id=result.job_id,
        job_type="analysis.run",
        deduplicated=result.deduplicated,
        poll_url=f"/jobs/{result.job_id}",
        note=(
            "An identical analysis was already queued; this returns that job."
            if result.deduplicated
            else "Queued. Poll the job for its result."
        ),
    )


@router.get("/{ticker}/analysis/history", response_model=list[uuid.UUID])
def list_analysis_history(
    ticker: str,
    exchange: str = Query(default="IDX"),
    limit: int = Query(default=20, ge=1, le=200),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> list[uuid.UUID]:
    asset = _resolve_asset(session, ticker, exchange)
    return list(
        session.scalars(
            select(AnalysisResult.id)
            .where(AnalysisResult.asset_id == asset.id)
            .order_by(AnalysisResult.generated_at.desc())
            .limit(limit)
        ).all()
    )


def _decision_responses(
    session: Session, asset_id: uuid.UUID, rows: Sequence[TradingDecisionLog]
) -> list[TradingDecisionResponse]:
    # Settlement uses a later close. Only the linked run describes the entry bar.
    ids = {row.analysis_result_id for row in rows if row.analysis_result_id is not None}
    provenance = {}
    if ids:
        results = session.execute(
            select(AnalysisResult.id, AnalysisResult.context_snapshot["result"]).where(
                AnalysisResult.asset_id == asset_id, AnalysisResult.id.in_(ids)
            )
        )
        provenance = {key: PriceProvenance.from_payload(payload) for key, payload in results}
    unknown = PriceProvenance()
    return [
        _decision_to_response(row, provenance.get(row.analysis_result_id, unknown)) for row in rows
    ]


def _decision_to_response(
    row: TradingDecisionLog, provenance: PriceProvenance
) -> TradingDecisionResponse:
    return TradingDecisionResponse(
        **provenance.as_payload(),
        id=row.id,
        ticker=row.ticker,
        exchange=row.exchange,
        trade_date=row.trade_date,
        final_rating=row.final_rating,
        confidence=row.confidence,
        entry_price=str(row.entry_price) if row.entry_price is not None else None,
        investment_plan=row.investment_plan,
        trader_proposal=row.trader_proposal,
        portfolio_decision=row.portfolio_decision,
        settled_at=row.settled_at,
        settled_price=str(row.settled_price) if row.settled_price is not None else None,
        realized_return_pct=row.realized_return_pct,
        outcome_label=row.outcome_label,
        reflection_lesson=row.reflection_lesson,
    )


@router.get("/{ticker}/decisions", response_model=list[TradingDecisionResponse])
def list_trading_decisions(
    ticker: str,
    exchange: str = Query(default="IDX"),
    limit: int = Query(default=20, ge=1, le=100),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> list[TradingDecisionResponse]:
    """List TradingAgents decision logs and reflection lessons for an asset."""
    asset = _resolve_asset(session, ticker, exchange)
    rows = session.scalars(
        select(TradingDecisionLog)
        .where(TradingDecisionLog.asset_id == asset.id)
        .order_by(TradingDecisionLog.trade_date.desc())
        .limit(limit)
    ).all()
    return _decision_responses(session, asset.id, rows)


@router.post("/{ticker}/decisions/settle", response_model=list[TradingDecisionResponse])
def settle_trading_decisions(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> list[TradingDecisionResponse]:
    """Settle matured TradingAgents decisions against subsequent close prices."""
    asset = _resolve_asset(session, ticker, exchange)
    settled = settle_pending_decisions(session, asset)
    return _decision_responses(session, asset.id, settled)


@router.get("/{ticker}/social-sentiment", response_model=SocialSentimentSnapshotResponse)
def get_social_sentiment_snapshot(
    ticker: str,
    exchange: str = Query(default="IDX"),
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> SocialSentimentSnapshotResponse:
    """Fetch live StockTwits and Reddit posts for an asset."""
    asset = _resolve_asset(session, ticker, exchange)
    st_posts = fetch_stocktwits_messages(asset.ticker, limit=20)
    rd_posts = fetch_reddit_posts(f"{asset.ticker} stock", limit=10)
    return SocialSentimentSnapshotResponse(
        ticker=asset.ticker,
        stocktwits_count=len(st_posts),
        reddit_count=len(rd_posts),
        posts=st_posts + rd_posts,
    )


@router.post("/{ticker}/forecast", response_model=KronosForecastResponse)
def run_kronos_forecast(
    ticker: str,
    payload: KronosForecastRequest,
    session: Session = Depends(get_db),
    _: User = Depends(require_permission(Permission.READ_ANALYSIS)),
) -> KronosForecastResponse:
    """Forecast upcoming OHLCV candlesticks using NeoQuasar/Kronos-base."""
    asset = _resolve_asset(session, ticker, payload.exchange)
    settings = get_settings()
    candles = load_candles(
        session, asset.id, payload.timeframe, limit=settings.kronos_max_context
    )
    try:
        result = KronosForecaster(settings).forecast(
            asset.ticker,
            asset.exchange,
            payload.timeframe,
            candles,
            pred_len=payload.pred_len,
            temperature=payload.temperature,
            top_p=payload.top_p,
            sample_count=payload.sample_count,
        )
    except KronosUnavailableError as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=str(exc),
        ) from exc
    except KronosInsufficientDataError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=str(exc),
        ) from exc
    return KronosForecastResponse(**result.as_payload(), **candles[-1].provenance.as_payload())
