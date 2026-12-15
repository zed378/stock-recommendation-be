from __future__ import annotations

from dataclasses import replace
from datetime import timedelta
from decimal import Decimal as D

import pytest
from sqlalchemy import select

from aidss_trader.db.models import ModeChange, TraderSetting
from aidss_trader.promotion import Promotion, PromotionRefused
from aidss_trader.promotion.edge import (
    deflated_probability,
    edge_evidence,
    expected_max_sharpe,
    probabilistic_sharpe,
    trades_needed,
    trial_count,
)
from aidss_trader.runtime.ownership import Trade, round_trip_returns
from aidss_trader.runtime.settings_store import (
    THRESHOLDS_KEY,
    StrategyDef,
    delete_strategy_def,
    get_promotion_thresholds,
    set_strategy_def,
    threshold_problem,
)
from tests.trader.test_s2_multi_strategy import _leg
from tests.trader.test_t5_operator_surface import (
    GOOD,
    T0,
    THRESHOLDS,
    Api,
    Clock,
    paper_round_trips,
    store_backtest,
)

SERIES = [D("0.04"), D("-0.01")] * 20
FIELD = "min_edge_probability"
PATH = "/promotion-thresholds"


@pytest.fixture
def candidate(session):
    clock = Clock()
    promo = Promotion(session, now=clock)
    promo.register("ema_adx", "v1")
    store_backtest(session, "v1", "BTCIDR", D(4), T0)
    clock.advance(weeks=5)
    return promo


def edge_gate(candidate, threshold=D("0.99")):
    thresholds = replace(THRESHOLDS, min_edge_probability=threshold)
    gates = candidate.gates("ema_adx", "APPROVAL", thresholds, GOOD)
    return next(g for g in gates if g.name == "edge_evidence")


def test_gate_unset_blocks_even_strong_evidence(candidate, session):
    paper_round_trips(session, SERIES, T0 + timedelta(days=1))
    gate = edge_gate(candidate, None)
    assert not gate.passed and gate.reason == "threshold unset (owner)"
    assert "40 trades" in gate.measured


@pytest.mark.parametrize("returns", [[], SERIES[:1], [D("0.04")] * 10])
def test_gate_no_evidence(candidate, session, returns):
    paper_round_trips(session, returns, T0 + timedelta(days=1))
    gate = edge_gate(candidate)
    assert not gate.passed and gate.reason == "no evidence"


def test_gate_deflates_same_paper_trades(candidate, session):
    paper_round_trips(session, SERIES, T0 + timedelta(days=1))
    gate = edge_gate(candidate)
    assert gate.passed and gate.threshold == "0.99"
    assert "over 40 trades, 1 trials" in gate.measured
    assert float(gate.measured.split()[0]) == pytest.approx(0.9999, abs=0.0001)
    for i in range(2, 16):
        store_backtest(session, f"v{i}", "BTCIDR", D(5), T0)
    gate = edge_gate(candidate)
    assert not gate.passed and "over 40 trades, 15 trials, about " in gate.measured
    assert float(gate.measured.split()[0]) == pytest.approx(0.973, abs=0.002)
    assert gate.measured.endswith("more trades needed")


def test_gate_unattributed_buy(candidate, session):
    _leg(session, "BTCIDR", "BUY", D(1), T0, None)
    session.flush()
    gate = edge_gate(candidate)
    assert not gate.passed and gate.reason == "no evidence"


def test_gate_computation_error(candidate, session, monkeypatch):
    paper_round_trips(session, SERIES, T0 + timedelta(days=1))

    def broken(session):
        raise RuntimeError("trial count unavailable")

    monkeypatch.setattr("aidss_trader.promotion.gates.trial_count", broken)
    gate = edge_gate(candidate)
    assert not gate.passed and gate.reason == "no evidence"


def test_edge_gate_alone_prevents_promotion(candidate, session, monkeypatch):
    paper_round_trips(session, [D("0.04")] * 5, T0 + timedelta(days=1))
    thresholds = replace(THRESHOLDS, min_edge_probability=D("0.99"))
    with pytest.raises(PromotionRefused) as exc:
        candidate.promote("ema_adx", "owner", thresholds, GOOD)
    assert exc.value.reasons == ["edge_evidence: no evidence"]
    original = candidate.gates

    def without_edge(*args):
        return [g for g in original(*args) if g.name != "edge_evidence"]

    monkeypatch.setattr(candidate, "gates", without_edge)
    assert candidate.promote("ema_adx", "owner", thresholds, GOOD).mode == "APPROVAL"


def test_promotion_records_edge_gate_only_for_approval(candidate, session):
    paper_round_trips(session, SERIES, T0 + timedelta(days=1))
    thresholds = replace(THRESHOLDS, min_edge_probability=D("0.99"))
    candidate.promote("ema_adx", "owner", thresholds, GOOD)
    gates = session.scalar(select(ModeChange)).evidence["gates"]
    edge = next(g for g in gates if g["name"] == "edge_evidence")
    assert edge["passed"] and "40 trades" in edge["measured"]
    assert all(
        g.name != "edge_evidence" for g in candidate.gates("ema_adx", "AUTO", thresholds, GOOD)
    )


def test_edge_threshold_range():
    for val in ["0.95", "0.0001"]:
        assert threshold_problem(FIELD, D(val)) is None
    for val in ["0", "1", "1.5", "-0.1", "NaN", "Infinity"]:
        assert threshold_problem(FIELD, D(val))


def test_old_threshold_row_is_unset():
    api = Api()
    with api.factory() as s:
        s.add(
            TraderSetting(
                key=THRESHOLDS_KEY, value={"min_paper_trades": 5}, updated_at=T0, updated_by="owner"
            )
        )
        s.commit()
        assert get_promotion_thresholds(s).min_edge_probability is None
    assert FIELD in api.call("GET", PATH).json()["data"]["unset"]


@pytest.mark.parametrize("value", ["0", "1", "95", "95%", "NaN"])
def test_edge_threshold_bad_value(value):
    response = Api().call("PUT", PATH, body={FIELD: value})
    assert response.status_code == 400 and response.json()["error"]["code"] == "bad_value"


@pytest.mark.parametrize("value", ["0.95", " 0.95 "])
def test_edge_threshold_step_up(value):
    api = Api()
    assert api.call("PUT", PATH, body={FIELD: value}).status_code == 403
    grant = api.grant("RAISE_LIMIT")
    assert api.call("PUT", PATH, body={FIELD: value}, step_up=grant).status_code == 200
    assert api.call("GET", PATH).json()["data"]["thresholds"][FIELD] == "0.95"
    denied = api.call("PUT", PATH, body={FIELD: "0.9"})
    assert denied.status_code == 403 and denied.json()["error"]["code"] == "step_up_required"
    assert api.call("PUT", PATH, body={FIELD: "0.99"}).status_code == 200
    cleared = api.call("PUT", PATH, body={FIELD: None})
    assert cleared.status_code == 200 and FIELD in cleared.json()["data"]["unset"]


def test_trial_count_empty(session):
    assert trial_count(session) == 1


def test_trial_count_current_v2_and_backtested_v1_v3_once_each(session):
    promo = Promotion(session, now=Clock())
    promo.register("ema_adx", "v1")
    for pair in ["BTCIDR", "ETHIDR"]:
        store_backtest(session, "v1", pair, D(5), T0)
    assert trial_count(session) == 1
    promo.register("ema_adx", "v2")
    assert trial_count(session) == 2
    store_backtest(session, "v3", "BTCIDR", D(5), T0)
    assert trial_count(session) == 3


def test_trial_count_keeps_deleted_and_recreated_definitions(session):
    Promotion(session, now=Clock()).register("ema_adx", "v1")
    definition = StrategyDef("dc", "donchian", "DC", {})
    set_strategy_def(session, definition, by="owner")
    assert trial_count(session) == 2
    assert delete_strategy_def(session, "dc", by="owner")
    assert trial_count(session) == 2
    set_strategy_def(session, definition, by="owner")
    assert trial_count(session) == 2


def test_round_trip_partial_sales_and_reentry():
    trades = [
        Trade(T0 - timedelta(days=2), "BTC", "a", D(8), D(100), True),
        Trade(T0 - timedelta(days=1), "BTC", "a", D(2), D(50)),
        Trade(T0, "ETH", "a", D(5), D(100), True),
        Trade(T0, "BTC", "b", D(7), D(100), True),
        Trade(T0 + timedelta(days=1), "BTC", "a", D(3), D(50), True),
        Trade(T0 + timedelta(days=2), "BTC", "a", D(-2), D(100), True),
    ]
    assert round_trip_returns(trades[::-1], "a", T0) == [D("0.05"), D("0.05"), D("-0.02")]


def test_open_and_zero_cost_positions_are_excluded():
    trades = [Trade(T0, "BTC", "a", D(1), D(100)), Trade(T0, "ETH", "a", D(2), D(0), True)]
    assert round_trip_returns(trades, "a", T0) == []


def test_expected_max_sharpe():
    assert round(expected_max_sharpe(50, 0.5), 2) == 1.14
    assert expected_max_sharpe(1, 0.5) == 0
    for args in [(0, 0.5), (2, -1)]:
        with pytest.raises(ValueError):
            expected_max_sharpe(*args)


def test_probabilistic_sharpe():
    assert round(probabilistic_sharpe(0.1, 0, 100), 2) == 0.84
    with pytest.raises(ValueError):
        probabilistic_sharpe(0.1, 0, 1)
    with pytest.raises(ValueError):
        probabilistic_sharpe(1, 0, 100, skew=2)


def test_deflation_penalizes_trials_and_rewards_longer_records():
    single = deflated_probability(0.5, 1, 100)
    assert single > 0.99
    assert deflated_probability(0.5, 15, 100) < single
    assert deflated_probability(0.5, 15, 100) < deflated_probability(0.5, 15, 200)


@pytest.mark.parametrize(
    "sr,trials,n,extra",
    [
        (0.1, 1, 10, 263),
        (0.3, 15, 34, 100),
        (0.5, 5, 10, 26),
        (0.5, 1, 100, 0),
        (-0.1, 1, 10, None),
        (0, 1, 10, None),
    ],
)
def test_trades_needed(sr, trials, n, extra):
    assert trades_needed(sr, trials, n, 0, 3, 0.95) == extra
    if extra:
        assert deflated_probability(sr, trials, n + extra) >= 0.95
        assert trades_needed(sr, trials, n, 0, 3, 0.95, n + extra - 1) is None


@pytest.mark.parametrize("n", [0, 1, 6, 10])
def test_insufficient_or_constant_returns(n):
    result = edge_evidence([D("0.01")] * n, 3, D("0.95"))
    assert result.probability is None and result.why.startswith("no evidence")


def test_edge_measured_even_without_threshold():
    result = edge_evidence(SERIES, 1, D("0.5"))
    assert result.probability > 0.99
    assert (result.trades, result.trials, result.trades_needed) == (40, 1, 0)
    assert result.sharpe == pytest.approx(0.6 * (39 / 40) ** 0.5)
    unset = edge_evidence(SERIES, 1, None)
    assert unset.probability == result.probability and unset.trades_needed is None
