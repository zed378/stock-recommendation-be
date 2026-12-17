from __future__ import annotations

import sys
import threading
from types import SimpleNamespace

import pytest

from aidss.plugins.errors import ProviderUnavailableError

URL = "https://www.idx.co.id/primary/example"
PROXY = "http://browseruser:browsersecret@proxy.invalid:8080"


class Page:
    def __init__(self):
        self.visits = []
        self.requests = []
        self.answers = []

    def goto(self, url, **options):
        self.visits.append((url, options))

    def evaluate(self, script, arg):
        self.requests.append((script, arg, threading.get_ident()))
        answer = self.answers.pop(0) if self.answers else {"status": 200, "text": '{"data": []}'}
        if isinstance(answer, Exception):
            raise answer
        if callable(answer):
            return answer()
        return answer


class Browser:
    def __init__(self):
        self.page = Page()
        self.closed = 0
        self.pages = 0
        self.options = []

    def new_page(self):
        self.pages += 1
        return self.page

    def close(self):
        self.closed += 1

    def launch(self, **options):
        self.options.append(options)
        return self


@pytest.fixture(autouse=True)
def _private_session_lock(monkeypatch, tmp_path):
    """Each test gets its own session-lock file so fetchers left open cannot block the next test."""
    import tempfile

    monkeypatch.setattr(tempfile, "gettempdir", lambda: str(tmp_path))


@pytest.fixture
def fetcher_class(monkeypatch):
    from aidss.plugins.adapters.idx_browser import BrowserFetcher

    monkeypatch.setattr(BrowserFetcher, "_disabled", False)
    return BrowserFetcher


def test_browser_reuses_page_fetches_json_and_closes(fetcher_class, monkeypatch):
    browser = Browser()
    monkeypatch.setitem(sys.modules, "cloakbrowser", SimpleNamespace(launch=browser.launch))
    fetcher = fetcher_class(min_request_interval=0)
    try:
        first = fetcher.get(URL, {"q": "a & b"}, {"Accept": "application/json"})
        second = fetcher.get(URL, {}, {})
        assert first.status_code == 200
        assert first.text == '{"data": []}'
        assert first.json() == second.json() == {"data": []}
        assert browser.pages == len(browser.page.visits) == len(browser.options) == 1
        assert browser.page.visits[0][0] == "https://www.idx.co.id/"
        script, arg, worker = browser.page.requests[0]
        assert "fetch(" in script and "AbortController" in script
        assert "referrer: headers.Referer" in script
        assert arg["url"] == URL + "?q=a+%26+b"
        assert arg["headers"] == {"Accept": "application/json"}
        assert 0 < arg["timeout_ms"] <= 30000
        assert worker == browser.page.requests[1][2]
    finally:
        fetcher.close()
        fetcher.close()
    assert browser.closed == 1
    with pytest.raises(ProviderUnavailableError, match="closed"):
        fetcher.get(URL, {}, {})


def test_browser_missing_library_is_lazy_and_actionable(fetcher_class, monkeypatch):
    monkeypatch.setitem(sys.modules, "cloakbrowser", None)
    fetcher = fetcher_class()
    try:
        with pytest.raises(ProviderUnavailableError, match="pip install cloakbrowser") as caught:
            fetcher.get(URL, {}, {})
        assert caught.value.retryable is False
    finally:
        fetcher.close()


@pytest.mark.parametrize(
    "answer",
    [
        {"status": 403, "text": "denied"},
        {"status": 200, "text": "<html>challenge</html>"},
        RuntimeError("broken browser"),
    ],
)
def test_browser_failure_cap_disables_process(fetcher_class, answer):
    browser = Browser()
    browser.page.answers = [answer, answer]
    fetcher = fetcher_class(
        browser_factory=browser.launch, max_consecutive_failures=2, min_request_interval=0
    )
    try:
        for _ in range(2):
            with pytest.raises(ProviderUnavailableError):
                fetcher.get(URL, {}, {})
        other = fetcher_class(browser_factory=browser.launch)
        with pytest.raises(ProviderUnavailableError, match="disabled"):
            other.get(URL, {}, {})
        assert len(browser.page.requests) == 2
        other.close()
    finally:
        fetcher.close()


def test_browser_success_resets_consecutive_failures(fetcher_class):
    browser = Browser()
    browser.page.answers = [
        RuntimeError("fail"),
        {"status": 200, "text": "null"},
        RuntimeError("fail"),
    ]
    fetcher = fetcher_class(
        browser_factory=browser.launch, max_consecutive_failures=2, min_request_interval=0
    )
    try:
        with pytest.raises(ProviderUnavailableError):
            fetcher.get(URL, {}, {})
        assert fetcher.get(URL, {}, {}).json() is None
        with pytest.raises(ProviderUnavailableError):
            fetcher.get(URL, {}, {})
        assert fetcher.get(URL, {}, {}).json() == {"data": []}
    finally:
        fetcher.close()


@pytest.mark.parametrize("error_type", [RuntimeError, ProviderUnavailableError])
def test_browser_proxy_errors_never_expose_credentials(fetcher_class, error_type):
    def fail(**options):
        assert options["proxy"] == PROXY
        message = f"{PROXY} browseruser browsersecret"
        if error_type is ProviderUnavailableError:
            raise error_type("idx", message)
        raise error_type(message)

    fetcher = fetcher_class(browser_factory=fail, proxy_url=PROXY)
    try:
        with pytest.raises(ProviderUnavailableError) as caught:
            fetcher.get(URL, {}, {})
        assert "browseruser" not in str(caught.value)
        assert "browsersecret" not in str(caught.value)
        assert caught.value.__cause__ is None
    finally:
        fetcher.close()


def test_browser_paces_landing_and_each_fetch(fetcher_class):
    now = [0.0]
    sleeps = []

    def sleep(seconds):
        sleeps.append(seconds)
        now[0] += seconds

    browser = Browser()
    fetcher = fetcher_class(browser_factory=browser.launch, sleep=sleep, clock=lambda: now[0])
    try:
        fetcher.get(URL, {}, {})
        fetcher.get(URL, {}, {})
        assert sleeps == [1.0, 1.0]
    finally:
        fetcher.close()


def test_browser_call_timeout_bounds_a_stuck_page(fetcher_class):
    entered, release = threading.Event(), threading.Event()
    browser = Browser()

    def stuck():
        entered.set()
        release.wait(2)
        return {"status": 200, "text": "{}"}

    browser.page.answers = [stuck]
    fetcher = fetcher_class(browser_factory=browser.launch, timeout=0.1, min_request_interval=0)
    try:
        with pytest.raises(ProviderUnavailableError, match="timed out"):
            fetcher.get(URL, {}, {})
        assert entered.is_set()
        with pytest.raises(ProviderUnavailableError, match="disabled"):
            fetcher.get(URL, {}, {})
    finally:
        release.set()
        fetcher.close()


def test_only_one_browser_session_at_a_time_across_fetchers(fetcher_class):
    """The vendor licence allows one session; a second fetcher must not open another browser."""
    first_browser, second_browser = Browser(), Browser()
    first = fetcher_class(browser_factory=first_browser.launch, min_request_interval=0)
    second = fetcher_class(browser_factory=second_browser.launch, min_request_interval=0)
    try:
        assert first.get(URL, {}, {}).status_code == 200
        with pytest.raises(ProviderUnavailableError, match="already active") as caught:
            second.get(URL, {}, {})
        assert caught.value.retryable is True
        assert second_browser.options == []  # no second browser was launched
    finally:
        first.close()
        second.close()


def test_session_lock_is_released_when_the_session_closes(fetcher_class):
    first_browser, second_browser = Browser(), Browser()
    first = fetcher_class(browser_factory=first_browser.launch, min_request_interval=0)
    first.get(URL, {}, {})
    first.close()
    first._thread.join(timeout=5)  # the worker thread closes the browser and frees the lock
    second = fetcher_class(browser_factory=second_browser.launch, min_request_interval=0)
    try:
        assert second.get(URL, {}, {}).status_code == 200
        assert len(second_browser.options) == 1
    finally:
        second.close()


@pytest.fixture
def backend_modules(monkeypatch):
    browser = Browser()
    events = []

    class Camoucat:
        def __init__(self, **options):
            browser.options.append(options)

        def __enter__(self):
            events.append("enter")
            return browser

        def __exit__(self, *args):
            events.append("exit")
            browser.close()

    class Playwright:
        def start(self):
            events.append("start")
            return self

        @property
        def chromium(self):
            return self

        def connect_over_cdp(self, endpoint, **options):
            events.append(endpoint)
            return browser.launch(**options)

        def stop(self):
            events.append("stop")

    monkeypatch.setitem(sys.modules, "cloakbrowser", SimpleNamespace(launch=browser.launch))
    monkeypatch.setitem(sys.modules, "camoucat", SimpleNamespace(Camoucat=Camoucat))
    monkeypatch.setitem(
        sys.modules, "playwright.sync_api", SimpleNamespace(sync_playwright=Playwright)
    )
    return browser, events


@pytest.mark.parametrize("backend", ["cloakbrowser", "camoucat", "moli"])
def test_backend_launches_once_and_closes_once(fetcher_class, backend_modules, backend):
    browser, events = backend_modules
    fetcher = fetcher_class(backend=backend, headless=False, min_request_interval=0)
    try:
        assert fetcher.get(URL, {}, {}).json() == {"data": []}
        assert fetcher.get(URL, {}, {}).status_code == 200
        assert len(browser.options) == browser.pages == 1
        if backend != "moli":
            assert browser.options[0]["headless"] is False
    finally:
        fetcher.close()
        fetcher.close()
    if backend == "moli":
        assert browser.closed == 0
    else:
        assert browser.closed == 1
    if backend == "camoucat":
        assert events == ["enter", "exit"]
    if backend == "moli":
        assert events == ["start", "http://127.0.0.1:9222", "stop"]


@pytest.mark.parametrize("first_backend", ["cloakbrowser", "camoucat", "moli"])
@pytest.mark.parametrize("second_backend", ["cloakbrowser", "camoucat", "moli"])
def test_backend_session_lock_is_shared(
    fetcher_class, backend_modules, first_backend, second_backend
):
    browser, _ = backend_modules
    first = fetcher_class(backend=first_backend, min_request_interval=0)
    second = fetcher_class(backend=second_backend, min_request_interval=0)
    try:
        first.get(URL, {}, {})
        with pytest.raises(ProviderUnavailableError, match="already active") as caught:
            second.get(URL, {}, {})
        assert caught.value.retryable is True
        assert len(browser.options) == 1
        first.close()
        assert second.get(URL, {}, {}).status_code == 200
        assert len(browser.options) == 2
    finally:
        first.close()
        second.close()


@pytest.mark.parametrize(
    ("backend", "module", "hint"),
    [
        ("cloakbrowser", "cloakbrowser", "pip install cloakbrowser"),
        ("camoucat", "camoucat", "camoucat[geoip]"),
        ("moli", "playwright.sync_api", "pip install playwright"),
    ],
)
def test_backend_missing_library_hint(fetcher_class, monkeypatch, backend, module, hint):
    monkeypatch.setitem(sys.modules, module, None)
    fetcher = fetcher_class(backend=backend)
    try:
        with pytest.raises(ProviderUnavailableError) as caught:
            fetcher.get(URL, {}, {})
        assert hint in str(caught.value)
        assert caught.value.retryable is False
    finally:
        fetcher.close()


@pytest.mark.parametrize("backend", ["unknown", "", "CAMOUCAT"])
def test_unknown_backend_is_rejected_at_construction(fetcher_class, backend):
    with pytest.raises(ValueError, match="cloakbrowser, camoucat, moli"):
        fetcher_class(backend=backend)


@pytest.mark.parametrize(
    "endpoint",
    [
        "http://example.com:9222",
        "http://127.0.0.2:9222",
        "http://localhost.evil:9222",
        "http://0.0.0.0:9222",
        "file://localhost/path",
        "http://[::1",
        "http://localhost:bad",
        "http://localhost:9222#fragment",
        PROXY,
    ],
)
def test_moli_rejects_unsafe_endpoint_at_construction(fetcher_class, endpoint):
    with pytest.raises(ValueError, match="loopback") as caught:
        fetcher_class(backend="moli", cdp_url=endpoint)
    assert PROXY not in str(caught.value)


@pytest.mark.parametrize(
    "endpoint", ["http://localhost:9222", "ws://[::1]:9222/devtools/browser/test"]
)
def test_moli_connects_only_to_configured_endpoint(fetcher_class, backend_modules, endpoint):
    browser, events = backend_modules
    fetcher = fetcher_class(backend="moli", cdp_url=endpoint, min_request_interval=0)
    try:
        fetcher.get(URL, {}, {})
    finally:
        fetcher.close()
    assert events == ["start", endpoint, "stop"]
    assert browser.closed == 0


def test_camoucat_receives_proxy_dict(fetcher_class, backend_modules):
    from urllib.parse import urlsplit

    browser, _ = backend_modules
    parts = urlsplit(PROXY)
    fetcher = fetcher_class(backend="camoucat", proxy_url=PROXY, min_request_interval=0)
    try:
        fetcher.get(URL, {}, {})
        assert browser.options == [
            {
                "headless": True,
                "proxy": {
                    "server": "http://proxy.invalid:8080",
                    "username": parts.username,
                    "password": parts.password,
                },
            }
        ]
    finally:
        fetcher.close()


def test_camoucat_rejects_unmapped_proxy_scheme_without_secrets(fetcher_class):
    proxy = "socks5h://user:secret@proxy.invalid:1080"
    fetcher = fetcher_class(backend="camoucat", proxy_url=proxy)
    try:
        with pytest.raises(ProviderUnavailableError) as caught:
            fetcher.get(URL, {}, {})
        assert caught.value.retryable is False
        assert "not supported" in str(caught.value)
        assert "user" not in str(caught.value)
        assert "secret" not in str(caught.value)
    finally:
        fetcher.close()


@pytest.mark.parametrize("backend", ["cloakbrowser", "camoucat", "moli"])
def test_backend_driver_errors_redact_proxy(fetcher_class, backend_modules, backend):
    browser, _ = backend_modules
    browser.page.answers = [RuntimeError(PROXY)]
    fetcher = fetcher_class(backend=backend, proxy_url=PROXY, min_request_interval=0)
    try:
        with pytest.raises(ProviderUnavailableError) as caught:
            fetcher.get(URL, {}, {})
        assert PROXY not in str(caught.value)
        assert "browseruser" not in str(caught.value)
        assert "browsersecret" not in str(caught.value)
        if backend == "moli":
            assert caught.value.retryable is False
            assert "proxy" in str(caught.value) and "not supported" in str(caught.value)
            assert browser.options == []
    finally:
        fetcher.close()


def test_failed_launch_does_not_keep_the_session_lock(fetcher_class):
    """A launch error (missing library, bad CDP URL) must free the one-session lock."""

    def broken(**_options):
        raise ProviderUnavailableError("idx", "no library", retryable=False)

    first = fetcher_class(browser_factory=broken, min_request_interval=0)
    working = Browser()
    second = fetcher_class(browser_factory=working.launch, min_request_interval=0)
    try:
        with pytest.raises(ProviderUnavailableError, match="no library"):
            first.get(URL, {}, {})
        assert second.get(URL, {}, {}).status_code == 200
    finally:
        first.close()
        second.close()
