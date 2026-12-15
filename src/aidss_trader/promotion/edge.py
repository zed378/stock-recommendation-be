from __future__ import annotations

from collections.abc import Sequence
from dataclasses import dataclass
from decimal import Decimal
from math import e, isfinite, sqrt
from statistics import NormalDist, fmean

from sqlalchemy import select
from sqlalchemy.orm import Session

from aidss_trader.db.models import BacktestRunRow, StrategyRow, TraderSetting

_NORMAL = NormalDist()
_EULER_GAMMA = 0.5772156649015329


def trial_count(session: Session) -> int:
    from aidss_trader.runtime.settings_store import STRATEGY_DEF_PREFIX, STRATEGY_PREFIX

    versions = session.execute(
        select(StrategyRow.strategy_id, StrategyRow.version).union(
            select(BacktestRunRow.strategy_id, BacktestRunRow.strategy_version)
        )
    ).all()
    # Keys survive deletion. Reading only active definitions would reward removing losers.
    definitions = {
        key.split(":", 1)[1]
        for key in session.scalars(select(TraderSetting.key))
        if key.startswith((STRATEGY_DEF_PREFIX, STRATEGY_PREFIX))
    }
    definitions.difference_update(sid for sid, _ in versions)
    return max(1, len(versions) + len(definitions))


def expected_max_sharpe(trials: int, sr_std: float) -> float:
    if trials < 1 or sr_std < 0:
        raise ValueError("invalid trial count or Sharpe spread")
    if trials == 1:
        return 0.0
    return sr_std * (
        (1 - _EULER_GAMMA) * _NORMAL.inv_cdf(1 - 1 / trials)
        + _EULER_GAMMA * _NORMAL.inv_cdf(1 - 1 / (trials * e))
    )


def probabilistic_sharpe(
    sr: float, benchmark: float, n: int, skew: float = 0.0, kurtosis: float = 3.0
) -> float:
    variance = 1 - skew * sr + (kurtosis - 1) / 4 * sr**2
    if n < 2 or variance <= 0 or not isfinite(variance):
        raise ValueError("insufficient observations or invalid Sharpe variance")
    return _NORMAL.cdf((sr - benchmark) * sqrt(n - 1) / sqrt(variance))


def deflated_probability(
    sr: float, trials: int, n: int, skew: float = 0.0, kurtosis: float = 3.0
) -> float:
    if n < 2:
        raise ValueError("at least two trades required")
    benchmark = expected_max_sharpe(trials, 1 / sqrt(n - 1))
    return probabilistic_sharpe(sr, benchmark, n, skew, kurtosis)


def trades_needed(
    sr: float,
    trials: int,
    n: int,
    skew: float,
    kurtosis: float,
    threshold: float,
    limit: int = 5000,
) -> int | None:
    if sr <= 0:
        return None
    for total in range(n, max(n, limit) + 1):
        if deflated_probability(sr, trials, total, skew, kurtosis) >= threshold:
            return total - n
    return None


@dataclass(frozen=True, slots=True)
class EdgeResult:
    probability: float | None
    trades: int
    trials: int
    sharpe: float | None
    benchmark: float | None
    trades_needed: int | None
    why: str


def edge_evidence(returns: Sequence[Decimal], trials: int, threshold: Decimal | None) -> EdgeResult:
    n = len(returns)

    def missing(reason: str) -> EdgeResult:
        return EdgeResult(None, n, trials, None, None, None, f"no evidence: {reason}")

    if n < 2:
        return missing("fewer than two round trips")
    values = list(map(float, returns))
    if min(values) == max(values):
        return missing("zero variance")
    mean = fmean(values)
    centered = [x - mean for x in values]
    m2 = fmean(x * x for x in centered)
    if m2 <= 0 or not isfinite(m2):
        return missing("invalid return variance")
    sr = mean / sqrt(m2 * n / (n - 1))
    skew = fmean(x**3 for x in centered) / m2**1.5
    kurtosis = fmean(x**4 for x in centered) / m2**2
    benchmark = expected_max_sharpe(trials, 1 / sqrt(n - 1))
    try:
        probability = probabilistic_sharpe(sr, benchmark, n, skew, kurtosis)
    except ValueError as exc:
        return missing(str(exc))
    needed = None
    if threshold is not None:
        needed = trades_needed(sr, trials, n, skew, kurtosis, float(threshold))
    return EdgeResult(probability, n, trials, sr, benchmark, needed, "")
