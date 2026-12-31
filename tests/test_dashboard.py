"""Per-account custom dashboard layout API and migration tests."""

from __future__ import annotations

import uuid

from fastapi.testclient import TestClient

from aidss.db.base import get_sessionmaker
from aidss.db.models import User, UserRole
from aidss.security.passwords import hash_password

EXPECTED_DEFAULT = [
    "watchlist",
    "portfolio",
    "market_overview",
    "alerts",
    "stock_picks",
]


def _login_as(client: TestClient, email: str, role: UserRole) -> dict[str, str]:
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

    resp = client.post(
        "/auth/login",
        json={"email": email, "password": "correct-horse-battery"},
    )
    assert resp.status_code == 200
    return {"Authorization": f"Bearer {resp.json()['access_token']}"}


def test_default_layout_returns_all_widgets_in_spec_order(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    resp = client.get("/me/dashboard", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["widgets"] == EXPECTED_DEFAULT
    assert body["available_widgets"] == EXPECTED_DEFAULT
    assert body["is_default"] is True
    assert body["updated_at"] is None


def test_save_and_read_custom_layout(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    saved = client.put(
        "/me/dashboard",
        headers=auth_headers,
        json={"widgets": ["stock_picks", "watchlist", "market_overview"]},
    )
    assert saved.status_code == 200
    saved_body = saved.json()
    assert saved_body["widgets"] == ["stock_picks", "watchlist", "market_overview"]
    assert saved_body["available_widgets"] == EXPECTED_DEFAULT
    assert saved_body["is_default"] is False
    assert saved_body["updated_at"] is not None

    loaded = client.get("/me/dashboard", headers=auth_headers)
    assert loaded.status_code == 200
    assert loaded.json()["widgets"] == ["stock_picks", "watchlist", "market_overview"]
    assert loaded.json()["is_default"] is False


def test_empty_layout_is_allowed_and_distinct_from_default(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    saved = client.put("/me/dashboard", headers=auth_headers, json={"widgets": []})
    assert saved.status_code == 200
    assert saved.json()["widgets"] == []
    assert saved.json()["is_default"] is False

    loaded = client.get("/me/dashboard", headers=auth_headers)
    assert loaded.status_code == 200
    assert loaded.json()["widgets"] == []
    assert loaded.json()["is_default"] is False


def test_layout_is_isolated_per_account(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    other_headers = _login_as(client, "other@example.com", UserRole.INVESTOR)
    resp = client.put("/me/dashboard", headers=auth_headers, json={"widgets": ["alerts"]})
    assert resp.status_code == 200

    other = client.get("/me/dashboard", headers=other_headers)
    assert other.status_code == 200
    assert other.json()["widgets"] == EXPECTED_DEFAULT
    assert other.json()["is_default"] is True


def test_rejects_unknown_widget_ids(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    for bad in (["watchlist", "nonexistent"], ["Watchlist"], ["watchlist "]):
        resp = client.put("/me/dashboard", headers=auth_headers, json={"widgets": bad})
        assert resp.status_code == 422
        assert "unknown" in resp.json()["detail"].lower()


def test_rejects_duplicate_widget_ids(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    resp = client.put(
        "/me/dashboard",
        headers=auth_headers,
        json={"widgets": ["watchlist", "alerts", "watchlist"]},
    )
    assert resp.status_code == 422
    assert "duplicate" in resp.json()["detail"].lower()
    assert "watchlist" in resp.json()["detail"]


def test_removed_widget_ids_in_stored_row_are_ignored_on_read(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    from sqlalchemy import select

    from aidss.db.models import DashboardLayout

    db = get_sessionmaker()()
    try:
        user = db.scalar(select(User).where(User.email == "investor@example.com"))
        assert user is not None
        db.add(
            DashboardLayout(
                user_id=user.id,
                widgets=[
                    "retired_widget",
                    "market_overview",
                    "also_gone",
                    "watchlist",
                    "watchlist",
                ],
            )
        )
        db.commit()
    finally:
        db.close()

    resp = client.get("/me/dashboard", headers=auth_headers)
    assert resp.status_code == 200
    body = resp.json()
    assert body["widgets"] == ["market_overview", "watchlist"]
    assert body["is_default"] is False


def test_only_retired_ids_reads_as_empty_non_default_layout(
    client: TestClient, auth_headers: dict[str, str]
) -> None:
    from sqlalchemy import select

    from aidss.db.models import DashboardLayout

    db = get_sessionmaker()()
    try:
        user = db.scalar(select(User).where(User.email == "investor@example.com"))
        assert user is not None
        db.add(DashboardLayout(user_id=user.id, widgets=["old_one", "old_two"]))
        db.commit()
    finally:
        db.close()

    resp = client.get("/me/dashboard", headers=auth_headers)
    assert resp.status_code == 200
    assert resp.json()["widgets"] == []
    assert resp.json()["is_default"] is False


def test_requires_auth_and_allows_viewer_and_trader(client: TestClient) -> None:
    assert client.get("/me/dashboard").status_code == 401
    assert client.put("/me/dashboard", json={"widgets": ["alerts"]}).status_code == 401

    for role in (UserRole.VIEWER, UserRole.TRADER):
        headers = _login_as(client, f"{role.value}-{uuid.uuid4().hex[:6]}@example.com", role)
        assert client.get("/me/dashboard", headers=headers).status_code == 200
        saved = client.put(
            "/me/dashboard", headers=headers, json={"widgets": ["market_overview", "stock_picks"]}
        )
        assert saved.status_code == 200
        assert saved.json()["widgets"] == ["market_overview", "stock_picks"]


def test_dashboard_migration_upgrade_and_downgrade(tmp_path) -> None:
    import importlib.util
    from pathlib import Path

    from alembic.migration import MigrationContext
    from alembic.operations import Operations
    from sqlalchemy import create_engine, inspect

    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "d4f8a1c6e290_dashboard_layouts.py"
    )
    assert migration_path.exists(), "dashboard_layouts migration is missing"
    spec = importlib.util.spec_from_file_location("dash_mig", migration_path)
    assert spec is not None and spec.loader is not None
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    assert mod.down_revision == "b7e4c2a91f03"

    engine = create_engine(f"sqlite:///{tmp_path / 'mig.db'}")
    with engine.begin() as conn:
        # Provide minimal users table for the FK target.
        conn.exec_driver_sql("CREATE TABLE users (id CHAR(36) PRIMARY KEY)")
        ctx = MigrationContext.configure(conn)
        with Operations.context(ctx):
            mod.upgrade()
        assert "dashboard_layouts" in inspect(conn).get_table_names()
        cols = {col["name"] for col in inspect(conn).get_columns("dashboard_layouts")}
        assert {"user_id", "widgets", "updated_at"} <= cols
        with Operations.context(ctx):
            mod.downgrade()
        assert "dashboard_layouts" not in inspect(conn).get_table_names()
    engine.dispose()
