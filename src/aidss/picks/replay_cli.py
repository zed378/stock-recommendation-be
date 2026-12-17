"""Owner CLI for stock-pick replay inspection, enqueueing, and status checks.

Runnable as ``python -m aidss.picks.replay_cli`` with three subcommands only:
- ``show``: validate and print a frozen registration JSON file and its fingerprint.
- ``start``: refuse unless ``stock_pick_replay_enabled`` is true, validate the
  registration, and enqueue a ``stock_picks.replay`` job with a deterministic
  idempotency key (it admits no run itself; the worker job does admission).
- ``status``: read-only view of a run's status, checkpoint, counts, and recent
  audit events.

No subcommand deletes or modifies evidence. Every subcommand prints the
simulation notice and redacts credentials and connection strings.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections.abc import Callable, Iterator, Mapping, Sequence
from contextlib import AbstractContextManager, contextmanager
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from aidss.config import get_settings
from aidss.db.base import get_sessionmaker, session_scope
from aidss.jobs import queue as job_queue
from aidss.jobs.queue import EnqueueResult
from aidss.observability.logging import REDACTED, redact
from aidss.picks import store
from aidss.picks.registration import Registration, RegistrationError, registration_from_mapping

SIMULATION_NOTICE = "Simulation from public records; not investment advice."
REPLAY_JOB_TYPE = "stock_picks.replay"
MAX_DEDUP_KEY_LENGTH = 200
DEFAULT_AUDIT_LIMIT = 10

_SENSITIVE_SETTINGS = (
    "database_url",
    "jwt_secret",
    "ai_api_key",
    "finnhub_api_key",
    "alphavantage_api_key",
    "eodhd_api_key",
    "idx_proxy_url",
)


def replay_dedup_key(request_key: str) -> str:
    return f"stock-pick-replay:{request_key}:0"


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


def _validate_request_key(raw: str) -> str:
    key = raw.strip()
    if not key:
        raise ValueError("request_key must be a non-empty string")
    if any(ch.isspace() for ch in key):
        raise ValueError("request_key must not contain whitespace")
    if len(replay_dedup_key(key)) > MAX_DEDUP_KEY_LENGTH:
        raise ValueError("request_key is too long for the queue dedup_key column")
    return key


def load_registration(path: Path | str) -> Registration:
    """Read and validate a frozen registration JSON file, failing closed on any error."""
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


@contextmanager
def _readonly_session_scope() -> Iterator[Session]:
    """Open a database session for read-only queries and close without committing."""
    session = get_sessionmaker()()
    try:
        yield session
    finally:
        session.close()


def _format_field_value(value: Any) -> str:
    if isinstance(value, (list, dict)):
        return json.dumps(value, separators=(",", ":"))
    return str(value)


def _format_timestamp(value: Any) -> str:
    if value is None:
        return "none"
    iso = getattr(value, "isoformat", None)
    return iso() if callable(iso) else str(value)


def _positive_int_arg(raw: str) -> int:
    try:
        value = int(raw)
    except ValueError:
        raise argparse.ArgumentTypeError("must be a positive integer") from None
    if value < 1:
        raise argparse.ArgumentTypeError("must be at least 1")
    return value


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m aidss.picks.replay_cli",
        description="Owner CLI for stock-pick replay (show, start, status; no delete or edit).",
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    show_p = subparsers.add_parser(
        "show",
        help="Validate a registration JSON file and print every field and its fingerprint.",
    )
    show_p.add_argument(
        "path",
        nargs="?",
        default=None,
        help="Path to the registration JSON file.",
    )
    show_p.add_argument(
        "--registration",
        dest="registration_opt",
        default=None,
        help="Path to the registration JSON file.",
    )

    start_p = subparsers.add_parser(
        "start",
        help="Validate registration and enqueue a stock_picks.replay job when enabled.",
    )
    start_p.add_argument(
        "--request-key",
        required=True,
        help="Unique idempotency key for this replay run.",
    )
    start_p.add_argument(
        "--registration",
        required=True,
        help="Path to the frozen registration JSON file.",
    )

    status_p = subparsers.add_parser(
        "status",
        help="Read-only inspection of a replay run's status, checkpoint, counts, and audit events.",
    )
    status_p.add_argument(
        "--request-key",
        required=True,
        help="Request key of the replay run to inspect.",
    )
    status_p.add_argument(
        "--audit-limit",
        type=_positive_int_arg,
        default=DEFAULT_AUDIT_LIMIT,
        help=f"Maximum number of recent audit events to print (default: {DEFAULT_AUDIT_LIMIT}).",
    )

    return parser


def _resolve_show_path(args: argparse.Namespace, settings: Any | None) -> str:
    positional = args.path
    flagged = args.registration_opt
    if positional and flagged and positional != flagged:
        raise RegistrationError("provide either a positional path or --registration, not two paths")
    chosen = flagged or positional
    if not chosen:
        configured = getattr(settings, "stock_pick_registration_path", None)
        if isinstance(configured, str) and configured.strip():
            chosen = configured.strip()
    if not chosen:
        raise RegistrationError("registration path is required (pass PATH or --registration PATH)")
    return chosen


def _cmd_show(
    args: argparse.Namespace,
    *,
    settings: Any | None,
    out: Callable[[str], None],
    err: Callable[[str], None],
) -> int:
    try:
        reg_path = _resolve_show_path(args, settings)
        reg = load_registration(reg_path)
    except RegistrationError as exc:
        err(f"Refused: {_sanitize(str(exc), settings)}")
        return 1

    for key, value in reg.canonical().items():
        out(f"{key}: {_format_field_value(value)}")
    out(f"fingerprint: {reg.fingerprint()}")
    return 0


def _cmd_start(
    args: argparse.Namespace,
    *,
    settings: Any,
    session_factory: Callable[[], AbstractContextManager[Session]],
    enqueue_fn: Callable[..., EnqueueResult],
    out: Callable[[str], None],
    err: Callable[[str], None],
) -> int:
    enabled = getattr(settings, "stock_pick_replay_enabled", False) is True
    if not enabled:
        err(
            "Refused: stock_pick_replay_enabled is disabled "
            "(set AIDSS_STOCK_PICK_REPLAY_ENABLED=true on the worker before starting)."
        )
        return 1

    try:
        request_key = _validate_request_key(args.request_key)
    except ValueError as exc:
        err(f"Refused: {_sanitize(str(exc), settings)}")
        return 1

    try:
        reg = load_registration(args.registration)
    except RegistrationError as exc:
        err(f"Refused: {_sanitize(str(exc), settings)}")
        return 1

    dedup_key = replay_dedup_key(request_key)
    try:
        with session_factory() as session:
            result = enqueue_fn(
                session,
                REPLAY_JOB_TYPE,
                {"request_key": request_key},
                dedup_key=dedup_key,
            )
    except Exception as exc:  # noqa: BLE001 - sanitize unexpected DB/queue errors
        err(f"Error enqueueing replay job: {_sanitize(f'{type(exc).__name__}: {exc}', settings)}")
        return 1

    state = "enqueued" if result.created else "deduplicated (already enqueued)"
    out(f"job_id: {result.job_id}")
    out(f"status: {state}")
    out(f"request_key: {request_key}")
    out(f"dedup_key: {dedup_key}")
    out(f"registration_fingerprint: {reg.fingerprint()}")
    return 0


def _cmd_status(
    args: argparse.Namespace,
    *,
    settings: Any | None,
    session_factory: Callable[[], AbstractContextManager[Session]],
    out: Callable[[str], None],
    err: Callable[[str], None],
) -> int:
    request_key = args.request_key.strip()
    if not request_key:
        err("Refused: request_key must be a non-empty string")
        return 1

    try:
        with session_factory() as session:
            run = store.get_run_by_request_key(session, request_key)
            if run is None:
                out(f"Unknown request_key: {request_key} (no replay run recorded yet).")
                return 1
            events = store.list_audit_events(session, run.id)
    except Exception as exc:  # noqa: BLE001 - sanitize unexpected DB errors
        err(f"Error reading replay status: {_sanitize(f'{type(exc).__name__}: {exc}', settings)}")
        return 1

    mode_val = run.mode.value if hasattr(run.mode, "value") else str(run.mode)
    status_val = run.status.value if hasattr(run.status, "value") else str(run.status)
    range_start = run.range_start.isoformat() if run.range_start else "none"
    range_end = run.range_end.isoformat() if run.range_end else "none"
    cutoff = run.source_cutoff_date.isoformat() if run.source_cutoff_date else "none"

    out(f"run_id: {run.id}")
    out(f"request_key: {run.request_key}")
    out(f"mode: {mode_val}")
    out(f"status: {status_val}")
    out(f"analysis_version: {run.analysis_version}")
    out(f"registration_fingerprint: {run.registration_fingerprint}")
    out(f"source_snapshot_fingerprint: {run.source_snapshot_fingerprint}")
    out(f"range: {range_start} to {range_end}")
    out(f"source_cutoff_date: {cutoff}")
    out(f"started_at: {_format_timestamp(run.started_at)}")
    out(f"finished_at: {_format_timestamp(run.finished_at)}")
    out(f"updated_at: {_format_timestamp(run.updated_at)}")
    out(
        "counts: "
        f"considered={run.considered_count} "
        f"completed={run.completed_count} "
        f"unresolved={run.unresolved_count} "
        f"excluded={run.excluded_count}"
    )
    if run.checkpoint is None:
        out("checkpoint: none")
    else:
        checkpoint_json = json.dumps(redact(run.checkpoint), sort_keys=True, default=str)
        out(f"checkpoint: {_sanitize(checkpoint_json, settings)}")
    if run.last_error:
        out(f"last_error: {_sanitize(run.last_error, settings)}")

    recent = events[-args.audit_limit :]
    out(f"audit_events: showing {len(recent)} of {len(events)}")
    for ev in recent:
        parts = [
            _format_timestamp(ev.occurred_at),
            ev.event_type,
            f"actor={ev.actor}",
        ]
        if ev.chunk_key:
            parts.append(f"chunk={ev.chunk_key}")
        if ev.error_classification:
            parts.append(f"error={_sanitize(ev.error_classification, settings)}")
        if ev.counts:
            counts_json = json.dumps(redact(ev.counts), sort_keys=True, default=str)
            parts.append(f"counts={_sanitize(counts_json, settings)}")
        out("  - " + " ".join(parts))
    return 0


def main(
    argv: Sequence[str] | None = None,
    *,
    settings: Any | None = None,
    session_factory: Callable[[], AbstractContextManager[Session]] | None = None,
    enqueue_fn: Callable[..., EnqueueResult] | None = None,
    out: Callable[[str], None] = print,
    err: Callable[[str], None] | None = None,
) -> int:
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else sys.argv[1:])
    err_out = err if err is not None else (lambda msg: print(msg, file=sys.stderr))

    out(SIMULATION_NOTICE)

    if args.command == "show":
        active_settings = settings
        if active_settings is None and not args.path and not args.registration_opt:
            active_settings = get_settings()
        return _cmd_show(args, settings=active_settings, out=out, err=err_out)

    if args.command == "start":
        active_settings = settings if settings is not None else get_settings()
        active_factory = session_factory if session_factory is not None else session_scope
        active_enqueue = enqueue_fn if enqueue_fn is not None else job_queue.enqueue
        return _cmd_start(
            args,
            settings=active_settings,
            session_factory=active_factory,
            enqueue_fn=active_enqueue,
            out=out,
            err=err_out,
        )

    if args.command == "status":
        active_factory = session_factory if session_factory is not None else _readonly_session_scope
        return _cmd_status(
            args,
            settings=settings,
            session_factory=active_factory,
            out=out,
            err=err_out,
        )

    err_out(f"Unknown command: {args.command}")
    return 2


if __name__ == "__main__":  # pragma: no cover - process entrypoint
    raise SystemExit(main())
