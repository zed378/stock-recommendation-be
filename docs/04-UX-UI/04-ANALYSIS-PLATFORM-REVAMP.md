# 04 — Analysis Platform Revamp UX

| | |
|---|---|
| **Status** | Original revamp (`8bfc916..f1736f2`) plus decision and alert price metadata. Local build verified; deployment pending. |
| **Scope** | `frontend/src/` (excluding `frontend/src/trader/`), `frontend/index.html`, `frontend/vite.config.ts`, `frontend/nginx.conf` |
| **Plan refs** | `docs/superpowers/plans/2026-12-30-aidss-revamp.md`, `docs/superpowers/plans/2026-12-30-landing-revamp.md` |

This document summarizes what the revamp added to the **AIDSS analysis platform** web interface. Trader operator screens (`01-TRADING-DASHBOARD-SPEC.md`, `02-APPROVAL-QUEUE-AND-CONTROLS.md`) and Trader runtime behaviour are unchanged; the `StateBar` and `HALT` control remain mounted on every signed-in page.

All UI strings go through `frontend/src/i18n/messages.ts` in Indonesian and English. Missing figures render as missing with their reason (never zero).

---

## 1. Design Tokens and Self-Hosted Typography

Updated in `frontend/src/index.css`, `frontend/src/components/primitives.tsx`, `frontend/public/fonts/README.md`, and chart canvas configs (`EvidenceChart.tsx`, `PriceChart.tsx`):

- **Palette:** Keeps the existing dark palette (`--color-surface: #0b0f14`, `--color-raised: #121821`, `--color-hover: #1a2230`, `--color-line: #1e2733`).
- **Raised text tokens:** `--color-muted` raised from `#8b98a9` to `#9aa7b8`, `--color-faint` from `#5c6b7d` to `#7a8a9e`, and `--color-hold` from `#6b7f95` to `#7c98ba`. Computed WCAG 2.x contrast ratios across `surface` / `raised` / `hover`:
  - `ink` (`#e6edf3`): `16.27:1` / `15.08:1` / `13.51:1`
  - `muted` (`#9aa7b8`): `7.86:1` / `7.29:1` / `6.53:1`
  - `faint` (`#7a8a9e`): `5.45:1` / `5.06:1` / `4.53:1`
  - `hold` (`#7c98ba`): `6.46:1` / `5.99:1` / `5.37:1`
  - `buy` (`#26a69a`): `6.41:1` / `5.94:1` / `5.32:1`
  - `watch` (`#b8893f`): `6.12:1` / `5.68:1` / `5.08:1`
  - `sell` (`#ef5350`): `5.51:1` / `5.11:1` / `4.58:1`
- **Self-hosted fonts (Latin subset, SIL OFL 1.1, no third-party font requests):**
  - App (`index.css`): `Inter` (`inter-latin.woff2`, variable 400 to 700) and `IBM Plex Mono` (`ibm-plex-mono-latin-{400,500,600}-normal.woff2`, from `@fontsource/ibm-plex-mono` 6.0.1), replacing the unloaded `JetBrains Mono` reference in CSS and chart canvases.
  - Landing page (`landing.css`): `Newsreader` display cut plus the same `inter-latin.woff2` file.
- **Interaction and motion:** `cursor: pointer` on enabled interactive controls, `cursor: not-allowed` on disabled controls, focus-visible outlines on form controls instead of `outline-none`, and `prefers-reduced-motion: reduce` overrides. Enforced by `frontend/src/components/__tests__/DesignTokens.test.ts`.

---

## 2. Navigation Groups

`frontend/src/components/navigation.ts` regroups existing routes into five analysis groups plus Trader (when permitted) and System, keeping all previous URLs intact and adding `/market-overview` (`App.tsx`, `lazyPages.ts`):

| Group | Visibility | Routes |
|---|---|---|
| Intelligence | All signed-in users | `/picks`, `/market-overview` |
| Research | All signed-in users | `/screens`, `/market-chat`, `/chat` |
| Portfolio | All signed-in users | `/portfolio`, `/journal` |
| Monitoring | All signed-in users | `/watchlist`, `/monitoring`, `/agenda` |
| Trader | `trader` and `admin` roles | `/trader`, `/trader/approvals`, `/trader/strategies`, `/trader/parameters`, `/trader/paper`, `/trader/credentials`, `/trader/signals`, `/trader/limits` |
| System | All signed-in users (`admin` adds Admin tabs) | `/profile`, `/shared`; for `admin`: `/admin`, `/admin/users`, `/admin/news`, `/admin/issuers`, `/admin/queue`, `/admin/providers`, `/admin/settings`, `/admin/budget`, `/admin/audit` |

---

## 3. Global Ticker Search

`frontend/src/components/TickerSearch.tsx`, mounted in `Layout.tsx` when signed in:

- Calls `GET /assets/search` with a `180 ms` debounce and `limit=15`.
- Renders inline from `sm` upward, and as a `44 px` trigger button opening a dialog below `sm` so the header fits at `390 px` without overflow.
- Global shortcuts: `/` (when focus is not inside an editable field) and `Ctrl`/`Cmd`+`K`.
- Keyboard listbox navigation: `ArrowDown`, `ArrowUp`, `Home`, `End`, `Enter` to open `/assets/:ticker`, and `Escape` to close (restoring focus on mobile).
- Shows idle, loading, error (with retry), and empty states; marks issuers where `registered` is `false`.

---

## 4. Portfolio Risk and What-If Simulation

`frontend/src/pages/Portfolio.tsx` split into `frontend/src/components/portfolio/` (`PortfolioAnalysis.tsx`, `CorrelationMatrix.tsx`, `Simulation.tsx`, `figures.ts`):

- **Historical risk (`HistoricalRisk`):** displays `annualised_volatility`, `max_drawdown`, `current_drawdown`, `var_95`, and `expected_shortfall_95` with observation count, backend `basis` text, and the backend's `unavailable` reason whenever a metric is `null` (reusing `var_95`'s reason for missing `expected_shortfall_95` when histories are short).
- **Concentration:** translated labels (no raw metric keys), `concentration_reading`, and an explicit warning when holdings are valued at cost because prices are missing.
- **Correlation matrix (`CorrelationMatrix`):** numeric coefficients formatted with 3 to 6 fractional digits in a keyboard-focusable horizontal scroll region, readable without colour. Shows the backend reason when unavailable.
- **What-if simulation (`Simulation`):** submits target quantities to `POST /portfolio/simulate`, displays before, after, and delta values labelled as a simulation, validates non-empty input, at most `50` changes, and non-zero remaining portfolio, and clears or flags stale simulation results when inputs edit or holdings refresh.
- **Freshness:** holdings display input metadata (`manual` / `import` and `updated_at`), and valuations show price provenance (or unknown when valued at cost).

---

## 5. Asset Research Workspace (`/assets/:ticker`)

`frontend/src/pages/AssetDetail.tsx` split into `frontend/src/components/asset/`:

- Seven URL-addressable tabs stored in `?tab=`: `overview`, `technical`, `fundamental`, `analysis`, `forecast`, `news`, `decisions` (unknown or omitted defaults to `overview`).
- `AssetTabs.tsx`: ARIA `tablist` with `ArrowRight`, `ArrowLeft`, `Home`, `End` keyboard navigation and internal horizontal scroll so narrow screens do not overflow.
- **`AssetOverviewTab`:** price chart (`PriceChart` with `Freshness`) plus `Strategy` and `EvidenceChart`.
- **`AssetIndicatorsTab`:** `IndicatorSnapshotView` with provenance metadata.
- **`AssetFundamentalsTab`:** stored fundamental metrics table.
- **`AssetAnalysisTab`:** background multi-agent run, analysis-level `Freshness`, `Recommendation`, agent roster/reports, and `TradingAgentsPanel`. Verifies `strategyData.analysis_result_id === result.analysis_result_id` alongside stance and confidence before pairing invalidation conditions.
- **`AssetForecastTab`:** disclaimer caveat plus `KronosForecastPanel`.
- **`AssetNewsTab`:** ticker news list with match reason and cross-links.
- **`AssetDecisionsTab`:** summary counts (total, settled, pending, aligned, diverged, neutral), status filter (`all`, `settled`, `pending`), `POST /assets/{ticker}/decisions/settle` button when pending rows exist, and missing-value handling via `isMarketValue`.

---

## 6. Evidence View, Agent Disagreement, and Labelled Forecast

- **`Recommendation.tsx`:** fixed reading order:
  1. Stance (six discrete labels: `strong_buy`, `buy`, `watchlist`, `hold`, `reduce`, `sell`) and confidence components (coverage, agreement, balance).
  2. Supporting factors beside conflicting factors; conflicting factors are never collapsed.
  3. Missing evidence (skipped, failed, and insufficient-data signals).
  4. Price levels (support, resistance, target, stop) and their method.
  5. Invalidation conditions (from the matching strategy response, or explicit unavailable/mismatch state).
  6. Provenance (`Freshness` plus timeframe, mode, analysis id, and timestamp when supplied).
- **`EvidenceChart.tsx` and `Strategy.tsx`:** filter non-finite bars, surface chart-gap notices, keep chart bar provenance distinct from `recommendation_provenance`, handle missing levels without zero substitution, and show explicit invalidation-unavailable text.
- **`TradingAgentsPanel.tsx`:** highlights researcher disagreement before the final assessment (speaker stances, bull and bear summaries, rounds with key arguments and counter-points), then research manager, trader proposal, risk debate, final rating, and past lessons, with a link to `?tab=decisions` and provenance metadata.
- **`KronosForecastPanel.tsx`:** explicitly labelled as a model forecast with inputs (model, tokenizer, provider, issuer, timeframe, lookback bars, horizon `5` / `10` / `20` bars), fixture-mode warning, timeframe-mismatch notice, and provenance metadata.

---

## 7. Market Overview Page (`/market-overview`)

`frontend/src/pages/MarketOverview.tsx` and `frontend/src/components/market/` (`BreadthCard`, `TotalsCard`, `TopMoversCard`, `SectorPerformanceCard`, `ViewMeta`, `DirectionValue`, `format`, `values`):

- URL parameters: `session_date` (`YYYY-MM-DD`) and `limit` (`5`, `10`, `20`, `50`; default `10`).
- Calls `GET /market-overview` (`staleTime: 60_000`) with loading, empty (no data or empty chosen date), error (with retry and jump to latest session), and refreshing states.
- Shows completeness banner (`role="alert"` for `incomplete_session`, `role="status"` for `insufficient_prior_sessions`), backend `caveat`, breadth, totals, movers, sector performance, and provenance footer (`daily_trading_summaries`, `assets` with `issuers` fallback, unadjusted prices).
- Shows no IHSG index, no "live" label, and no market-regime label.

---

## 8. Shared Freshness Strip (`Freshness.tsx`)

`frontend/src/components/Freshness.tsx` renders source, timestamp or session date, and delay state across `AssetDetail`, `AssetAnalysisTab`, `AssetIndicatorsTab`, `AssetDecisionsTab`, `Recommendation`, `EvidenceChart`, `PriceChart`, `TradingAgentsPanel`, `KronosForecastPanel`, `StockPicks`, `MarketScan`, `ScreenBuilder`, `Portfolio`, and `Monitoring`.

- `idx_trading_summary` displays as a session date (`YYYY-MM-DD` kept timezone-safe), not a wall-clock time.
- Invalid calendar dates (for example February 30) and missing fields display as unknown.
- `is_delayed === true` highlights as delayed; `false` reads no delay reported; `null`/`undefined` reads delay unknown.
- Holdings show input method (`manual` / `import`) and `updated_at`.
- `AssetDecisionsTab` labels the entry price's source, time and delay separately from the decision and settlement dates. The entry data stays the same after settlement.
- `Monitoring` labels the observed price on each price or stance alert. The alert trigger time, latest poll and reference level are separate. A day-only quote shows the session date. Older rows show unknown for each missing field.
- `frontend/src/components/market/values.ts` provides `isMarketValue` so `null`, `undefined`, and `""` are never coerced to `0` while real zero volumes stay valid.

---

## 9. Public Landing Page (`/`) and Registration Behaviour

The implementation is in `frontend/src/pages/Landing.tsx` and `frontend/src/landing/` (maintenance notes in `frontend/src/landing/README.md`). This section records the behaviour required by `docs/superpowers/plans/2026-12-30-landing-revamp.md`:

- Keeps the existing palette tokens and Newsreader/Inter self-hosted fonts; states no fabricated prices, percentages, performance claims, testimonials, or real stock codes with sample figures.
- Accurately reflects the analysis pipeline (prices, fundamentals, news; Kronos forecast and agent debate marked as optional; counter-evidence rejection rule; confidence explained as evidence strength, not probability of price rise) and a dated Trader disclosure without publishing order or infrastructure details.
- Shows a qualitative sample card clearly marked as a sample, not a recommendation, with no numeric figures.
- Registration-aware CTAs driven by `GET /auth/registration-status`, defaulting to closed when loading or on request failure; `frontend/src/pages/Login.tsx` supports `?mode=signup` only when registration is open and fails closed so "Sign up" never flashes.
- Initial HTML uses `lang="id"`, carries title, description, Open Graph and Twitter tags pointing at `/landing-preview.png`, a canonical link, and `<meta name="robots" content="noindex" />`.
- The build (`frontend/vite.config.ts`, `frontend/src/landing/prerender.tsx`) renders the Indonesian landing page into `dist/index.html`. React hydrates it at `/`; other routes and English readers render on the client.
- `node src/landing/check-build.mjs`, run after `npm run build`, checks the built page in a local Chrome.
- Edge delivery (`frontend/nginx.conf`, `frontend/public/robots.txt`): documented in `docs/10-OPERATIONS/02-DEPLOYMENT-ARCHITECTURE.md`.

---

## 10. Not Verified

- **Browser QA used a mock API.** Screens were checked in headless Chrome at 390 and 1440 px, in both languages and by keyboard. Real backend data, physical phones and screen readers were not checked (see `MEMORY/records/2026-12-31-aidss-browser-qa.md`).
- **`frontend/nginx.conf` was never executed** against an nginx binary or container in this worktree.
- **Not deployed:** none of the revamp commits are deployed to production.
- **Landing page:** checked by `check-build.mjs` in headless Chrome and by unit tests; not on a physical phone, with a screen reader, or behind the real nginx.
