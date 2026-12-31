# 03 — Analysis Platform API Additions (Revamp)

| | |
|---|---|
| **Status** | Original revamp (`8bfc916..f1736f2`) plus decision and alert price metadata. Local tests passed; deployment pending. |
| **Scope** | `src/aidss/api/`, `src/aidss/market/overview.py`, `src/aidss/domain/types.py`, quote adapters and monitoring |
| **Guarantee** | Read-only and additive; no order, broker, or execution routes (`tests/test_architecture_constraints.py`) |

This document records the HTTP contract changes added to the **AIDSS analysis platform** API by the revamp. The Trader operator API remains documented separately in `00-API-STANDARDS.md` and `01-TRADER-API.md`.

Frontend types in `frontend/src/api/schema.d.ts` contain `/assets/search`, `/market-overview`, and the provenance fields below.

---

## 1. `GET /market-overview`

Defined in `src/aidss/api/routes/market.py`, backed by `src/aidss/market/overview.py`.

- **Permission:** `Permission.READ_ANALYSIS`
- **Query parameters:**
  - `session_date` (`date | None`, default `None`): end-of-session date to summarize. Defaults to the newest `session_date` in `daily_trading_summaries`.
  - `movers_limit` (`int`, default `10`, range `1..50`): maximum rows returned in each mover list.
- **Data sources:**
  - `source`: `"daily_trading_summaries"`
  - `sector_source`: `"assets.sector_with_issuers_fallback"` (reads `Asset` for `exchange="IDX"`, falling back to `Issuer` when `Asset` is absent or has a blank name or sector).
- **Computation rules (all `Decimal`):**
  - Untraded rows (`volume == 0`) are excluded as `"zero_volume"` instead of counting as unchanged or dragging averages toward zero.
  - Missing or non-positive values are excluded and counted under `"missing_volume"`, `"missing_value"`, `"missing_close"`, `"missing_previous_close"`, or `"missing_sector"`.
  - Completeness reuses `aidss.picks.replay.session_completeness`: compares the session row count against `90%` of the median of the previous `20` stored sessions. When fewer than `20` prior sessions exist (`"insufficient_prior_sessions"`) or no rows exist (`"no_data"`), `is_incomplete` is `null` rather than guessing.
  - Mover lists (`gainers`, `losers`, `by_value`, `by_volume`) sort on unrounded `Decimal` values with ticker tie-breaking. Sector performance includes `equal_weight_change_pct` and `median_change_pct`, sorted descending by unrounded mean change.
  - No index (no IHSG series exists in the repository), no real-time quote claim, and no market-regime label are returned.
- **Response schema (`MarketOverviewResponse`):**
  - `session_date`, `source`, `sector_source`, `caveat`
  - `completeness` (`SessionCompletenessResponse`): `row_count`, `prior_sessions_available`, `prior_window`, `threshold_pct`, `prior_median_row_count`, `threshold_row_count`, `is_incomplete`, `status` (`"complete" | "incomplete_session" | "insufficient_prior_sessions" | "no_data"`)
  - `coverage` (`OverviewCoverageResponse`): `total_rows`, `covered`, `excluded`, `excluded_reasons`
  - `breadth` (`MarketBreadthResponse`): `advancers`, `decliners`, `unchanged`, `advancers_pct`, `decliners_pct`, `unchanged_pct`, `coverage` (counts and percentages are `null` when no rows qualify)
  - `totals` (`MarketTotalsResponse`): `total_value`, `value_coverage`, `total_volume`, `volume_coverage`
  - `top_movers` (`MarketMoversResponse`): `limit`, `gainers`, `losers`, `price_change_coverage`, `by_value`, `value_coverage`, `by_volume`, `volume_coverage`
  - `sector_performance` (`SectorPerformanceResponse`): `sectors[]` (`sector`, `issuers_covered`, `advancers`, `decliners`, `unchanged`, `equal_weight_change_pct`, `median_change_pct`, `total_value`, `value_covered`, `value_excluded`, `total_volume`, `volume_covered`), `coverage`

---

## 2. `GET /assets/search`

Defined in `src/aidss/api/routes/assets.py`.

- **Permission:** `Permission.READ_ANALYSIS` (read-only lookup so non-admin roles can search without access to `/admin/issuers`).
- **Query parameters:**
  - `q` (`str`, length `1..80`): matches ticker code or company name (case-insensitive substring with `\`, `%`, and `_` escaped for SQL `LIKE`). Blank after trimming returns `[]`.
  - `limit` (`int`, default `15`, range `1..25`): maximum merged rows returned.
- **Sources and ranking:**
  - Reads listed `Issuer` rows (`is_listed` is true) and active `Asset` rows (`is_active` is true), merging by ticker and setting `registered: true` when an active `Asset` row exists.
  - Ranked deterministically: exact ticker match (`0`), ticker prefix (`1`), ticker substring (`2`), name substring (`3`), then alphabetical by `ticker`.
- **Response schema (`list[TickerSearchResult]`):**
  - `ticker`, `name`, `exchange` (defaults to `"IDX"` for unregistered issuers), `sector`, `sub_sector`, `registered`.

---

## 3. Additive Price Provenance Fields

`PriceProvenance` (`src/aidss/domain/types.py`) and `PriceProvenanceResponse` (`src/aidss/api/schemas.py`) add three nullable fields:

| Field | Type | Meaning |
|---|---|---|
| `data_source` | `str \| None` | Recorded source identifier of the latest price input (for example `idx_trading_summary` or a candle row's `source`) |
| `latest_data_at` | `datetime \| date \| str \| None` | Recorded price timestamp, or a session date when only the day was recorded |
| `is_delayed` | `bool \| None` | `null` when feed delay was not recorded; historical rows do not infer delay from current provider settings |

### Endpoints carrying provenance

| Endpoint / Model | Shape | Notes |
|---|---|---|
| `GET /assets/{ticker}/candles` (`CandleResponse`) | `data_source`, `latest_data_at`, `is_delayed` | Populated per candle from `row.source` and `row.timestamp`; `is_delayed` is `null` |
| `GET /assets/{ticker}/indicators` (`IndicatorSnapshotResponse`) | `data_source`, `latest_data_at`, `is_delayed` | From `candles[-1].provenance` |
| `POST /assets/{ticker}/analysis`, `GET /assets/{ticker}/analysis` (`AnalysisResponse`) | Top-level + nested `recommendation` | Captured from `context.candles[-1].provenance` on run; older stored results return `null` |
| `GET /assets/{ticker}/recommendation` (`RecommendationResponse`) | `data_source`, `latest_data_at`, `is_delayed` | Read from stored analysis payload; older stored results return `null` |
| `GET /assets/{ticker}/decisions`, `POST /assets/{ticker}/decisions/settle` (`TradingDecisionResponse`) | `data_source`, `latest_data_at`, `is_delayed` | Entry bar from the decision's linked analysis for the same asset. The later settlement bar only supplies the outcome. Missing links or provenance return `null` fields. |
| `GET /alerts` (`AlertResponse`) | `data_source`, `latest_data_at`, `is_delayed` | Observed quote at alert creation, with date-only precision when the provider reports just a trading day. Trigger time and reference levels are separate. Agenda and legacy alerts without a recorded quote return `null` fields. |
| `POST /assets/{ticker}/forecast` (`KronosForecastResponse`) | `data_source`, `latest_data_at`, `is_delayed` | From `candles[-1].provenance` |
| `GET /assets/{ticker}/strategy` (`StrategyResponse`) | `data_source`, `latest_data_at`, `is_delayed`, plus `analysis_result_id` | Read via `recommendation_provenance(result)` from the matching `AnalysisResult` so chart/analysis mismatches can be detected |
| `GET /market-scan` (`MarketScanResponse`) | `data_source`, `latest_data_at` (`date`), `is_delayed` | From `scan_provenance(row)` (`signals["data_source"]` and `signals["as_of"]`, avoiding treating `scanned_at` as the ticker's last trade date) |
| `GET /stock-picks` (`ScreenedAsset`) | `data_source`, `latest_data_at`, `is_delayed` | From `candles[-1].provenance` (live screen) or `scan_provenance(row)` (stored scan) |
| `GET /assets/{ticker}/evidence` (`ChartEvidence` dict) | `recommendation_provenance`, per-bar `data_source` | Keeps recommendation provenance separate from newer chart bars |
| `POST /portfolio/analysis` (`PortfolioContext` holdings) | `data_source`, `latest_data_at`, `is_delayed` | `load_positions` reuses `load_candles(..., Timeframe.D1, limit=1)` so each priced holding keeps its bar provenance |

The frontend displays each missing field as unknown. Alerts keep the original quote snapshot's delay flag, `not provider.supports_realtime()`, which describes the feed's capability at that poll. It does not measure latency. A `false` flag displays as “No delay reported”.

---

## 4. Existing Endpoints Newly Consumed or Referenced by the Revamp

No new routes were added for these; the frontend now calls or relies on them directly:

- `GET /portfolio/analysis` and `POST /portfolio/simulate` (`src/aidss/api/routes/portfolio.py`): historical risk, correlation matrix, and what-if simulation.
- `GET /assets/{ticker}/decisions` and `POST /assets/{ticker}/decisions/settle` (`src/aidss/api/routes/analysis.py`): decision history tab on the asset page.
- `GET /auth/registration-status` (`src/aidss/api/routes/auth.py`): registration-aware public landing actions and sign-in/sign-up page gating.

---

## 5. Custom Dashboard Layout (`GET /me/dashboard`, `PUT /me/dashboard`)

Defined in `src/aidss/api/routes/personal.py`, backed by `DashboardLayout` (`dashboard_layouts` table, additive migration `d4f8a1c6e290`, branching from `b7e4c2a91f03`).

- **Permission:** `Permission.READ_ANALYSIS` (scoped to `user.id`).
- **Known widget IDs (default order):** `"watchlist"`, `"portfolio"`, `"market_overview"`, `"alerts"`, `"stock_picks"`.
- **`GET /me/dashboard`:** returns `DashboardLayoutResponse` (`widgets`, `available_widgets`, `is_default`, `updated_at`).
  - With no stored row, returns all five widgets in the default order with `is_default: true` and `updated_at: null`.
  - With a stored row, returns `is_default: false` and filters out any stored ID that no longer exists (plus defensive deduplication) so retired widgets do not break the page.
- **`PUT /me/dashboard`:** accepts `DashboardLayoutUpdate` (`{"widgets": string[]}`), replaces the caller's ordered list of visible widgets, and returns `DashboardLayoutResponse`.
  - An empty list `[]` is valid (hides all widgets, distinct from `is_default: true`).
  - Unknown IDs (case-sensitive) and duplicate IDs are rejected with HTTP `422` naming the offending values.
  - No new runtime dependencies; `/dashboard` renders visible widgets in stored order and makes no data requests for hidden widgets.
