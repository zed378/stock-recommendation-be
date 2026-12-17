"""Owner-run, read-only session completeness report for stock-pick replay.

    docker exec -i stocks-worker-1 python - \
        --registration deploy/analysis/stock_pick_registration.json \
        < deploy/analysis/stock_pick_session_report.py

    PYTHONPATH=src python deploy/analysis/stock_pick_session_report.py \
        --registration deploy/analysis/stock_pick_registration.json

OWNER-RUN ONLY, STRICTLY READ-ONLY:
- Uses the application's own session factory to run a single SELECT grouped by
  ``daily_trading_summaries.session_date``.
- Evaluates every stored session chronologically with
  ``aidss.picks.replay.session_completeness`` using the registration's
  ``completeness_pct`` and marks sessions inside ``[replay_start, replay_end]``.
- Writes nothing to the database and never prints connection strings or secrets.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import AbstractContextManager, contextmanager
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from aidss.config import get_settings
from aidss.db.base import get_sessionmaker
from aidss.db.models.asset import DailyTradingSummary
from aidss.observability.logging import REDACTED, redact
from aidss.picks.registration import Registration, RegistrationError, registration_from_mapping
from aidss.picks.replay import session_completeness

SIMULATION_NOTICE = "Simulation from public records; not investment advice."
DEFAULT_REGISTRATION_PATH = (
    Path(__file__).resolve().with_name("stock_pick_registration.json")
    if "__file__" in globals()
    else Path("deploy/analysis/stock_pick_registration.json")
)
PRIOR_WINDOW = 20

_SENSITIVE_SETTINGS = (
    "database_url",
    "jwt_secret",
    "ai_api_key",
    "finnhub_api_key",
    "alphavantage_api_key",
    "eodhd_api_key",
    "idx_proxy_url",
)


@dataclass(frozen=True, slots=True)
class SessionVerdictRow:
    session_date: date
    row_count: int
    median_prev_20: Decimal | None
    threshold: Decimal | None
    verdict: str  # "complete" | "held_back" | "not_certifiable"
    reason: str
    in_range: bool


@dataclass(frozen=True, slots=True)
class ReportTotals:
    total_sessions: int
    complete: int
    held_back: int
    not_certifiable: int
    in_range_total: int
    in_range_complete: int
    in_range_held_back: int
    in_range_not_certifiable: int


_DSN_PATTERN = re.compile(r"(?i)\b(?:postgres(?:ql)?(?:\+\w+)?|sqlite(?:\+\w+)?)://\S+")


def _sanitize(text: str, settings: Any | None = None) -> str:
    cleaned = text
    if settings is not None:
        for attr in _SENSITIVE_SETTINGS:
            secret = getattr(settings, attr, None)
            if isinstance(secret, str) and secret.strip():
                cleaned = cleaned.replace(secret, REDACTED)
    cleaned = _DSN_PATTERN.sub(REDACTED, cleaned)
    return str(redact(cleaned))


def _load_registration(path: Path | str) -> Registration:
    file_path = Path(path)
    try:
        text = file_path.read_text(encoding="utf-8")
    except OSError as exc:
        raise RegistrationError(f"cannot read registration file: {exc.strerror or exc}") from None
    try:
        raw = json.loads(text)
    except json.JSONDecodeError as exc:
        raise RegistrationError(f"registration file is not valid JSON: {exc.msg}") from None
    if not isinstance(raw, Mapping):
        raise RegistrationError("registration file must contain a JSON object")
    return registration_from_mapping(raw)


def _median_last_20(prior_counts: Sequence[int]) -> Decimal | None:
    if len(prior_counts) < PRIOR_WINDOW:
        return None
    ordered = sorted(prior_counts[-PRIOR_WINDOW:])
    return (Decimal(ordered[9]) + Decimal(ordered[10])) / Decimal(2)


def _verdict_label(complete: bool, reason: str) -> str:
    if complete:
        return "complete"
    if reason == "insufficient_prior_sessions":
        return "not_certifiable"
    return "held_back"


def evaluate_sessions(
    session_counts: Sequence[tuple[date, int]],
    registration: Registration,
) -> tuple[list[SessionVerdictRow], ReportTotals]:
    """Classify each stored session chronologically against the prior-20 median."""
    prior_counts: list[int] = []
    rows: list[SessionVerdictRow] = []

    complete = held_back = not_certifiable = 0
    in_range_total = in_range_complete = in_range_held_back = in_range_not_certifiable = 0

    for session_date, row_count in sorted(session_counts, key=lambda item: item[0]):
        median_20 = _median_last_20(prior_counts)
        result = session_completeness(row_count, prior_counts, registration.completeness_pct)
        verdict = _verdict_label(result.complete, result.reason)
        in_range = registration.replay_start <= session_date <= registration.replay_end

        if verdict == "complete":
            complete += 1
            if in_range:
                in_range_complete += 1
        elif verdict == "not_certifiable":
            not_certifiable += 1
            if in_range:
                in_range_not_certifiable += 1
        else:
            held_back += 1
            if in_range:
                in_range_held_back += 1

        if in_range:
            in_range_total += 1

        rows.append(
            SessionVerdictRow(
                session_date=session_date,
                row_count=row_count,
                median_prev_20=median_20,
                threshold=result.threshold,
                verdict=verdict,
                reason=result.reason,
                in_range=in_range,
            )
        )
        prior_counts.append(row_count)

    totals = ReportTotals(
        total_sessions=len(rows),
        complete=complete,
        held_back=held_back,
        not_certifiable=not_certifiable,
        in_range_total=in_range_total,
        in_range_complete=in_range_complete,
        in_range_held_back=in_range_held_back,
        in_range_not_certifiable=in_range_not_certifiable,
    )
    return rows, totals


def fetch_session_counts(session: Session) -> list[tuple[date, int]]:
    """Read-only SELECT of row counts per stored DailyTradingSummary session_date."""
    stmt = (
        select(
            DailyTradingSummary.session_date,
            func.count(DailyTradingSummary.id),
        )
        .group_by(DailyTradingSummary.session_date)
        .order_by(DailyTradingSummary.session_date.asc())
    )
    return [(row[0], int(row[1])) for row in session.execute(stmt).all()]


@contextmanager
def _readonly_session_scope() -> Iterator[Session]:
    """Open an application session and close it without committing anything."""
    session = get_sessionmaker()()
    try:
        yield session
    finally:
        session.close()


def _format_decimal(value: Decimal | None) -> str:
    if value is None:
        return "-"
    normalized = value.normalize()
    text = format(normalized, "f")
    return text


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Owner-run, read-only session completeness report for daily_trading_summaries "
            "against a frozen stock-pick replay registration."
        )
    )
    parser.add_argument(
        "--registration",
        default=None,
        help=(
            "Path to the registration JSON file "
            "(defaults to stock_pick_registration_path setting or "
            "deploy/analysis/stock_pick_registration.json)."
        ),
    )
    return parser


def _resolve_registration_path(cli_path: str | None, settings: Any | None) -> Path:
    if cli_path:
        return Path(cli_path)
    configured = getattr(settings, "stock_pick_registration_path", None)
    if isinstance(configured, str) and configured.strip():
        return Path(configured.strip())
    return DEFAULT_REGISTRATION_PATH


def main(
    argv: Sequence[str] | None = None,
    *,
    settings: Any | None = None,
    session_factory: Callable[[], AbstractContextManager[Session]] | None = None,
    out: Callable[[str], None] = print,
    err: Callable[[str], None] | None = None,
) -> int:
    args = _build_parser().parse_args(list(argv) if argv is not None else sys.argv[1:])
    err_out = err if err is not None else (lambda msg: print(msg, file=sys.stderr))

    out(SIMULATION_NOTICE)

    active_settings = settings
    if active_settings is None and args.registration is None:
        active_settings = get_settings()

    reg_path = _resolve_registration_path(args.registration, active_settings)
    try:
        registration = _load_registration(reg_path)
    except RegistrationError as exc:
        err_out(f"Refused: {_sanitize(str(exc), active_settings)}")
        return 1

    active_factory = session_factory if session_factory is not None else _readonly_session_scope
    try:
        with active_factory() as session:
            session_counts = fetch_session_counts(session)
    except Exception as exc:  # noqa: BLE001 - sanitize unexpected DB errors
        err_out(
            "Error reading daily_trading_summaries: "
            f"{_sanitize(f'{type(exc).__name__}: {exc}', active_settings)}"
        )
        return 1

    rows, totals = evaluate_sessions(session_counts, registration)

    out(f"analysis_version: {registration.analysis_version}")
    out(f"registration_fingerprint: {registration.fingerprint()}")
    out(f"completeness_pct: {registration.completeness_pct}")
    out(
        "replay_range: "
        f"{registration.replay_start.isoformat()} to {registration.replay_end.isoformat()}"
    )
    out(
        "session_date  rows  median_20  threshold  verdict          "
        "reason                       range"
    )
    for row in rows:
        marker = "in_range" if row.in_range else "-"
        out(
            f"{row.session_date.isoformat()}  "
            f"{row.row_count:>4d}  "
            f"{_format_decimal(row.median_prev_20):>9s}  "
            f"{_format_decimal(row.threshold):>9s}  "
            f"{row.verdict:<15s}  "
            f"{row.reason:<27s}  "
            f"{marker}"
        )

    out("totals:")
    out(f"  total_sessions: {totals.total_sessions}")
    out(f"  complete: {totals.complete}")
    out(f"  held_back: {totals.held_back}")
    out(f"  not_certifiable: {totals.not_certifiable}")
    out(f"  in_range_total: {totals.in_range_total}")
    out(f"  in_range_complete: {totals.in_range_complete}")
    out(f"  in_range_held_back: {totals.in_range_held_back}")
    out(f"  in_range_not_certifiable: {totals.in_range_not_certifiable}")
    return 0


if __name__ == "__main__":  # pragma: no cover - process entrypoint
    raise SystemExit(main())
