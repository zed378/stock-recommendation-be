"""Owner-run read-only bake-off for the selectable IDX browser fallback backends.

    python deploy/analysis/idx_browser_bakeoff.py
    python deploy/analysis/idx_browser_bakeoff.py --live --backend camoucat --repeats 10
    python deploy/analysis/idx_browser_bakeoff.py --live --backend moli --repeats 10
    python deploy/analysis/idx_browser_bakeoff.py --live --backend cloakbrowser --repeats 10

OWNER-RUN ONLY: agents never execute this script with `--live`.

* Without `--live`, it only prints the bake-off plan (no browser is launched and no network
  call is made).
* With `--live --backend NAME --repeats N`, it launches that single backend through the same
  `BrowserFetcher` the application uses (which enforces the one-session thread and file locks),
  requests the public IDX stock-summary endpoint (`/TradingSummary/GetStockSummary`) `N` times
  spaced by the adapter pacing (default `N=10`, hard cap `30`), prints one line per attempt
  (HTTP status, JSON ok yes/no, row count) plus a final pass rate, and exits non-zero whenever
  the pass rate is below 100%.
* It never prints headers, cookies, proxy URLs, or key values.

Scope note: IDX publishes this endpoint without login or paywall, but IDX terms prohibit
commercial redistribution; this tool remains personal research only.
"""

from __future__ import annotations

import argparse
import inspect
import math
import os
import re
import sys
import time
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any
from urllib.parse import unquote, urlsplit

BACKENDS: tuple[str, ...] = ("camoucat", "moli", "cloakbrowser")
DEFAULT_REPEATS = 10
MAX_REPEATS = 30
DEFAULT_TIMEOUT = 30.0
DEFAULT_PACING_SECONDS = 1.0

STOCK_SUMMARY_PATH = "/TradingSummary/GetStockSummary"
STOCK_SUMMARY_URL = f"https://www.idx.co.id/primary{STOCK_SUMMARY_PATH}"
STOCK_SUMMARY_REFERER = "https://www.idx.co.id/en/market-data/trading-summary/stock-summary/"

PROXY_URL_ENV = "AIDSS_IDX_PROXY_URL"
_SENSITIVE_ENV_TOKENS = ("KEY", "SECRET", "TOKEN", "PASSWORD", "COOKIE", "PROXY")
_SENSITIVE_HEADER_RE = re.compile(
    r"(?i)\b(authorization|cookie|set-cookie|referer|accept-language|x-api-key)\s*:\s*[^\r\n]+"
)


def _parse_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"invalid ISO date {raw!r}: {exc}") from None


def _parse_repeats(raw: str) -> int:
    try:
        value = int(raw)
    except ValueError:
        raise argparse.ArgumentTypeError(f"repeats must be an integer, got {raw!r}") from None
    if value < 1 or value > MAX_REPEATS:
        raise argparse.ArgumentTypeError(
            f"repeats must be between 1 and {MAX_REPEATS} (got {value})"
        )
    return value


def _parse_timeout(raw: str) -> float:
    try:
        value = float(raw)
    except ValueError:
        raise argparse.ArgumentTypeError(f"timeout must be a number, got {raw!r}") from None
    if not math.isfinite(value) or value <= 0:
        raise argparse.ArgumentTypeError("timeout must be a positive finite number")
    return value


def _default_target_date(today: date | None = None) -> date:
    """Most recent weekday (Mon-Fri), since weekends always return zero IDX rows."""
    day = today if today is not None else datetime.now(UTC).date()
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def _adapter_pacing_seconds() -> float:
    """Read `IDXMarketDataProvider.MIN_REQUEST_INTERVAL` lazily without importing optional deps."""
    try:
        from aidss.plugins.adapters.market_idx import IDXMarketDataProvider
    except Exception:  # noqa: BLE001
        return DEFAULT_PACING_SECONDS
    interval = getattr(IDXMarketDataProvider, "MIN_REQUEST_INTERVAL", DEFAULT_PACING_SECONDS)
    return float(interval) if isinstance(interval, (int, float)) and interval > 0 else 1.0


def _import_browser_fetcher() -> type[Any] | None:
    """Import `BrowserFetcher` lazily so dry-runs and environments without extras never fail."""
    try:
        from aidss.plugins.adapters.idx_browser import BrowserFetcher
    except Exception:  # noqa: BLE001
        return None
    return BrowserFetcher


def _fetcher_accepts_backend(fetcher_cls: type[Any]) -> bool:
    try:
        params = inspect.signature(fetcher_cls.__init__).parameters
    except (TypeError, ValueError):
        return False
    if "backend" in params:
        return True
    return any(p.kind == inspect.Parameter.VAR_KEYWORD for p in params.values())


def _scrub_sensitive(text: str, env: Mapping[str, str]) -> str:
    """Redact any key, proxy credential, cookie, or header value before anything is printed."""
    cleaned = _SENSITIVE_HEADER_RE.sub("<redacted-header>", text)
    for var_name, raw_value in env.items():
        upper = var_name.upper()
        if not any(token in upper for token in _SENSITIVE_ENV_TOKENS):
            continue
        secret = raw_value.strip()
        if not secret:
            continue
        cleaned = cleaned.replace(secret, "<redacted>")
        if "://" in secret:
            parts = urlsplit(secret)
            for part in (parts.username, parts.password):
                if part:
                    cleaned = cleaned.replace(part, "<redacted>")
                    cleaned = cleaned.replace(unquote(part), "<redacted>")
    return cleaned


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Owner-run read-only bake-off for IDX browser fallback backends "
            "(prints plan by default; pass --live --backend NAME to run against IDX)."
        )
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Launch the chosen backend and request the public IDX stock-summary endpoint.",
    )
    parser.add_argument(
        "--backend",
        choices=BACKENDS,
        default=None,
        help="Backend to evaluate (required with --live): camoucat, moli, or cloakbrowser.",
    )
    parser.add_argument(
        "--repeats",
        type=_parse_repeats,
        default=DEFAULT_REPEATS,
        help=f"Number of paced attempts (default {DEFAULT_REPEATS}, hard cap {MAX_REPEATS}).",
    )
    parser.add_argument(
        "--date",
        type=_parse_date,
        default=None,
        help="Trading date (YYYY-MM-DD) for GetStockSummary. Defaults to the latest weekday.",
    )
    parser.add_argument(
        "--timeout",
        type=_parse_timeout,
        default=DEFAULT_TIMEOUT,
        help=f"Per-request timeout in seconds (default {DEFAULT_TIMEOUT:.0f}).",
    )
    return parser


def _print_plan(
    *,
    backend: str | None,
    repeats: int,
    target_date: date,
    pacing: float,
    fetcher_cls: type[Any] | None,
    out: Callable[[str], None],
) -> None:
    if fetcher_cls is None:
        backend_support = "BrowserFetcher unavailable in this environment"
    elif _fetcher_accepts_backend(fetcher_cls):
        backend_support = "supported"
    else:
        backend_support = (
            "not yet supported in this worktree (merge pluggable BrowserFetcher before --live)"
        )
    out("mode: plan (dry-run; no browser launched, no network call made)")
    out(f"selectable_backends: {', '.join(BACKENDS)}")
    out(f"selected_backend: {backend or 'none (--backend NAME required with --live)'}")
    out(f"repeats: {repeats} (default {DEFAULT_REPEATS}, hard cap {MAX_REPEATS})")
    out(f"target_date: {target_date.isoformat()}")
    out(f"endpoint: {STOCK_SUMMARY_PATH}")
    out(f"pacing_seconds: {pacing:.1f} (IDXMarketDataProvider.MIN_REQUEST_INTERVAL)")
    out("session_rule: one browser session at a time (process thread lock + file session lock)")
    out("output_policy: status, json_ok, row count, pass rate only (no headers/cookies/proxy/keys)")
    out("pass_criterion: 100.0% pass rate (exit 0 on 100%, non-zero below 100%)")
    out(f"browser_fetcher_backend_arg: {backend_support}")
    out(
        "next: owner runs --live --backend <camoucat|moli|cloakbrowser> "
        f"--repeats {repeats} (one backend at a time)"
    )


def _evaluate_response(response: Any) -> tuple[str, bool, int, bool]:
    status_raw = getattr(response, "status_code", None)
    status_ok = isinstance(status_raw, int) and 200 <= status_raw < 300
    status_label = str(status_raw) if isinstance(status_raw, int) else "error"
    try:
        payload = response.json()
    except Exception:  # noqa: BLE001
        return status_label, False, 0, False
    if not isinstance(payload, dict) or not isinstance(payload.get("data"), list):
        return status_label, False, 0, False
    rows = sum(1 for row in payload["data"] if isinstance(row, dict))
    return status_label, True, rows, status_ok


def main(
    argv: Sequence[str] | None = None,
    *,
    env: Mapping[str, str] | None = None,
    out: Callable[[str], None] = print,
    clock: Callable[[], float] = time.monotonic,
    sleep: Callable[[float], None] = time.sleep,
) -> int:
    parser = _build_parser()
    args = parser.parse_args(list(argv) if argv is not None else sys.argv[1:])
    if args.live and not args.backend:
        parser.error("--backend is required when --live is set")

    active_env: Mapping[str, str] = os.environ if env is None else env
    target_date = args.date if args.date is not None else _default_target_date()
    pacing = _adapter_pacing_seconds()
    fetcher_cls = _import_browser_fetcher()

    if not args.live:
        _print_plan(
            backend=args.backend,
            repeats=args.repeats,
            target_date=target_date,
            pacing=pacing,
            fetcher_cls=fetcher_cls,
            out=out,
        )
        return 0

    if fetcher_cls is None:
        out("status: blocked (BrowserFetcher could not be imported)")
        return 1

    if not _fetcher_accepts_backend(fetcher_cls):
        out(
            "status: blocked (BrowserFetcher in this build does not accept the `backend` "
            "keyword argument yet; merge the pluggable-backend adapter change before --live)"
        )
        return 1

    proxy_url = (active_env.get(PROXY_URL_ENV) or "").strip() or None
    out(
        f"mode: live (backend={args.backend}, repeats={args.repeats}, "
        f"date={target_date.isoformat()})"
    )

    try:
        fetcher = fetcher_cls(
            backend=args.backend,
            headless=True,
            proxy_url=proxy_url,
            timeout=args.timeout,
            min_request_interval=pacing,
        )
    except TypeError:
        out(
            "status: blocked (BrowserFetcher rejected the `backend` keyword argument; "
            "verify backend-pluggable BrowserFetcher is installed)"
        )
        return 1
    except Exception as exc:  # noqa: BLE001 - never echo raw driver/proxy/key details
        safe_type = _scrub_sensitive(type(exc).__name__, active_env)
        out(f"status: error (failed to construct BrowserFetcher: {safe_type})")
        return 1

    params: dict[str, Any] = {
        "length": 2000,
        "start": 0,
        "date": target_date.strftime("%Y%m%d"),
    }
    headers: dict[str, str] = {
        "Accept": "application/json, text/plain, */*",
        "Accept-Language": "id-ID,id;q=0.9,en;q=0.8",
        "Referer": STOCK_SUMMARY_REFERER,
    }

    passed = 0
    last_attempt_at: float | None = None
    try:
        for attempt in range(1, args.repeats + 1):
            if last_attempt_at is not None and pacing > 0:
                elapsed = clock() - last_attempt_at
                if elapsed < pacing:
                    sleep(pacing - elapsed)
            last_attempt_at = clock()
            try:
                response = fetcher.get(STOCK_SUMMARY_URL, params, headers)
            except Exception:  # noqa: BLE001 - never print headers, cookies, proxy, or keys
                status_label, json_ok, rows, ok = "error", False, 0, False
            else:
                status_label, json_ok, rows, ok = _evaluate_response(response)
            if ok:
                passed += 1
            out(
                f"attempt {attempt}/{args.repeats}: "
                f"status={status_label} json_ok={'yes' if json_ok else 'no'} rows={rows}"
            )
    finally:
        close = getattr(fetcher, "close", None)
        if callable(close):
            close()

    pass_rate = (passed / args.repeats) * 100.0
    out(
        f"summary: backend={args.backend} passed={passed}/{args.repeats} pass_rate={pass_rate:.1f}%"
    )
    return 0 if passed == args.repeats else 1


if __name__ == "__main__":
    raise SystemExit(main())
