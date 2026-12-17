"""Optional browser transport for public IDX research; no license material is handled here."""

from __future__ import annotations

import json
import math
import os
import tempfile
import threading
import time
from collections.abc import Callable
from concurrent.futures import Future
from contextlib import ExitStack
from dataclasses import dataclass
from queue import Queue
from typing import Any, ClassVar
from urllib.parse import unquote, urlencode, urlsplit

from aidss.plugins.adapters.market_idx import IDXMarketDataProvider, _checked_proxy
from aidss.plugins.errors import ProviderUnavailableError

_FETCH = """async ({url, headers, timeout_ms}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout_ms);
    try {
        const response = await fetch(url, {
            headers, referrer: headers.Referer,
            credentials: 'same-origin', signal: controller.signal
        });
        return {status: response.status, text: await response.text()};
    } finally {
        clearTimeout(timer);
    }
}"""


def _try_lock(handle: Any) -> bool:
    """Non-blocking exclusive lock on an open file; False when someone else holds it."""
    try:
        if os.name == "nt":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_NBLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_EX | fcntl.LOCK_NB)
    except OSError:
        return False
    return True


def _unlock(handle: Any) -> None:
    try:
        if os.name == "nt":
            import msvcrt

            handle.seek(0)
            msvcrt.locking(handle.fileno(), msvcrt.LK_UNLCK, 1)
        else:
            import fcntl

            fcntl.flock(handle.fileno(), fcntl.LOCK_UN)
    finally:
        handle.close()


class _ManagedBrowser:
    def __init__(self, browser: Any, cleanup: Callable[[], None]) -> None:
        self._browser = browser
        self._cleanup = cleanup

    def new_page(self) -> Any:
        return self._browser.new_page()

    def close(self) -> None:
        self._cleanup()


def _launch_cloakbrowser(**options: Any) -> Any:
    options.pop("cdp_url")
    try:
        from cloakbrowser import launch
    except ImportError:
        raise ProviderUnavailableError(
            "idx",
            "browser fallback requires cloakbrowser (pip install cloakbrowser)",
            retryable=False,
        ) from None
    return launch(**options)


def _launch_camoucat(**options: Any) -> Any:
    options.pop("cdp_url")
    options.pop("timeout")
    proxy = options.get("proxy")
    if proxy:
        parts = urlsplit(proxy)
        if parts.scheme not in {"http", "https", "socks5"}:
            raise ProviderUnavailableError(
                "idx",
                "Camoucat proxy scheme is not supported; use http, https or socks5",
                retryable=False,
            )
        host = f"[{parts.hostname}]" if ":" in parts.hostname else parts.hostname
        port = f":{parts.port}" if parts.port is not None else ""
        options["proxy"] = {"server": f"{parts.scheme}://{host}{port}"}
        if parts.username is not None:
            options["proxy"]["username"] = unquote(parts.username)
        if parts.password is not None:
            options["proxy"]["password"] = unquote(parts.password)
    try:
        from camoucat import Camoucat
    except ImportError:
        raise ProviderUnavailableError(
            "idx",
            'browser fallback requires camoucat (pip install -U "camoucat[geoip]"; '
            "then camoucat fetch)",
            retryable=False,
        ) from None
    stack = ExitStack()
    try:
        browser = stack.enter_context(Camoucat(**options))
    except BaseException:
        stack.close()
        raise
    return _ManagedBrowser(browser, stack.close)


def _checked_cdp_url(url: str) -> str:
    try:
        parts = urlsplit(url)
        valid = (
            parts.scheme in {"http", "https", "ws", "wss"}
            and parts.hostname in {"127.0.0.1", "localhost", "::1"}
            and parts.username is None
            and parts.password is None
            and not parts.fragment
            and (parts.port is None or parts.port > 0)
        )
    except ValueError:
        valid = False
    if not valid:
        raise ValueError(
            "Moli CDP URL must use http(s) or ws(s) on loopback (127.0.0.1, localhost, ::1)"
        )
    return url


def _launch_moli(**options: Any) -> Any:
    if options.get("proxy"):
        raise ProviderUnavailableError(
            "idx",
            "Moli proxy configuration is not supported; configure the owner-started process",
            retryable=False,
        )
    try:
        from playwright.sync_api import sync_playwright
    except ImportError:
        raise ProviderUnavailableError(
            "idx",
            "Moli browser fallback requires playwright (pip install playwright); "
            "start Moli separately",
            retryable=False,
        ) from None
    playwright = sync_playwright().start()
    try:
        browser = playwright.chromium.connect_over_cdp(
            options["cdp_url"], timeout=options["timeout"]
        )
    except BaseException:
        playwright.stop()
        raise

    def disconnect() -> None:
        # Stop Playwright's client transport only; Browser.close may terminate the remote process.
        playwright.stop()

    return _ManagedBrowser(browser, disconnect)


_BACKEND_LAUNCHERS: dict[str, Callable[..., Any]] = {
    "cloakbrowser": _launch_cloakbrowser,
    "camoucat": _launch_camoucat,
    "moli": _launch_moli,
}


@dataclass(frozen=True, slots=True)
class BrowserResponse:
    status_code: int
    text: str

    def json(self) -> Any:
        return json.loads(self.text)


class BrowserFetcher:
    """One thread owns Playwright; a deadline or failure cap disables the process fallback."""

    _disabled: ClassVar[bool] = False

    def __init__(
        self,
        *,
        backend: str = "cloakbrowser",
        cdp_url: str = "http://127.0.0.1:9222",
        headless: bool = True,
        proxy_url: str | None = None,
        timeout: float = 30.0,
        max_consecutive_failures: int = 3,
        browser_factory: Callable[..., Any] | None = None,
        min_request_interval: float | None = None,
        sleep: Callable[[float], None] = time.sleep,
        clock: Callable[[], float] = time.monotonic,
        session_lock_path: str | None = None,
    ) -> None:
        if not math.isfinite(timeout) or timeout <= 0 or max_consecutive_failures < 1:
            raise ValueError("browser timeout and failure cap must be positive")
        if backend not in _BACKEND_LAUNCHERS:
            raise ValueError("browser backend must be one of: cloakbrowser, camoucat, moli")
        self._backend = backend
        self._cdp_url = _checked_cdp_url(cdp_url) if backend == "moli" else cdp_url
        self._headless = headless
        self._proxy_url = _checked_proxy(proxy_url)
        self._timeout = timeout
        self._max_failures = max_consecutive_failures
        self._factory = browser_factory
        self._interval = (
            IDXMarketDataProvider.MIN_REQUEST_INTERVAL
            if min_request_interval is None
            else min_request_interval
        )
        self._sleep = sleep
        self._clock = clock
        self._last_request_at: float | None = None
        self._browser: Any = None
        self._page: Any = None
        self._landed = False
        self._failures = 0
        self._closed = False
        # The owner requires one session across all backends sharing this lock file.
        self._session_lock_path = session_lock_path or os.path.join(
            tempfile.gettempdir(), "aidss-idx-browser.lock"
        )
        self._session_handle: Any = None
        self._lock = threading.Lock()
        self._tasks: Queue[tuple[Callable[[], BrowserResponse], Future] | None] = Queue()
        self._thread: threading.Thread | None = None

    def _remaining_ms(self, deadline: float) -> float:
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            raise TimeoutError
        return remaining * 1000

    def _pace(self) -> None:
        if self._last_request_at is not None:
            remaining = self._interval - (self._clock() - self._last_request_at)
            if remaining > 0:
                self._sleep(remaining)
        self._last_request_at = self._clock()

    def _take_session_lock(self) -> None:
        if self._session_handle is not None:
            return
        handle = open(self._session_lock_path, "a+b")  # noqa: SIM115 - held for the session
        if not _try_lock(handle):
            handle.close()
            raise ProviderUnavailableError(
                "idx", "another browser session is already active; retry later", retryable=True
            )
        self._session_handle = handle

    def _release_session_lock(self) -> None:
        handle, self._session_handle = self._session_handle, None
        if handle is not None:
            _unlock(handle)

    def _request(self, url: str, headers: dict[str, str], deadline: float) -> BrowserResponse:
        if self._browser is None:
            self._take_session_lock()
            factory = self._factory or _BACKEND_LAUNCHERS[self._backend]
            options: dict[str, Any] = {
                "headless": self._headless,
                "timeout": self._remaining_ms(deadline),
            }
            if self._proxy_url:
                options["proxy"] = self._proxy_url
            if self._factory is None:
                options["cdp_url"] = self._cdp_url
            try:
                self._browser = factory(**options)
                self._page = self._browser.new_page()
            except BaseException:
                # A launch that failed must not keep the one-session lock for a
                # browser that does not exist.
                self._browser = None
                self._page = None
                self._release_session_lock()
                raise
        if not self._landed:
            self._pace()
            self._page.goto(
                "https://www.idx.co.id/",
                wait_until="networkidle",
                timeout=self._remaining_ms(deadline),
            )
            self._landed = True
        self._pace()
        result = self._page.evaluate(
            _FETCH,
            {"url": url, "headers": headers, "timeout_ms": self._remaining_ms(deadline)},
        )
        response = BrowserResponse(status_code=result["status"], text=result["text"])
        if not 200 <= response.status_code < 300:
            raise ValueError("browser HTTP refusal")
        response.json()
        return response

    def _work(self) -> None:
        try:
            while (task := self._tasks.get()) is not None:
                operation, future = task
                try:
                    if self._closed or BrowserFetcher._disabled:
                        raise ProviderUnavailableError("idx", "browser fallback disabled")
                    future.set_result(operation())
                except ProviderUnavailableError as exc:
                    future.set_exception(exc)
                except Exception:  # noqa: BLE001 - driver errors can contain proxy credentials
                    future.set_exception(ProviderUnavailableError("idx", "browser request failed"))
                if self._closed or BrowserFetcher._disabled:
                    break
        finally:
            browser, self._browser = self._browser, None
            self._page = None
            if browser is not None:
                try:
                    browser.close()
                except Exception:  # noqa: BLE001 - cleanup must not reveal transport credentials
                    pass
            self._release_session_lock()

    def get(self, url: str, params: dict[str, Any], headers: dict[str, str]) -> BrowserResponse:
        deadline = time.monotonic() + self._timeout
        if not self._lock.acquire(timeout=self._timeout):
            BrowserFetcher._disabled = True
            raise ProviderUnavailableError("idx", "browser request timed out; fallback disabled")
        try:
            if self._closed:
                raise ProviderUnavailableError("idx", "browser fetcher closed", retryable=False)
            if BrowserFetcher._disabled:
                raise ProviderUnavailableError("idx", "browser fallback disabled for this process")
            if self._thread is None:
                self._thread = threading.Thread(target=self._work, daemon=True, name="idx-browser")
                self._thread.start()
            query = urlencode(params, doseq=True)
            target = url + (("&" if "?" in url else "?") + query if query else "")
            future: Future = Future()
            self._tasks.put((lambda: self._request(target, headers, deadline), future))
            try:
                response = future.result(timeout=max(0, deadline - time.monotonic()))
            except TimeoutError:
                BrowserFetcher._disabled = True
                self._tasks.put(None)
                raise ProviderUnavailableError(
                    "idx", "browser request timed out; fallback disabled"
                ) from None
            except ProviderUnavailableError as exc:
                self._failures += 1
                if self._failures >= self._max_failures:
                    BrowserFetcher._disabled = True
                    self._tasks.put(None)
                message = str(exc)
                if self._proxy_url:
                    parts = urlsplit(self._proxy_url)
                    for secret in (self._proxy_url, parts.username, parts.password):
                        if secret:
                            message = message.replace(secret, "<proxy>")
                            message = message.replace(unquote(secret), "<proxy>")
                raise ProviderUnavailableError("idx", message, retryable=exc.retryable) from None
            self._failures = 0
            return response
        finally:
            self._lock.release()

    def close(self) -> None:
        self._closed = True
        self._tasks.put(None)
        if self._thread is not None:
            self._thread.join(timeout=min(self._timeout, 1.0))
