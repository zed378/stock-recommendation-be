"""Backfill 4H candles from Indodax's public OHLC endpoint into the Trader database.

    docker exec -i stocks-trader-1 python - < deploy/trader/backfill_candles.py
    docker exec -i stocks-trader-1 python - --apply < deploy/trader/backfill_candles.py

Dry run by default: it fetches candles, checks alignment, conflicts and gaps, and prints the
report without writing anything. `--apply` stores new closed 4H candles and writes one
`candles.backfill` summary entry to the audit log.

What it does and does not do:
* Uses only the public unsigned `get_ohlc` endpoint (`credentials=None`); no API key or
  secret is read or transmitted, and no signed request can be sent.
* Never overwrites an existing candle: a differing candle is listed as a conflict and causes
  a non-zero exit code.
* Reports every missing 4H slot between the first and last stored candle rather than
  interpolating or patching gaps.
* The default start date (`2025-05-16`) and 365-day chunk size were measured on 2026-11-19
  and are not documented exchange guarantees (OQ-4).
"""

from __future__ import annotations

import argparse
import os
import sys
import time
from collections.abc import Callable
from datetime import UTC, date, datetime
from typing import Any

from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from aidss_trader.audit import AuditLogger
from aidss_trader.connector.client import IndodaxClient, canonical
from aidss_trader.connector.port import ExchangeClient
from aidss_trader.connector.throttle import Throttle
from aidss_trader.market_data.backfill import TIMEFRAME, PairBackfill, backfill_pair
from aidss_trader.runtime.assembly import (
    CLIENT_TIMEOUT_S,
    CLOCK_CHECK_INTERVAL_S,
    MAX_SKEW_MS,
    THROTTLE_HEADROOM,
)
from aidss_trader.runtime.settings_store import get_allowlist

DEFAULT_START = datetime(2025, 5, 16, 0, 0, tzinfo=UTC)
ACTOR = "script:backfill_candles"


def _utc(value: datetime) -> datetime:
    return value.replace(tzinfo=UTC) if value.tzinfo is None else value.astimezone(UTC)


def _parse_utc(raw: str) -> datetime:
    text = raw.strip()
    try:
        if len(text) == 10 and text[4] == "-" and text[7] == "-":
            parsed_date = date.fromisoformat(text)
            return datetime(parsed_date.year, parsed_date.month, parsed_date.day, tzinfo=UTC)
        parsed = datetime.fromisoformat(text.replace("Z", "+00:00"))
        return _utc(parsed)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"invalid UTC date/timestamp {raw!r}: {exc}") from None


def _parse_pairs(raw: list[str] | None) -> list[str] | None:
    if not raw:
        return None
    out: list[str] = []
    for item in raw:
        for token in item.split(","):
            cleaned = token.strip()
            if cleaned:
                out.append(canonical(cleaned))
    return out or None


def _build_public_client() -> ExchangeClient:
    public_url = os.environ.get("AIDSS_TRADER_PUBLIC_BASE_URL")
    if not public_url:
        raise SystemExit("AIDSS_TRADER_PUBLIC_BASE_URL is required")
    exchange_url = os.environ.get("AIDSS_TRADER_EXCHANGE_BASE_URL") or public_url
    return IndodaxClient(
        exchange_base_url=exchange_url,
        public_base_url=public_url,
        credentials=None,
        throttle=Throttle(THROTTLE_HEADROOM),
        timeout_s=CLIENT_TIMEOUT_S,
        clock_check_interval_s=CLOCK_CHECK_INTERVAL_S,
        max_skew_ms=MAX_SKEW_MS,
    )


def _audit_payload(
    results: list[PairBackfill],
    start: datetime,
    end: datetime,
) -> dict[str, Any]:
    return {
        "timeframe": TIMEFRAME,
        "start": _utc(start).isoformat(),
        "end": _utc(end).isoformat(),
        "pairs": [r.pair for r in results],
        "counts": {
            r.pair: {
                "inserted": r.inserted,
                "duplicates": r.duplicates,
                "count": r.count,
                "first": r.first.isoformat() if r.first else None,
                "last": r.last.isoformat() if r.last else None,
                "rejected": len(r.rejected),
            }
            for r in results
        },
        "conflicts": {
            r.pair: [ts.isoformat() for ts in r.conflicts] for r in results if r.conflicts
        },
        "gaps": {r.pair: [ts.isoformat() for ts in r.gaps] for r in results if r.gaps},
    }


def _print_report(
    results: list[PairBackfill],
    *,
    apply: bool,
    out: Callable[[str], None],
) -> None:
    out(
        f"{'pair':<12}{'new':>7}{'dup':>7}{'conf':>6}{'rej':>5}"
        f"{'total':>7}{'gaps':>6}  {'first':<25}  {'last'}"
    )
    for r in results:
        first_s = r.first.isoformat() if r.first else "-"
        last_s = r.last.isoformat() if r.last else "-"
        out(
            f"{r.pair:<12}{r.inserted:>7}{r.duplicates:>7}{len(r.conflicts):>6}"
            f"{len(r.rejected):>5}{r.count:>7}{len(r.gaps):>6}  {first_s:<25}  {last_s}"
        )
    for r in results:
        if r.conflicts:
            listed = ", ".join(ts.isoformat() for ts in r.conflicts)
            out(f"CONFLICT {r.pair}: {len(r.conflicts)} existing candle(s) differed: {listed}")
        if r.rejected:
            listed = ", ".join(f"{ts.isoformat()} ({reason})" for ts, reason in r.rejected)
            out(f"REJECTED {r.pair}: {len(r.rejected)} candle(s): {listed}")
        if r.gaps:
            listed = ", ".join(ts.isoformat() for ts in r.gaps)
            out(f"GAPS {r.pair}: {len(r.gaps)} missing 4H slot(s): {listed}")

    total_new = sum(r.inserted for r in results)
    total_dup = sum(r.duplicates for r in results)
    total_conflicts = sum(len(r.conflicts) for r in results)
    total_gaps = sum(len(r.gaps) for r in results)
    mode_note = (
        "APPLIED and audited (candles.backfill)."
        if apply
        else "DRY RUN: nothing was written. Add --apply to write."
    )
    out(
        f"{len(results)} pair(s), {total_new} new, {total_dup} duplicates, "
        f"{total_conflicts} conflicts, {total_gaps} gaps. {mode_note}"
    )


def run(
    session: Session,
    client: ExchangeClient,
    *,
    pairs: list[str] | None = None,
    start: datetime = DEFAULT_START,
    end: datetime | None = None,
    now: datetime | None = None,
    apply: bool = False,
    chunk_days: int = 365,
    pause_s: float = 1.0,
    sleep: Callable[[float], None] = time.sleep,
    out: Callable[[str], None] = print,
) -> list[PairBackfill]:
    chosen = pairs or list(get_allowlist(session).pairs)
    if not chosen:
        raise SystemExit("no pairs: the allowlist names none and none were given")
    targets = sorted({canonical(p) for p in chosen})

    effective_now = _utc(now) if now is not None else datetime.now(UTC)
    effective_end = _utc(end) if end is not None else effective_now
    effective_start = _utc(start)

    def _execute() -> list[PairBackfill]:
        out_rows: list[PairBackfill] = []
        for idx, pair in enumerate(targets):
            if idx > 0 and pause_s > 0:
                sleep(pause_s)
            out_rows.append(
                backfill_pair(
                    session,
                    client,
                    pair,
                    effective_start,
                    effective_end,
                    now=effective_now,
                    chunk_days=chunk_days,
                    pause_s=pause_s,
                    sleep=sleep,
                )
            )
        return out_rows

    if not apply:
        # Roll back the savepoint after running the exact same ingest and gap checks so dry
        # runs report accurately without persisting anything or altering pre-existing rows.
        savepoint = session.begin_nested()
        try:
            results = _execute()
        finally:
            savepoint.rollback()
    else:
        results = _execute()
        AuditLogger(session).record(
            actor=ACTOR,
            action="candles.backfill",
            subject_type="candles",
            subject_id=TIMEFRAME,
            after=_audit_payload(results, effective_start, effective_end),
            at=effective_now,
        )
        session.commit()

    _print_report(results, apply=apply, out=out)
    return results


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument(
        "--apply",
        action="store_true",
        help="Write new candles and record a candles.backfill audit entry (default: dry run).",
    )
    parser.add_argument(
        "--pairs",
        nargs="+",
        default=None,
        help="Pairs to backfill (comma or space separated). Defaults to the allowlist.",
    )
    parser.add_argument(
        "--start",
        type=_parse_utc,
        default=DEFAULT_START,
        help="UTC start date or ISO timestamp (default: 2025-05-16).",
    )
    parser.add_argument(
        "--end",
        type=_parse_utc,
        default=None,
        help="UTC end date or ISO timestamp (default: now).",
    )
    parser.add_argument(
        "--chunk-days",
        type=int,
        default=365,
        help="Maximum days requested per get_ohlc call (default: 365).",
    )
    parser.add_argument(
        "--pause-s",
        type=float,
        default=1.0,
        help="Minimum pause in seconds between consecutive OHLC calls (default: 1.0).",
    )
    return parser


def main(
    argv: list[str],
    *,
    session: Session | None = None,
    client: ExchangeClient | None = None,
    now: datetime | None = None,
    sleep: Callable[[float], None] = time.sleep,
    out: Callable[[str], None] = print,
) -> int:
    args = _build_parser().parse_args(argv[1:])
    pairs = _parse_pairs(args.pairs)
    active_client = client if client is not None else _build_public_client()

    if session is not None:
        results = run(
            session,
            active_client,
            pairs=pairs,
            start=args.start,
            end=args.end,
            now=now,
            apply=args.apply,
            chunk_days=args.chunk_days,
            pause_s=args.pause_s,
            sleep=sleep,
            out=out,
        )
    else:
        db_url = os.environ.get("AIDSS_TRADER_DATABASE_URL")
        if not db_url:
            raise SystemExit("AIDSS_TRADER_DATABASE_URL is required")
        engine = create_engine(db_url)
        try:
            with sessionmaker(engine, expire_on_commit=False)() as owned_session:
                results = run(
                    owned_session,
                    active_client,
                    pairs=pairs,
                    start=args.start,
                    end=args.end,
                    now=now,
                    apply=args.apply,
                    chunk_days=args.chunk_days,
                    pause_s=args.pause_s,
                    sleep=sleep,
                    out=out,
                )
        finally:
            engine.dispose()

    return 1 if any(r.conflicts for r in results) else 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
