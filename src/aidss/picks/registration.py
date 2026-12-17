"""The frozen analysis registration for stock-pick replay.

Every number here is an owner decision (spec D, 2026-12-16) and none has a default in code:
a missing field must stop the run, never fall back to a value somebody did not choose. The
fingerprint covers every field, so a run can only resume under the registration it started with.
"""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from dataclasses import dataclass
from datetime import date
from decimal import Decimal, InvalidOperation
from typing import Any

HORIZON_LABELS = ("1d", "7d", "14d", "30d")
_FIELDS = (
    "analysis_version",
    "buy_fee_pct",
    "sell_fee_pct",
    "completeness_pct",
    "bands",
    "top_n",
    "horizons",
    "interval_pct",
    "warmup_sessions",
    "replay_start",
    "replay_end",
    "guard_version",
    "chunk_size",
)


class RegistrationError(ValueError):
    """The registration is incomplete or inconsistent; nothing may run under it."""


@dataclass(frozen=True, slots=True)
class Registration:
    analysis_version: str
    buy_fee_pct: Decimal
    sell_fee_pct: Decimal
    completeness_pct: Decimal
    bands: tuple[tuple[Decimal, Decimal], ...]
    top_n: int
    horizons: tuple[tuple[str, int], ...]  # (label, sessions), in HORIZON_LABELS order
    interval_pct: Decimal
    warmup_sessions: int
    replay_start: date
    replay_end: date
    guard_version: str
    chunk_size: int

    def canonical(self) -> dict[str, Any]:
        return {
            "analysis_version": self.analysis_version,
            "buy_fee_pct": str(self.buy_fee_pct),
            "sell_fee_pct": str(self.sell_fee_pct),
            "completeness_pct": str(self.completeness_pct),
            "bands": [[str(low), str(high)] for low, high in self.bands],
            "top_n": self.top_n,
            "horizons": [[label, sessions] for label, sessions in self.horizons],
            "interval_pct": str(self.interval_pct),
            "warmup_sessions": self.warmup_sessions,
            "replay_start": self.replay_start.isoformat(),
            "replay_end": self.replay_end.isoformat(),
            "guard_version": self.guard_version,
            "chunk_size": self.chunk_size,
        }

    def fingerprint(self) -> str:
        text = json.dumps(self.canonical(), sort_keys=True, separators=(",", ":"))
        return hashlib.sha256(text.encode("utf-8")).hexdigest()


def _decimal(raw: Mapping[str, Any], key: str) -> Decimal:
    value = raw[key]
    if isinstance(value, float):  # a float already lost the owner's digits
        raise RegistrationError(f"{key} must be a string or integer, not a float")
    try:
        number = Decimal(str(value))
    except InvalidOperation:
        raise RegistrationError(f"{key} is not a number") from None
    if not number.is_finite():
        raise RegistrationError(f"{key} must be finite")
    return number


def _positive_int(raw: Mapping[str, Any], key: str) -> int:
    value = raw[key]
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise RegistrationError(f"{key} must be an integer of at least 1")
    return value


def _date(raw: Mapping[str, Any], key: str) -> date:
    try:
        return date.fromisoformat(str(raw[key]))
    except ValueError:
        raise RegistrationError(f"{key} must be an ISO date") from None


def registration_from_mapping(raw: Mapping[str, Any]) -> Registration:
    """Build a Registration from parsed JSON, refusing anything missing or inconsistent."""
    missing = [key for key in _FIELDS if key not in raw]
    if missing:
        raise RegistrationError("missing fields: " + ", ".join(missing))
    unknown = [key for key in raw if key not in _FIELDS]
    if unknown:
        raise RegistrationError("unknown fields: " + ", ".join(sorted(unknown)))

    fees = (_decimal(raw, "buy_fee_pct"), _decimal(raw, "sell_fee_pct"))
    if any(fee < 0 or fee >= 100 for fee in fees):
        raise RegistrationError("fees must be at least 0 and below 100 percent")
    completeness = _decimal(raw, "completeness_pct")
    interval = _decimal(raw, "interval_pct")
    for name, number in (("completeness_pct", completeness), ("interval_pct", interval)):
        if not Decimal(0) < number <= Decimal(100):
            raise RegistrationError(f"{name} must be above 0 and at most 100")

    try:
        bands = tuple((Decimal(str(low)), Decimal(str(high))) for low, high in raw["bands"])
    except (InvalidOperation, TypeError, ValueError):
        raise RegistrationError("bands must be a list of [low, high] pairs") from None
    if not bands or bands[0][0] != 0 or bands[-1][1] != 1:
        raise RegistrationError("bands must start at 0 and end at 1")
    for low, high in bands:
        if not low < high:
            raise RegistrationError("bands must be ascending, contiguous and non-empty")
    for (_, high), (next_low, _) in zip(bands, bands[1:], strict=False):
        if high != next_low:
            raise RegistrationError("bands must be ascending, contiguous and non-empty")

    horizons = raw["horizons"]
    if not isinstance(horizons, Mapping) or tuple(horizons) != HORIZON_LABELS:
        raise RegistrationError("horizons must map exactly " + ", ".join(HORIZON_LABELS))
    sessions = tuple((label, horizons[label]) for label in HORIZON_LABELS)
    if any(isinstance(n, bool) or not isinstance(n, int) or n < 1 for _, n in sessions):
        raise RegistrationError("each horizon must be an integer number of sessions of at least 1")

    start, end = _date(raw, "replay_start"), _date(raw, "replay_end")
    if start > end:
        raise RegistrationError("replay_start must not be after replay_end")
    for key in ("analysis_version", "guard_version"):
        if not isinstance(raw[key], str) or not raw[key].strip():
            raise RegistrationError(f"{key} must be a non-empty string")

    return Registration(
        analysis_version=raw["analysis_version"].strip(),
        buy_fee_pct=fees[0],
        sell_fee_pct=fees[1],
        completeness_pct=completeness,
        bands=bands,
        top_n=_positive_int(raw, "top_n"),
        horizons=sessions,
        interval_pct=interval,
        warmup_sessions=_positive_int(raw, "warmup_sessions"),
        replay_start=start,
        replay_end=end,
        guard_version=raw["guard_version"].strip(),
        chunk_size=_positive_int(raw, "chunk_size"),
    )
