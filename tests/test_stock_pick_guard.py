from __future__ import annotations

from datetime import date
from decimal import Decimal
from types import SimpleNamespace

import pytest


@pytest.fixture
def guard():
    from aidss.picks import guard

    return guard


@pytest.mark.parametrize(
    "previous,floor,ceiling",
    [("100", "65", "135"), ("200", "150", "250"), ("5000", "4000", "6000")],
)
def test_corporate_action_suspected_beyond_each_band(guard, previous, floor, ceiling):
    for close in (Decimal(floor) - Decimal(".01"), Decimal(ceiling) + Decimal(".01")):
        result = guard.check_session(close, Decimal(previous))
        assert result.reason == "corporate_action_suspected"
        assert (result.flagged, result.unavailable, result.clean) == (1, 0, False)


@pytest.mark.parametrize(
    "previous,close",
    [
        ("100", "65"),
        ("100", "135"),
        ("200", "150"),
        ("200", "250"),
        ("5000", "4000"),
        ("5000", "6000"),
    ],
)
def test_band_boundary_is_not_corporate_action_suspected(guard, previous, close):
    result = guard.check_session(Decimal(close), Decimal(previous))
    assert result.clean
    assert (result.checked, result.flagged, result.unavailable) == (1, 0, 0)


@pytest.mark.parametrize(
    "previous", [None, Decimal(0), Decimal(-1), Decimal(49), Decimal("NaN"), Decimal("Infinity")]
)
def test_missing_previous_close_is_not_clean(guard, previous):
    result = guard.check_session(Decimal(100), previous)
    assert not result.clean
    assert result.reason == "unavailable"
    assert result.unavailable == 1


def test_action_in_prefix_or_measurement_window_excludes_figures(guard):
    rows = [
        SimpleNamespace(
            session_date=date(2026, 1, i), close=Decimal(c), previous_close=Decimal(100)
        )
        for i, c in enumerate(("100", "50", "100", "100"), 1)
    ]
    assert guard.check_prefix(rows, date(2026, 1, 2)).flagged == 1
    assert guard.check_window(rows, date(2026, 1, 2), date(2026, 1, 3)).flagged == 1
    assert guard.check_window(rows, date(2026, 1, 3), date(2026, 1, 4)).clean
    assert not guard.check_prefix([], date(2026, 1, 2)).clean


def test_guard_removal_admits_split_crash(guard):
    from aidss.picks.outcomes import IdxCosts, SessionBar, forward_outcome

    bars = [
        SessionBar(
            date(2026, 1, i),
            Decimal(o),
            Decimal(o),
            Decimal(c),
            Decimal(c),
            Decimal(100),
            Decimal(10),
        )
        for i, o, c in ((1, "100", "100"), (2, "100", "50"))
    ]
    raw = forward_outcome(bars, 0, 1, IdxCosts(Decimal(0), Decimal(0)), None)
    assert raw.net_return_pct == Decimal(-50)
    assert not guard.check_window(bars, bars[1].session_date, bars[1].session_date).clean
