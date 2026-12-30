"""Read-only market overview over daily_trading_summaries and sector metadata."""

from __future__ import annotations

from datetime import date, timedelta
from decimal import Decimal

from fastapi.testclient import TestClient

from aidss.db.base import get_sessionmaker
from aidss.db.models import Asset, DailyTradingSummary, Issuer, User, UserRole
from aidss.market.overview import load_market_overview
from aidss.security.passwords import hash_password


def _add_summary(
    session,
    ticker: str,
    session_date: date,
    *,
    close: str | Decimal | None = "1000",
    previous_close: str | Decimal | None = "1000",
    volume: str | Decimal | None = "10000",
    value: str | Decimal | None = "10000000",
    open_price: str | Decimal | None = None,
    high: str | Decimal | None = None,
    low: str | Decimal | None = None,
) -> None:
    def _dec(raw: str | Decimal | None) -> Decimal | None:
        if raw is None:
            return None
        return raw if isinstance(raw, Decimal) else Decimal(raw)

    session.add(
        DailyTradingSummary(
            ticker=ticker,
            session_date=session_date,
            open_price=_dec(open_price) if open_price is not None else _dec(close),
            high=_dec(high) if high is not None else _dec(close),
            low=_dec(low) if low is not None else _dec(close),
            close=_dec(close),
            previous_close=_dec(previous_close),
            volume=_dec(volume),
            value=_dec(value),
        )
    )


def _seed_prior_sessions(
    session,
    target_date: date,
    *,
    sessions: int,
    rows_per_session: int | list[int],
) -> list[date]:
    counts = (
        [rows_per_session] * sessions
        if isinstance(rows_per_session, int)
        else rows_per_session
    )
    dates: list[date] = []
    cursor = target_date - timedelta(days=1)
    while len(dates) < len(counts):
        if cursor.weekday() < 5:
            dates.append(cursor)
        cursor -= timedelta(days=1)
    dates.reverse()

    for on_date, count in zip(dates, counts, strict=True):
        for i in range(count):
            _add_summary(session, f"T{i:03d}", on_date, close="100", previous_close="100")
    return dates


def _headers_for_role(client: TestClient, email: str, role: UserRole) -> dict[str, str]:
    db = get_sessionmaker()()
    try:
        db.add(
            User(
                email=email,
                password_hash=hash_password("correct-horse-battery"),
                role=role,
            )
        )
        db.commit()
    finally:
        db.close()

    token = client.post(
        "/auth/login",
        json={"email": email, "password": "correct-horse-battery"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _assert_no_forbidden_terms(payload: object) -> None:
    text = repr(payload).lower()
    for term in ("ihsg", "live", "regime"):
        assert term not in text, f"unexpected term {term!r} in market overview payload"


# --- empty & missing session states -----------------------------------------


def test_no_data_at_all_returns_empty_overview_without_zeroes(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    response = client.get("/market-overview", headers=auth_headers)
    assert response.status_code == 200
    body = response.json()

    assert body["session_date"] is None
    assert body["completeness"]["row_count"] == 0
    assert body["completeness"]["prior_sessions_available"] == 0
    assert body["completeness"]["prior_median_row_count"] is None
    assert body["completeness"]["threshold_row_count"] is None
    assert body["completeness"]["is_incomplete"] is None
    assert body["completeness"]["status"] == "no_data"

    assert body["coverage"] == {
        "total_rows": 0,
        "covered": 0,
        "excluded": 0,
        "excluded_reasons": {},
    }
    assert body["breadth"]["advancers"] is None
    assert body["breadth"]["decliners"] is None
    assert body["breadth"]["unchanged"] is None
    assert body["breadth"]["advancers_pct"] is None
    assert body["breadth"]["decliners_pct"] is None
    assert body["breadth"]["unchanged_pct"] is None

    assert body["totals"]["total_value"] is None
    assert body["totals"]["total_volume"] is None
    assert body["top_movers"]["gainers"] == []
    assert body["top_movers"]["losers"] == []
    assert body["top_movers"]["by_value"] == []
    assert body["top_movers"]["by_volume"] == []
    assert body["sector_performance"]["sectors"] == []
    assert body["caveat"]
    _assert_no_forbidden_terms(body)


def test_requested_date_with_no_rows_reports_no_data(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    db = get_sessionmaker()()
    try:
        _seed_prior_sessions(db, date(2026, 5, 10), sessions=20, rows_per_session=5)
        db.commit()
    finally:
        db.close()

    response = client.get("/market-overview?session_date=2026-05-10", headers=auth_headers)
    assert response.status_code == 200
    body = response.json()

    assert body["session_date"] == "2026-05-10"
    assert body["completeness"]["status"] == "no_data"
    assert body["completeness"]["is_incomplete"] is None
    assert body["completeness"]["row_count"] == 0
    assert body["completeness"]["prior_sessions_available"] == 20
    assert body["totals"]["total_value"] is None
    assert body["totals"]["total_volume"] is None
    assert body["breadth"]["advancers"] is None
    _assert_no_forbidden_terms(body)


# --- exclusions, missing values, and sector attribution ---------------------


def test_aggregates_exclude_zero_volume_and_missing_fields_and_serialize_strings(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    on_date = date(2026, 6, 10)
    db = get_sessionmaker()()
    try:
        db.add_all(
            [
                Asset(ticker="BBCA", exchange="IDX", name="Bank Central Asia", sector="Financials"),
                # Blank Asset.sector falls back to Issuer.sector.
                Asset(ticker="BMRI", exchange="IDX", name="Bank Mandiri", sector="   "),
                Asset(ticker="TLKM", exchange="IDX", name="Telkom Indonesia", sector="Infra"),
                # Non-IDX asset with the same ticker must not override IDX sector.
                Asset(ticker="ASII", exchange="NYSE", name="Wrong Exchange", sector="Wrong"),
            ]
        )
        db.add_all(
            [
                Issuer(ticker="BMRI", name="PT Bank Mandiri Tbk", sector="Financials"),
                Issuer(ticker="ASII", name="PT Astra International Tbk", sector="Automotive"),
                Issuer(ticker="UNCL", name="Unclassified Corp", sector=None),
            ]
        )

        # Valid price-change issuers (5 total)
        _add_summary(
            db,
            "BBCA",
            on_date,
            close="1100",
            previous_close="1000",
            volume="100",
            value="110000",
        )  # +10.00%, Financials
        _add_summary(
            db,
            "BMRI",
            on_date,
            close="1050",
            previous_close="1000",
            volume="200",
            value="210000",
        )  # +5.00%, Financials (via Issuer fallback)
        _add_summary(
            db,
            "TLKM",
            on_date,
            close="900",
            previous_close="1000",
            volume="300",
            value="270000",
        )  # -10.00%, Infra
        _add_summary(
            db,
            "ASII",
            on_date,
            close="5000",
            previous_close="5000",
            volume="50",
            value="0",  # zero-when-missing value on a traded row
        )  # 0.00%, Automotive (via Issuer, ignoring NYSE Asset)
        _add_summary(
            db,
            "UNCL",
            on_date,
            close="200",
            previous_close="250",
            volume="400",
            value="80000",
        )  # -20.00%, missing sector

        # Excluded rows (5 total)
        _add_summary(
            db,
            "ZERO",
            on_date,
            close="500",
            previous_close="500",
            volume="0",
            value="0",
        )  # zero_volume
        _add_summary(
            db,
            "NPCL",
            on_date,
            close="400",
            previous_close="0",  # zero-when-missing previous_close (e.g. IPO day)
            volume="1000",
            value="400000",
        )  # missing_previous_close for price change, still valid volume & value
        _add_summary(
            db,
            "MPCL",
            on_date,
            close="300",
            previous_close=None,
            volume="500",
            value=None,
        )  # missing_previous_close + missing_value
        _add_summary(
            db,
            "NCLS",
            on_date,
            close="0",  # zero-when-missing close
            previous_close="300",
            volume="250",
            value="75000",
        )  # missing_close for price change, still valid volume & value
        _add_summary(
            db,
            "MVOL",
            on_date,
            close="500",
            previous_close="450",
            volume=None,
            value="100000",
        )  # missing_volume
        db.commit()
    finally:
        db.close()

    response = client.get("/market-overview?movers_limit=2", headers=auth_headers)
    assert response.status_code == 200
    body = response.json()

    assert body["session_date"] == "2026-06-10"
    assert body["completeness"]["row_count"] == 10
    assert body["completeness"]["prior_sessions_available"] == 0
    assert body["completeness"]["status"] == "insufficient_prior_sessions"
    assert body["completeness"]["is_incomplete"] is None

    # Price-change coverage: 5 covered (BBCA, BMRI, TLKM, ASII, UNCL), 5 excluded
    assert body["coverage"] == {
        "total_rows": 10,
        "covered": 5,
        "excluded": 5,
        "excluded_reasons": {
            "missing_close": 1,
            "missing_previous_close": 2,
            "missing_volume": 1,
            "zero_volume": 1,
        },
    }

    breadth = body["breadth"]
    assert breadth["advancers"] == 2
    assert breadth["decliners"] == 2
    assert breadth["unchanged"] == 1
    assert breadth["advancers_pct"] == "40.00"
    assert breadth["decliners_pct"] == "40.00"
    assert breadth["unchanged_pct"] == "20.00"
    assert breadth["coverage"] == body["coverage"]

    # Totals exclude zero_volume (ZERO), missing_volume (MVOL), and missing_value (ASII, MPCL)
    totals = body["totals"]
    assert totals["total_volume"] == "2800.00"
    assert totals["volume_coverage"] == {
        "total_rows": 10,
        "covered": 8,
        "excluded": 2,
        "excluded_reasons": {"missing_volume": 1, "zero_volume": 1},
    }
    assert totals["total_value"] == "1145000.00"
    assert totals["value_coverage"] == {
        "total_rows": 10,
        "covered": 6,
        "excluded": 4,
        "excluded_reasons": {
            "missing_value": 2,
            "missing_volume": 1,
            "zero_volume": 1,
        },
    }

    # All monetary/volume/percentage values are JSON strings, never floats/ints.
    assert isinstance(totals["total_value"], str)
    assert isinstance(totals["total_volume"], str)
    assert isinstance(breadth["advancers_pct"], str)

    # Top movers
    movers = body["top_movers"]
    assert movers["limit"] == 2
    assert [m["ticker"] for m in movers["gainers"]] == ["BBCA", "BMRI"]
    assert [m["change_pct"] for m in movers["gainers"]] == ["10.00", "5.00"]
    assert movers["gainers"][0]["change"] == "100.00000000"
    assert movers["gainers"][1]["sector"] == "Financials"
    assert [m["ticker"] for m in movers["losers"]] == ["UNCL", "TLKM"]
    assert [m["change_pct"] for m in movers["losers"]] == ["-20.00", "-10.00"]
    assert all(Decimal(m["change_pct"]) > 0 for m in movers["gainers"])
    assert all(Decimal(m["change_pct"]) < 0 for m in movers["losers"])

    # by_value / by_volume retain traded rows whose previous_close or close is missing,
    # keeping those unavailable fields as null rather than zero.
    assert [m["ticker"] for m in movers["by_value"]] == ["NPCL", "TLKM"]
    assert movers["by_value"][0]["previous_close"] is None
    assert movers["by_value"][0]["change"] is None
    assert movers["by_value"][0]["change_pct"] is None
    assert movers["by_value"][0]["value"] == "400000.00"
    assert [m["ticker"] for m in movers["by_volume"]] == ["NPCL", "MPCL"]
    assert movers["by_volume"][1]["value"] is None
    assert movers["by_volume"][1]["change_pct"] is None

    # Sector performance excludes UNCL (missing_sector) and ignores NYSE Asset for ASII.
    sector_perf = body["sector_performance"]
    assert sector_perf["coverage"] == {
        "total_rows": 10,
        "covered": 4,
        "excluded": 6,
        "excluded_reasons": {
            "missing_close": 1,
            "missing_previous_close": 2,
            "missing_sector": 1,
            "missing_volume": 1,
            "zero_volume": 1,
        },
    }
    sectors = {row["sector"]: row for row in sector_perf["sectors"]}
    assert [row["sector"] for row in sector_perf["sectors"]] == [
        "Financials",
        "Automotive",
        "Infra",
    ]
    assert sectors["Financials"]["issuers_covered"] == 2
    assert sectors["Financials"]["advancers"] == 2
    assert sectors["Financials"]["decliners"] == 0
    assert sectors["Financials"]["unchanged"] == 0
    assert sectors["Financials"]["equal_weight_change_pct"] == "7.50"
    assert sectors["Financials"]["median_change_pct"] == "7.50"
    assert sectors["Financials"]["total_value"] == "320000.00"
    assert sectors["Financials"]["value_covered"] == 2
    assert sectors["Financials"]["value_excluded"] == 0
    assert sectors["Financials"]["total_volume"] == "300.00"
    assert sectors["Financials"]["volume_covered"] == 2

    # ASII has zero-when-missing value, so sector total_value is null (not "0").
    assert sectors["Automotive"]["total_value"] is None
    assert sectors["Automotive"]["value_covered"] == 0
    assert sectors["Automotive"]["value_excluded"] == 1
    assert sectors["Automotive"]["equal_weight_change_pct"] == "0.00"
    assert sectors["Automotive"]["total_volume"] == "50.00"

    assert sectors["Infra"]["equal_weight_change_pct"] == "-10.00"
    _assert_no_forbidden_terms(body)


def test_all_zero_volume_session_returns_null_totals_and_breadth(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    on_date = date(2026, 7, 1)
    db = get_sessionmaker()()
    try:
        _add_summary(db, "AAAA", on_date, close="100", previous_close="100", volume="0", value="0")
        _add_summary(db, "BBBB", on_date, close="200", previous_close="190", volume="0", value="0")
        db.commit()
    finally:
        db.close()

    body = client.get("/market-overview", headers=auth_headers).json()
    assert body["coverage"] == {
        "total_rows": 2,
        "covered": 0,
        "excluded": 2,
        "excluded_reasons": {"zero_volume": 2},
    }
    assert body["breadth"]["advancers"] is None
    assert body["breadth"]["decliners"] is None
    assert body["breadth"]["unchanged"] is None
    assert body["totals"]["total_value"] is None
    assert body["totals"]["total_volume"] is None
    assert body["top_movers"]["gainers"] == []
    assert body["top_movers"]["losers"] == []
    assert body["sector_performance"]["sectors"] == []


# --- completeness checks (90% of median of previous 20 sessions) ------------


def test_partial_session_below_90pct_of_prior_20_median_is_flagged_incomplete(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    target = date(2026, 8, 20)
    db = get_sessionmaker()()
    try:
        # 20 prior sessions: 10 with 10 rows and 10 with 12 rows -> median 11, 90% = 9.9
        _seed_prior_sessions(db, target, sessions=20, rows_per_session=[10] * 10 + [12] * 10)
        # 9 rows < 9.9 -> incomplete_session
        for i in range(9):
            _add_summary(db, f"T{i:03d}", target, close="110", previous_close="100")
        db.commit()
    finally:
        db.close()

    body = client.get(
        f"/market-overview?session_date={target.isoformat()}",
        headers=auth_headers,
    ).json()
    comp = body["completeness"]
    assert comp["row_count"] == 9
    assert comp["prior_sessions_available"] == 20
    assert Decimal(comp["prior_median_row_count"]) == Decimal("11")
    assert Decimal(comp["threshold_row_count"]) == Decimal("9.9")
    assert comp["is_incomplete"] is True
    assert comp["status"] == "incomplete_session"
    assert "incomplete" in body["caveat"].lower()


def test_session_at_exact_90pct_boundary_is_complete(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    target = date(2026, 8, 21)
    db = get_sessionmaker()()
    try:
        _seed_prior_sessions(db, target, sessions=20, rows_per_session=10)
        # 9 rows == 90% of 10 -> complete
        for i in range(9):
            _add_summary(db, f"T{i:03d}", target, close="100", previous_close="100")
        db.commit()
    finally:
        db.close()

    body = client.get(
        f"/market-overview?session_date={target.isoformat()}",
        headers=auth_headers,
    ).json()
    comp = body["completeness"]
    assert comp["row_count"] == 9
    assert Decimal(comp["prior_median_row_count"]) == Decimal("10")
    assert Decimal(comp["threshold_row_count"]) == Decimal("9")
    assert comp["is_incomplete"] is False
    assert comp["status"] == "complete"


def test_newest_session_selected_by_default_and_explicit_date_selects_older(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    older = date(2026, 9, 1)
    newer = date(2026, 9, 2)
    db = get_sessionmaker()()
    try:
        _add_summary(
            db, "AAAA", older, close="90", previous_close="100", volume="100", value="9000"
        )
        _add_summary(
            db, "AAAA", newer, close="120", previous_close="100", volume="200", value="24000"
        )
        db.commit()
    finally:
        db.close()

    latest = client.get("/market-overview", headers=auth_headers).json()
    assert latest["session_date"] == newer.isoformat()
    assert latest["breadth"]["advancers"] == 1
    assert latest["breadth"]["decliners"] == 0

    historic = client.get(
        f"/market-overview?session_date={older.isoformat()}",
        headers=auth_headers,
    ).json()
    assert historic["session_date"] == older.isoformat()
    assert historic["breadth"]["advancers"] == 0
    assert historic["breadth"]["decliners"] == 1


# --- negative / non-finite values & direct module use -----------------------


def test_non_finite_and_negative_values_are_excluded_not_poisoning(session) -> None:
    on_date = date(2026, 10, 1)
    _add_summary(
        session, "GOOD", on_date, close="100", previous_close="100", volume="10", value="1000"
    )
    _add_summary(
        session, "NEGV", on_date, close="100", previous_close="100", volume="-5", value="1000"
    )
    _add_summary(
        session, "NEGC", on_date, close="-10", previous_close="100", volume="10", value="1000"
    )
    _add_summary(
        session, "NANP", on_date, close="100", previous_close="NaN", volume="10", value="1000"
    )
    _add_summary(
        session, "INFV", on_date, close="100", previous_close="100", volume="10", value="Infinity"
    )
    session.flush()

    overview = load_market_overview(session, on_date=on_date)
    assert overview.coverage.covered == 2  # GOOD and INFV have valid volume, close, previous_close
    assert overview.coverage.excluded == 3
    assert overview.coverage.excluded_reasons == {
        "missing_close": 1,
        "missing_previous_close": 1,
        "missing_volume": 1,
    }
    assert overview.totals.total_value == Decimal("3000")
    assert overview.totals.value_coverage.covered == 3
    assert overview.totals.value_coverage.excluded_reasons == {
        "missing_value": 1,
        "missing_volume": 1,
    }
    assert overview.totals.total_volume == Decimal("40")
    assert overview.totals.volume_coverage.covered == 4
    assert overview.totals.volume_coverage.excluded_reasons == {"missing_volume": 1}


def test_tiny_price_move_is_not_rounded_into_unchanged(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    on_date = date(2026, 10, 2)
    db = get_sessionmaker()()
    try:
        # -0.001% move must remain a decliner (not unchanged) and must not serialize as "-0.00".
        _add_summary(
            db,
            "TINY",
            on_date,
            close="99999",
            previous_close="100000",
            volume="10",
            value="999990",
        )
        db.commit()
    finally:
        db.close()

    body = client.get("/market-overview", headers=auth_headers).json()
    assert body["breadth"]["decliners"] == 1
    assert body["breadth"]["unchanged"] == 0
    assert body["top_movers"]["losers"][0]["ticker"] == "TINY"
    assert body["top_movers"]["losers"][0]["change_pct"] == "0.00"


# --- permissions ------------------------------------------------------------


def test_market_overview_requires_auth_and_matches_analysis_read_permission(
    client: TestClient,
) -> None:
    assert client.get("/market-overview").status_code == 401

    for role in (UserRole.VIEWER, UserRole.TRADER, UserRole.INVESTOR, UserRole.ADMIN):
        headers = _headers_for_role(client, f"{role.value}@example.com", role)
        response = client.get("/market-overview", headers=headers)
        assert response.status_code == 200, f"{role.value} should hold read:analysis"
