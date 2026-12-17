from __future__ import annotations

import copy
from decimal import Decimal

import pytest

from aidss.picks.registration import RegistrationError, registration_from_mapping

OWNER = {
    "analysis_version": "replay-v1",
    "buy_fee_pct": "0.15",
    "sell_fee_pct": "0.25",
    "completeness_pct": "90",
    "bands": [["0", "0.25"], ["0.25", "0.5"], ["0.5", "0.75"], ["0.75", "1"]],
    "top_n": 20,
    "horizons": {"1d": 1, "7d": 5, "14d": 10, "30d": 21},
    "interval_pct": "95",
    "warmup_sessions": 59,
    "replay_start": "2026-01-02",
    "replay_end": "2026-12-14",
    "guard_version": "d2b-1",
    "chunk_size": 100,
}


def test_owner_registration_loads_with_decimal_money_and_stable_fingerprint() -> None:
    first = registration_from_mapping(OWNER)
    again = registration_from_mapping(copy.deepcopy(OWNER))
    assert first.buy_fee_pct == Decimal("0.15") and first.sell_fee_pct == Decimal("0.25")
    assert first.horizons == (("1d", 1), ("7d", 5), ("14d", 10), ("30d", 21))
    assert first.fingerprint() == again.fingerprint() and len(first.fingerprint()) == 64


@pytest.mark.parametrize(
    ("key", "value"),
    [
        ("buy_fee_pct", "0.16"),
        ("top_n", 21),
        ("chunk_size", 50),
        ("replay_end", "2026-12-15"),
        ("bands", [["0", "0.5"], ["0.5", "1"]]),
        ("horizons", {"1d": 1, "7d": 5, "14d": 10, "30d": 22}),
        ("completeness_pct", "91"),
    ],
)
def test_changing_any_number_changes_the_fingerprint(key, value) -> None:
    changed = {**OWNER, key: value}
    assert (
        registration_from_mapping(changed).fingerprint()
        != registration_from_mapping(OWNER).fingerprint()
    )


@pytest.mark.parametrize("key", sorted(OWNER))
def test_a_missing_field_is_refused_never_defaulted(key) -> None:
    broken = {k: v for k, v in OWNER.items() if k != key}
    with pytest.raises(RegistrationError, match=key):
        registration_from_mapping(broken)


@pytest.mark.parametrize(
    "patch",
    [
        {"buy_fee_pct": 0.15},  # a float already lost the digits
        {"buy_fee_pct": "-1"},
        {"completeness_pct": "0"},
        {"bands": [["0.1", "0.5"], ["0.5", "1"]]},
        {"bands": [["0", "0.5"], ["0.6", "1"]]},
        {"bands": [["0", "0.5"], ["0.5", "0.9"]]},
        {"horizons": {"7d": 5, "1d": 1, "14d": 10, "30d": 21}},
        {"horizons": {"1d": 0, "7d": 5, "14d": 10, "30d": 21}},
        {"top_n": 0},
        {"top_n": True},
        {"replay_start": "2027-01-01"},
        {"replay_start": "not-a-date"},
        {"analysis_version": "  "},
        {"surprise": 1},
    ],
)
def test_inconsistent_registrations_are_refused(patch) -> None:
    with pytest.raises(RegistrationError):
        registration_from_mapping({**OWNER, **patch})
