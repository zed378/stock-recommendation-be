"""Owner-run read-only check for the optional IDX CloakBrowser fallback.

    docker exec -i stocks-worker-1 python - < deploy/analysis/idx_browser_check.py
    docker exec -i stocks-worker-1 python - --live < deploy/analysis/idx_browser_check.py
    docker exec -i stocks-worker-1 python - --live --date 2026-12-16 \
        < deploy/analysis/idx_browser_check.py

OWNER-RUN ONLY: agents never execute this script. It is read-only and dry by design:

* Without `--live`, it makes **no network call**. It only checks whether `cloakbrowser` can be
  imported lazily, whether `CLOAKBROWSER_LICENSE_KEY` is set in the environment (never printing
  its value), and whether `idx_browser_fallback` is configured.
* With `--live`, it forces the IDX adapter (`IDXMarketDataProvider`) onto its CloakBrowser
  fallback path for one public, unauthenticated IDX stock-summary request
  (`/TradingSummary/GetStockSummary`) and prints the status and row count. Nothing is written
  to any database.

Scope note: IDX publishes this endpoint without login or paywall, but IDX terms prohibit
commercial redistribution; this check and fallback remain personal research only.
"""

from __future__ import annotations

import argparse
import importlib
import importlib.metadata
import os
import sys
from collections.abc import Callable, Mapping, Sequence
from datetime import UTC, date, datetime, timedelta
from typing import Any

LICENSE_KEY_ENV = "CLOAKBROWSER_LICENSE_KEY"
PROXY_URL_ENV = "AIDSS_IDX_PROXY_URL"


class _ForceFallbackResponse:
    """Synthetic HTTP 403 returned by the stub primary session so `--live` hits the fallback."""

    status_code = 403
    text = ""
    headers: dict[str, str] = {}

    def json(self) -> Any:
        raise ValueError("synthetic 403 to exercise the CloakBrowser fallback")


class _ForceFallbackSession:
    """Replaces the curl_cffi session during `--live` so only the fallback transport runs."""

    def get(
        self,
        url: str,
        params: dict[str, Any] | None = None,
        headers: dict[str, str] | None = None,
        **_kwargs: Any,
    ) -> _ForceFallbackResponse:
        del url, params, headers
        return _ForceFallbackResponse()

    def close(self) -> None:
        return None


def _parse_date(raw: str) -> date:
    try:
        return date.fromisoformat(raw.strip())
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"invalid ISO date {raw!r}: {exc}") from None


def _default_target_date(today: date | None = None) -> date:
    """Most recent weekday (Mon-Fri), since weekends always return zero IDX rows."""
    day = today if today is not None else datetime.now(UTC).date()
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day


def _check_cloakbrowser_import(
    importer: Callable[[str], Any] = importlib.import_module,
) -> tuple[bool, str | None]:
    """Import `cloakbrowser` lazily inside this function so dry runs work without it installed."""
    try:
        importer("cloakbrowser")
    except Exception as exc:  # noqa: BLE001 - report import failures cleanly
        return False, type(exc).__name__

    try:
        version = importlib.metadata.version("cloakbrowser")
    except importlib.metadata.PackageNotFoundError:
        version = None
    return True, version


def _is_license_key_set(env: Mapping[str, str]) -> bool:
    return bool((env.get(LICENSE_KEY_ENV) or "").strip())


def _fallback_setting_state() -> str:
    """Inspect `Settings.idx_browser_fallback` without mutating or opening any connection."""
    try:
        from aidss.config import Settings
    except Exception:  # noqa: BLE001
        return "unavailable"
    if "idx_browser_fallback" not in Settings.model_fields:
        return "unavailable"
    try:
        enabled = bool(Settings().idx_browser_fallback)
    except Exception:  # noqa: BLE001
        return "unavailable"
    return "true" if enabled else "false"


def _scrub_secrets(text: str, env: Mapping[str, str]) -> str:
    """Never echo the license key or proxy URL in output, even inside an exception message."""
    cleaned = text
    for var_name, placeholder in (
        (LICENSE_KEY_ENV, "<redacted-license-key>"),
        (PROXY_URL_ENV, "<redacted-proxy>"),
    ):
        secret = (env.get(var_name) or "").strip()
        if secret:
            cleaned = cleaned.replace(secret, placeholder)
    return cleaned


def _fetch_stock_summary_via_fallback(target_date: date) -> tuple[int, int]:
    """Fetch one public IDX stock-summary page through the adapter's browser fallback."""
    from aidss.config import Settings
    from aidss.plugins.adapters.market_idx import IDXMarketDataProvider

    if "idx_browser_fallback" not in Settings.model_fields:
        raise RuntimeError(
            "idx_browser_fallback is not defined on aidss.config.Settings in this build; "
            "merge the adapter fallback implementation before running --live"
        )

    settings = Settings(idx_browser_fallback=True)
    provider = IDXMarketDataProvider.from_settings(settings)
    # Bypass curl_cffi with a synthetic 403 so this check verifies the CloakBrowser fallback path.
    provider._session = _ForceFallbackSession()
    try:
        rows = provider.daily_trading_summary(target_date)
    finally:
        close = getattr(provider, "close", None)
        if callable(close):
            close()
    return 200, len(rows)


def _build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description=(
            "Owner-run read-only check for the optional IDX CloakBrowser fallback "
            "(dry by default; pass --live to fetch one public IDX stock-summary page)."
        )
    )
    parser.add_argument(
        "--live",
        action="store_true",
        help="Fetch one public IDX stock-summary page through the CloakBrowser fallback.",
    )
    parser.add_argument(
        "--date",
        type=_parse_date,
        default=None,
        help="Trading date (YYYY-MM-DD) for --live. Defaults to the latest weekday.",
    )
    return parser


def main(
    argv: Sequence[str] | None = None,
    *,
    env: Mapping[str, str] | None = None,
    out: Callable[[str], None] = print,
    importer: Callable[[str], Any] = importlib.import_module,
    live_fetcher: Callable[[date], tuple[int, int]] | None = None,
) -> int:
    args = _build_parser().parse_args(list(argv) if argv is not None else sys.argv[1:])
    active_env: Mapping[str, str] = os.environ if env is None else env

    importable, detail = _check_cloakbrowser_import(importer=importer)
    key_set = _is_license_key_set(active_env)
    setting_state = _fallback_setting_state()

    if importable:
        version_note = f" (version {detail})" if detail else ""
        out(f"cloakbrowser_importable: yes{version_note}")
    else:
        reason = f" ({detail})" if detail else ""
        out(f"cloakbrowser_importable: no{reason}")
    out(f"license_key_set: {'yes' if key_set else 'no'}")
    out(f"idx_browser_fallback_setting: {setting_state}")

    if not args.live:
        out("mode: dry-run (no network call made; pass --live to probe IDX through the fallback)")
        return 0

    if not importable:
        out("status: blocked (cloakbrowser is not importable; install the [cloak] extra first)")
        return 1
    if not key_set:
        out(f"status: blocked ({LICENSE_KEY_ENV} is not set in the runtime environment)")
        return 1

    target_date = args.date if args.date is not None else _default_target_date()
    out("mode: live (read-only public IDX stock-summary probe via fallback)")
    out(f"target_date: {target_date.isoformat()}")

    fetcher = live_fetcher if live_fetcher is not None else _fetch_stock_summary_via_fallback
    try:
        status, row_count = fetcher(target_date)
    except Exception as exc:  # noqa: BLE001
        message = _scrub_secrets(f"{type(exc).__name__}: {exc}", active_env)
        out("status: error")
        out(f"detail: {message}")
        return 1

    out(f"status: {status}")
    out(f"row_count: {row_count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
