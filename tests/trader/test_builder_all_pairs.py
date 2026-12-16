"""Tests for signal-builder model reviews on ALL-resolved pairs (Task E, cap 10)."""

from __future__ import annotations

import json
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

from aidss_trader.db.models import Candle
from aidss_trader.runtime import builder_reviews
from aidss_trader.runtime.builder_reviews import (
    MAX_REVIEW_PAIRS,
    build_work,
    entry_review,
    pending_work,
)
from aidss_trader.runtime.settings_store import (
    Allowlist,
    LiquidityFilter,
    set_allowlist,
)
from aidss_trader.strategy.kinds import build_strategy
from tests.trader.test_indodax_builder import definition, world  # noqa: F401

D = Decimal


def _seed_candles(w, pair: str, n: int = 25) -> None:
    now = w.now()
    base = now - timedelta(hours=4 * n)
    with w.factory() as s:
        if s.scalar(select(Candle.id).where(Candle.pair == pair).limit(1)) is not None:
            return
        for i in range(n):
            s.add(
                Candle(
                    pair=pair,
                    timeframe="4H",
                    open_time=base + timedelta(hours=4 * i),
                    open=D("10000"),
                    high=D("10100"),
                    low=D("9900"),
                    close=D("10050"),
                    volume=D("10"),
                    fetched_at=now,
                    source="indodax_ohlc",
                )
            )
        s.commit()


def _setup_builder_strategy(w) -> tuple[str, object]:
    sid = "aa_builder"
    d = definition()
    strat = build_strategy("signal_builder", {"definition": json.dumps(d)})
    return sid, strat


def test_max_review_pairs_constant_is_ten() -> None:
    assert MAX_REVIEW_PAIRS == 10
    assert builder_reviews.MAX_REVIEW_PAIRS == 10


def test_all_inactive_keeps_named_pairs_only(world) -> None:  # noqa: F811
    w, _ = world
    sid, _ = _setup_builder_strategy(w)
    _seed_candles(w, "BTCIDR")
    _seed_candles(w, "ETHIDR")
    _seed_candles(w, "SOLIDR")

    with w.factory() as s:
        set_allowlist(
            s,
            Allowlist(
                pairs=("BTCIDR",),
                liquidity=LiquidityFilter(D("1000000"), D("1")),
                all_pairs=False,
                max_pairs=10,
            ),
            by="owner",
        )
        s.commit()

        jobs = pending_work(s, w.now(), all_pairs=("ETHIDR", "SOLIDR"))
        assert [j["pair"] for j in jobs] == ["BTCIDR"]
        assert build_work(s, sid, "ETHIDR", w.now(), all_pairs=("ETHIDR", "SOLIDR")) is None


def test_all_active_caps_all_pairs_at_ten_and_preserves_named_pairs(world) -> None:  # noqa: F811
    w, _ = world
    sid, strat = _setup_builder_strategy(w)
    named = ("BTCIDR", "ETHIDR")
    resolved_all = tuple(f"COIN{i:02d}IDR" for i in range(1, 16))  # 15 eligible pairs
    for p in (*named, *resolved_all, "OUTSIDEIDR"):
        _seed_candles(w, p)

    with w.factory() as s:
        set_allowlist(
            s,
            Allowlist(
                pairs=named,
                liquidity=LiquidityFilter(D("1000000"), D("1")),
                all_pairs=True,
                max_pairs=20,
            ),
            by="owner",
        )
        s.commit()

        jobs = pending_work(s, w.now(), all_pairs=resolved_all)
        pairs = [j["pair"] for j in jobs]
        # Named pairs first and never displaced; at most 10 ALL pairs in resolver order.
        assert pairs[:2] == ["BTCIDR", "ETHIDR"]
        assert pairs[2:] == list(resolved_all[:10])
        assert len(pairs) == 2 + MAX_REVIEW_PAIRS

        # 11th ALL pair and outside pair get no work and entry_review fails closed.
        assert build_work(s, sid, resolved_all[10], w.now(), all_pairs=resolved_all) is None
        assert build_work(s, sid, "OUTSIDEIDR", w.now(), all_pairs=resolved_all) is None

        candles = w.runtime._load_candles(s, resolved_all[10])
        refusal, review_id = entry_review(
            s, strat, sid, resolved_all[10], "4H", candles, w.now(), all_pairs=resolved_all
        )
        assert refusal == "builder_input_not_current"
        assert review_id is None


def test_dropped_all_pair_stops_being_reviewable(world) -> None:  # noqa: F811
    w, _ = world
    sid, _ = _setup_builder_strategy(w)
    _seed_candles(w, "SOLIDR")
    with w.factory() as s:
        set_allowlist(
            s,
            Allowlist(
                pairs=(),
                liquidity=LiquidityFilter(D("1000000"), D("1")),
                all_pairs=True,
                max_pairs=10,
            ),
            by="owner",
        )
        s.commit()

        assert build_work(s, sid, "SOLIDR", w.now(), all_pairs=("SOLIDR",)) is not None
        assert build_work(s, sid, "SOLIDR", w.now(), all_pairs=("ADAIDR",)) is None


def test_a_review_for_an_all_chosen_pair_can_be_recorded_and_shows_as_current(world) -> None:  # noqa: F811
    """End to end through the API: the worker is offered ALL-pair work, so the route that records
    its review must accept that pair too (it used to answer 409 review_work_changed)."""
    from tests.trader.test_indodax_builder import WORKER_TOKEN, post_review, review

    w, call = world
    with w.factory() as s:
        set_allowlist(
            s,
            Allowlist(
                pairs=("BTCIDR",),
                liquidity=LiquidityFilter(D("1"), D("5")),
                all_pairs=True,
                max_pairs=5,
            ),
            by="owner",
        )
        s.commit()
    w.runtime._all_pairs = ("ETHIDR",)
    _seed_candles(w, "ETHIDR")
    worker = {"X-Builder-Worker-Token": WORKER_TOKEN}
    jobs = call("GET", "/signal-builder/work", **worker).json()["data"]
    eth = [j for j in jobs if j["pair"] == "ETHIDR"]
    assert len(eth) == 1, jobs

    body = review(eth[0])
    body["pair"] = "ETHIDR"
    body["kronos"]["ticker"] = "ETHIDR"
    posted = post_review(call, body)
    assert posted.status_code == 200, posted.text

    listed = call("GET", "/signal-builder/reviews").json()["data"]
    assert [r["current"] for r in listed if r["pair"] == "ETHIDR"] == [True]

    # a pair that is neither named nor in the resolved set is still refused
    w.runtime._all_pairs = ()
    other = post_review(call, {**body, "identity": "0" * 64})
    assert other.status_code == 409
