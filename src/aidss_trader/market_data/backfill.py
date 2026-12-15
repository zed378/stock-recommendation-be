"""Idempotent, chunked 4H candle backfill using only the public OHLC endpoint.

The 365-day default chunk size and 2025-05-16 start were measured against Indodax on
2026-11-19 and are not documented exchange guarantees (OQ-4). Every fetched candle
goes through `ingest_candles(..., check_alignment=True)`, so unfinished, malformed,
or unaligned bars are never stored and an existing candle is never overwritten.
"""

from __future__ import annotations

import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import select
from sqlalchemy.orm import Session

from aidss_trader.connector.client import canonical
from aidss_trader.connector.port import ExchangeClient
from aidss_trader.db.models import Candle
from aidss_trader.market_data.candles import find_gaps, ingest_candles

TIMEFRAME = "4H"


@dataclass(frozen=True, slots=True)
class PairBackfill:
    pair: str
    inserted: int
    duplicates: int
    conflicts: list[datetime]
    rejected: list[tuple[datetime, str]]
    first: datetime | None
    last: datetime | None
    count: int
    gaps: list[datetime]


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def backfill_pair(
    session: Session,
    client: ExchangeClient,
    pair: str,
    start: datetime,
    end: datetime,
    *,
    now: datetime,
    chunk_days: int = 365,
    pause_s: float = 1.0,
    sleep: Callable[[float], None] = time.sleep,
) -> PairBackfill:
    """Fetch 4H candles for one pair across `[start, end]` in bounded chunks and store them."""
    if chunk_days <= 0:
        raise ValueError("chunk_days must be positive")
    if pause_s < 0:
        raise ValueError("pause_s must be non-negative")

    start_utc = _utc(start)
    end_utc = _utc(end)
    now_utc = _utc(now)
    if start_utc > end_utc:
        raise ValueError("start must not be after end")

    pair_name = canonical(pair)
    chunk_span = timedelta(days=chunk_days)

    inserted = 0
    duplicates = 0
    conflicts: list[datetime] = []
    rejected: list[tuple[datetime, str]] = []
    # Chunk boundaries touch (`[cursor, chunk_end]` then `[chunk_end, ...]`) so no bar is
    # dropped whether the venue treats `to` as inclusive or exclusive. Track exact OHLCV
    # tuples already seen in earlier chunks so boundary overlap is not double-counted, while
    # a differing value at the same timestamp still reaches `ingest_candles` as a conflict.
    seen_in_run: set[tuple[datetime, Decimal, Decimal, Decimal, Decimal, Decimal]] = set()

    cursor = start_utc
    chunk_index = 0
    while cursor < end_utc:
        chunk_end = min(cursor + chunk_span, end_utc)
        if chunk_index > 0 and pause_s > 0:
            sleep(pause_s)
        fetched = client.get_ohlc(
            pair_name,
            TIMEFRAME,
            int(cursor.timestamp()),
            int(chunk_end.timestamp()),
        )
        fresh = [
            c
            for c in fetched
            if (_utc(c.open_time), c.open, c.high, c.low, c.close, c.volume) not in seen_in_run
        ]
        res = ingest_candles(
            session,
            pair_name,
            TIMEFRAME,
            fresh,
            now=now_utc,
            check_alignment=True,
        )
        inserted += res.inserted
        duplicates += res.duplicates
        conflicts.extend(res.conflicts)
        rejected.extend(res.rejected)
        for c in fetched:
            seen_in_run.add((_utc(c.open_time), c.open, c.high, c.low, c.close, c.volume))
        cursor = chunk_end
        chunk_index += 1

    times = sorted(
        _utc(t)
        for t in session.scalars(
            select(Candle.open_time).where(
                Candle.pair == pair_name,
                Candle.timeframe == TIMEFRAME,
            )
        )
    )
    first = times[0] if times else None
    last = times[-1] if times else None
    gaps = find_gaps(session, pair_name, TIMEFRAME)

    return PairBackfill(
        pair=pair_name,
        inserted=inserted,
        duplicates=duplicates,
        conflicts=conflicts,
        rejected=rejected,
        first=first,
        last=last,
        count=len(times),
        gaps=gaps,
    )
