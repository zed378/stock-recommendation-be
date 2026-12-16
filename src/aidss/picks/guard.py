"""Conservative quality checks for unadjusted public session records."""

from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from datetime import date
from decimal import Decimal
from typing import Protocol

from aidss.market.idx_rules import auto_reject_band


class GuardRow(Protocol):
    session_date: date
    close: Decimal | None
    previous_close: Decimal | None


@dataclass(frozen=True, slots=True)
class GuardResult:
    checked: int
    flagged: int
    unavailable: int

    @property
    def clean(self) -> bool:
        return self.checked > 0 and self.flagged == self.unavailable == 0

    @property
    def reason(self) -> str:
        if self.flagged:
            return "corporate_action_suspected"
        return "ok" if self.clean else "unavailable"


def usable_decimal(value: object) -> bool:
    return isinstance(value, Decimal) and value.is_finite()


def check_session(close: Decimal | None, previous_close: Decimal | None) -> GuardResult:
    if not usable_decimal(close) or not usable_decimal(previous_close):
        return GuardResult(1, 0, 1)
    band = auto_reject_band(previous_close)
    if band is None:
        return GuardResult(1, 0, 1)
    return GuardResult(1, int(close < band.floor or close > band.ceiling), 0)


def _check_rows(rows: Sequence[GuardRow]) -> GuardResult:
    checks = [check_session(row.close, row.previous_close) for row in rows]
    return GuardResult(
        len(checks), sum(c.flagged for c in checks), sum(c.unavailable for c in checks)
    )


def check_window(rows: Sequence[GuardRow], entry: date, exit: date) -> GuardResult:
    if exit < entry:
        raise ValueError("exit must not precede entry")
    return _check_rows([row for row in rows if entry <= row.session_date <= exit])


def check_prefix(rows: Sequence[GuardRow], session_date: date) -> GuardResult:
    return _check_rows([row for row in rows if row.session_date <= session_date])
