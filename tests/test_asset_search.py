"""Read-only global ticker search tests for non-admin and admin users."""

from __future__ import annotations

from fastapi.testclient import TestClient

from aidss.db.base import get_sessionmaker
from aidss.db.models import Asset, Issuer, User, UserRole
from aidss.security.passwords import hash_password


def _headers_for(client: TestClient, email: str, role: UserRole) -> dict[str, str]:
    db = get_sessionmaker()()
    try:
        db.add(User(email=email, password_hash=hash_password("correct-horse-battery"), role=role))
        db.commit()
    finally:
        db.close()
    token = client.post(
        "/auth/login",
        json={"email": email, "password": "correct-horse-battery"},
    ).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def _seed_issuers_and_assets() -> None:
    db = get_sessionmaker()()
    try:
        db.add_all(
            [
                Issuer(
                    ticker="BBCA",
                    name="Bank Central Asia Tbk",
                    sector="Financials",
                    sub_sector="Banks",
                    is_listed=True,
                ),
                Issuer(
                    ticker="BBRI",
                    name="Bank Rakyat Indonesia Tbk",
                    sector="Financials",
                    sub_sector="Banks",
                    is_listed=True,
                ),
                Issuer(
                    ticker="ADRO",
                    name="Alamtri Resources Indonesia Tbk",
                    sector="Energy",
                    sub_sector="Oil, Gas & Coal",
                    is_listed=True,
                ),
                Issuer(
                    ticker="OBBC",
                    name="Sample Substring Issuer",
                    sector="Industrials",
                    sub_sector="Industrial Goods",
                    is_listed=True,
                ),
                Issuer(
                    ticker="ZZZX",
                    name="Delisted BBC Holding",
                    sector="Financials",
                    is_listed=False,
                ),
                Issuer(
                    ticker="PCTT",
                    name="Promo 100% Real Tbk",
                    sector="Consumer",
                    is_listed=True,
                ),
                Issuer(
                    ticker="UNDS",
                    name="A_B Corp Tbk",
                    sector="Consumer",
                    is_listed=True,
                ),
                Issuer(
                    ticker="BSLH",
                    name="Path\\Co Tbk",
                    sector="Consumer",
                    is_listed=True,
                ),
                Asset(
                    ticker="BBCA",
                    exchange="IDX",
                    name="Bank Central Asia Tbk",
                    sector="Financials",
                    is_active=True,
                ),
                Asset(
                    ticker="UNEX",
                    exchange="IDX",
                    name="Unlisted Custom Asset",
                    sector="Technology",
                    is_active=True,
                ),
                Asset(
                    ticker="INAC",
                    exchange="IDX",
                    name="Inactive BBC Asset",
                    sector="Technology",
                    is_active=False,
                ),
            ]
        )
        db.commit()
    finally:
        db.close()


def test_search_requires_authentication(client: TestClient) -> None:
    assert client.get("/assets/search", params={"q": "BBC"}).status_code == 401


def test_every_analysis_read_role_can_search_while_admin_issuers_stays_restricted(
    client: TestClient,
) -> None:
    _seed_issuers_and_assets()
    for role in (UserRole.VIEWER, UserRole.TRADER, UserRole.INVESTOR, UserRole.ADMIN):
        headers = _headers_for(client, f"{role.value}@example.com", role)
        res = client.get("/assets/search", params={"q": "BBCA"}, headers=headers)
        assert res.status_code == 200, role.value
        assert [item["ticker"] for item in res.json()] == ["BBCA"]
        if role is not UserRole.ADMIN:
            assert client.get("/admin/issuers", headers=headers).status_code == 403


def test_search_merges_issuers_and_assets_and_deduplicates_with_registered_flag(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    _seed_issuers_and_assets()
    res = client.get("/assets/search", params={"q": "bank"}, headers=auth_headers)
    assert res.status_code == 200
    by_ticker = {item["ticker"]: item for item in res.json()}
    assert set(by_ticker) == {"BBCA", "BBRI"}
    assert by_ticker["BBCA"]["registered"] is True
    assert by_ticker["BBCA"]["sub_sector"] == "Banks"
    assert by_ticker["BBRI"]["registered"] is False
    assert set(by_ticker["BBCA"].keys()) == {
        "ticker",
        "name",
        "exchange",
        "sector",
        "sub_sector",
        "registered",
    }

    custom = client.get("/assets/search", params={"q": "unex"}, headers=auth_headers)
    assert custom.status_code == 200
    assert custom.json() == [
        {
            "ticker": "UNEX",
            "name": "Unlisted Custom Asset",
            "exchange": "IDX",
            "sector": "Technology",
            "sub_sector": None,
            "registered": True,
        }
    ]


def test_search_excludes_delisted_issuers_and_inactive_assets(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    _seed_issuers_and_assets()
    res = client.get("/assets/search", params={"q": "bbc"}, headers=auth_headers)
    assert res.status_code == 200
    tickers = [item["ticker"] for item in res.json()]
    assert "ZZZX" not in tickers
    assert "INAC" not in tickers
    assert tickers == ["BBCA", "OBBC"]


def test_search_ranks_exact_then_prefix_then_substring_then_name(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    db = get_sessionmaker()()
    try:
        db.add_all(
            [
                Issuer(ticker="XYZW", name="Alpha BB Holding", is_listed=True),
                Issuer(ticker="ABBC", name="Gamma Corp", is_listed=True),
                Issuer(ticker="BBCA", name="Delta Corp", is_listed=True),
                Issuer(ticker="BB", name="Exact Code Corp", is_listed=True),
                Issuer(ticker="BBAA", name="Beta Corp", is_listed=True),
            ]
        )
        db.commit()
    finally:
        db.close()

    res = client.get("/assets/search", params={"q": "bb"}, headers=auth_headers)
    assert res.status_code == 200
    assert [item["ticker"] for item in res.json()] == ["BB", "BBAA", "BBCA", "ABBC", "XYZW"]


def test_search_escapes_like_wildcards(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    _seed_issuers_and_assets()

    pct = client.get("/assets/search", params={"q": "%"}, headers=auth_headers)
    assert pct.status_code == 200
    assert [item["ticker"] for item in pct.json()] == ["PCTT"]

    under = client.get("/assets/search", params={"q": "_"}, headers=auth_headers)
    assert under.status_code == 200
    assert [item["ticker"] for item in under.json()] == ["UNDS"]

    slash = client.get("/assets/search", params={"q": "\\"}, headers=auth_headers)
    assert slash.status_code == 200
    assert [item["ticker"] for item in slash.json()] == ["BSLH"]


def test_search_caps_results_and_handles_blank_or_oversized_limits(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    db = get_sessionmaker()()
    try:
        db.add_all(
            [
                Issuer(ticker=f"T{i:03d}", name=f"Cap Test {i}", is_listed=True)
                for i in range(30)
            ]
        )
        db.commit()
    finally:
        db.close()

    default_res = client.get("/assets/search", params={"q": "cap test"}, headers=auth_headers)
    assert default_res.status_code == 200
    assert len(default_res.json()) == 15

    capped_res = client.get(
        "/assets/search", params={"q": "cap test", "limit": 5}, headers=auth_headers
    )
    assert capped_res.status_code == 200
    assert len(capped_res.json()) == 5

    assert (
        client.get("/assets/search", params={"q": "cap test", "limit": 26}, headers=auth_headers)
        .status_code
        == 422
    )
    assert client.get("/assets/search", params={"q": ""}, headers=auth_headers).status_code == 422
    blank = client.get("/assets/search", params={"q": "   "}, headers=auth_headers)
    assert blank.status_code == 200
    assert blank.json() == []
