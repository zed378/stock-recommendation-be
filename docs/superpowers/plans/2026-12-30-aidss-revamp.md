# AIDSS Revamp Plan

**Status:** draft for owner review. Four design decisions taken on 2026-12-30 (section 8). No code has been changed.
**Source:** "Rencana Revamp AIDSS" (PDF, 11 pages), checked against this repository on 2026-12-30.
**Scope of the check:** static reading of the code. The running application was not opened, so nothing here is a runtime or visual audit.

## 1. Goal

Turn the AIDSS web app into a research workspace where a reader can see what the platform concluded, what that rests on, how old the data is, and what it could not determine.

The PDF's direction is kept: institutional research rather than retail trading, explainability first, no generic SaaS look.

## 2. Where the PDF differs from the repository

The PDF audited the backend README and could not read the live site. The frontend is in this repository (`frontend/`).

| PDF says or assumes | Repository today | Effect on the plan |
|---|---|---|
| Recommendation view must show supporting and conflicting factors with equal weight | Done in `components/Recommendation.tsx` | Keep; do not rebuild |
| Show coverage, agreement, balance | Done, same component | Keep |
| Show target and stop with their basis, support, resistance | Done | Keep |
| Stance is Buy / Hold / Watchlist / Sell | Six labels: `strong_buy`, `buy`, `watchlist`, `hold`, `reduce`, `sell` | Design for six |
| Show data source and timestamp on recommendations | `RecommendationResponse` and `AnalysisResponse` carry neither | Needs a backend change (Phase 3) |
| Show delayed status | Quotes carry `is_delayed`, shown on Monitoring. Candles carry no source; the asset page shows no price freshness | Extend (Phase 3) |
| Portfolio: VaR, Expected Shortfall, drawdown, volatility, correlation, what-if | All computed by the backend (`portfolio/risk.py`, `metrics.py`, `simulation.py`). The Portfolio page renders only concentration | Largest gap with the least work (Phase 2) |
| TradingAgents and Kronos visualisation | `TradingAgentsPanel` and `KronosForecastPanel` exist | Refine, not build |
| Charts: TradingView Lightweight Charts | Already a dependency | No change |
| Typography Geist / Inter and IBM Plex Mono | CSS names Inter and JetBrains Mono; no font loading was found, so most readers likely see the system font | Decide and load fonts (Phase 1) |
| Market dashboard with IHSG | No index data is collected. The stock-pick work explicitly forbids labelling its proxy "IHSG" | No IHSG unless a licensed source is added |
| Market breadth, gainers, losers, volume, sector | No endpoint. `daily_trading_summaries` holds per-issuer session data and assets carry `sector` | Feasible as new read-only endpoints (Phase 7) |
| Market regime | Nothing in the analysis platform computes it | Out of scope until it has a definition |
| Navigation in five groups | Six groups today, including Journal, Agenda, Screens, Market chat, Shared, Profile and the Trader pages, none of which the PDF places | Regroup without dropping pages |
| AIDSS is not a trading bot | True for `src/aidss`. The repository also ships the AIDSS Trader, with its own pages and a HALT control in the header | The revamp covers both surfaces; Trader behaviour is unchanged |

One further finding, computed from the colour tokens: `--color-faint` (`#5c6b7d`) on `--color-surface` (`#0b0f14`) is about 3.5:1. It is used for small text, which needs 4.5:1.

## 3. Constraints

- No order, broker or execution code in `src/aidss`; `tests/test_architecture_constraints.py` is not edited.
- Engines compute financial figures. Model text never supplies a number.
- A missing figure is shown as missing, with the reason the backend gives. Never as zero.
- Confidence is not a probability of a price rise, and no screen may read as if it were.
- Delayed data is never presented as live.
- Money stays `Decimal` on the server and a string in JSON.
- Database changes are additive migrations only.
- The HALT control and Trader state stay visible on every page.
- All UI text goes through `i18n/messages.ts` in Indonesian and English.
- The footer disclaimer stays on every page.
- Every screen ships loading, empty, error and stale states.
- UI and copy work follows the project's antislop skills.

## 4. Approaches

| Approach | Trade-off |
|---|---|
| A. Visual redesign first, then features | Visible quickly, but restyles screens that will be restructured afterwards |
| **B. Data-gap slices first, tokens alongside (recommended)** | Each phase ships something a reader can use; the new look arrives gradually |
| C. Rebuild the frontend | Clean result, but discards working pages and their tests |

The phases below assume B.

## 5. Phases

Each phase can be merged and deployed on its own. "Done" includes `npm run typecheck`, `npm run lint`, `npm run test -- --pool=vmThreads`, `npm run build`, and for backend changes `python -m pytest` and `ruff check src tests`.

### Phase 0: Baseline

- Record current test results and bundle size.
- Screenshot every route at 390 px and 1440 px with a test account.
- **Done when:** a record in `MEMORY/records/` lists the screenshots, counts and the problems seen.

### Phase 1: Design tokens and type

- Files: `frontend/src/index.css`, `components/primitives.tsx`.
- Keep the current palette (D1). The PDF's gold-on-green-black values are not applied.
- Self-host Inter and IBM Plex Mono (D2), replacing the unloaded JetBrains Mono name, so no third-party request is made.
- Raise `--color-faint` to at least 4.5:1 on `surface`, `raised` and `hover`.
- Stance colours stay distinct and are always paired with a text label.
- **Done when:** every text token pair measures at least 4.5:1 and no page hardcodes a colour outside the tokens.

### Phase 2: Portfolio risk

- Files: `pages/Portfolio.tsx`, split into new `components/portfolio/` files. No backend change expected.
- Show historical volatility, maximum and current drawdown, VaR 95%, Expected Shortfall 95%, each with its observation count and the backend's `basis` sentence.
- Show the `unavailable` reason where a metric is null (VaR needs 120 observations).
- Correlation matrix, readable without colour.
- What-if form on `POST /portfolio/simulate`, showing before, after and deltas, labelled as a simulation.
- Replace raw metric keys used as labels with translated names.
- **Done when:** tests cover a full result, a short-history result and an unpriced holding.

### Phase 3: Data provenance and freshness

- Backend: add additive fields to analysis, recommendation and candle responses: data source, latest data time, delayed flag. Older stored results may not have them and must read "unknown".
- Frontend: one shared freshness component used by the asset page, recommendation, picks, portfolio and monitoring.
- Regenerate API types (`npm run api:types`).
- **Done when:** no price or recommendation appears without a source and time, or an explicit "unknown".

### Phase 4: Recommendation evidence view

- Files: `components/Recommendation.tsx`, `EvidenceChart.tsx`, `Strategy.tsx`.
- One reading order: stance and confidence components; supporting beside conflicting; missing evidence (skipped and failed agents); levels and their method; invalidation conditions; provenance.
- Conflicting factors are never collapsed while supporting factors are open.
- **Done when:** a reader can answer "why, what argues against it, what is missing, how old" without opening a second tab.

### Phase 5: Stock research workspace

- Files: `pages/AssetDetail.tsx` (about 40 KB). Split by tab first, with no behaviour change, in its own commit.
- Tabs: Overview, Technical, Fundamental, AI analysis, Forecast, News, Decisions. Tabs live in the URL so they can be linked.
- **Done when:** existing tests pass after the split and every tab is reachable by URL and keyboard.

### Phase 6: Search and navigation

- Global ticker search, keyboard operable. Check first whether an existing endpoint serves it for non-admin users; the issuer list is under admin routes.
- Regroup `components/navigation.ts` as below (D3). URLs do not change.

| Group | Pages |
|---|---|
| Intelligence | Picks; Market overview once Phase 7 ships |
| Research | Screens, Market chat, Ask AI |
| Portfolio | Portfolio, Journal |
| Monitoring | Watchlist, Monitoring, Agenda |
| Trader (trader and admin roles) | The eight existing Trader pages |
| System | Profile, Shared; admin sections for the admin role |

The assignment of pages the PDF does not place is a proposal; correct it at review.
- **Done when:** every current route is still reachable for each role and the role tests pass.

### Phase 7: Market overview

- New read-only endpoints over `daily_trading_summaries`: advancers and decliners, top movers, value and volume, sector performance.
- Each figure states the session date and how many issuers it covers. An incomplete session is labelled as such.
- No IHSG, no "live", no regime label.
- **Done when:** aggregates are tested against fixtures, including zero-volume issuers and a partial session.

### Phase 8: Agents, forecast and decision history

- TradingAgents panel: show where the researchers disagree before the final assessment. No avatars.
- Kronos panel: labelled as a model forecast, with its inputs and horizon.
- Decision history with settled outcomes; check what the UI already shows before adding.

### Phase 9: Responsive, accessibility, performance

Checked inside every phase, then once across the whole app: keyboard paths, focus, 390 px overflow, reduced motion, bundle size against the Phase 0 baseline.

## 6. Not in this plan

- Custom dashboards and issuer comparison (the PDF's P2 items).
- New UI libraries (ECharts, TanStack Table, Motion, Radix, Lucide). Add one only when a phase cannot be done reasonably without it, and check its licence then.
- Any change to scoring, confidence calibration, risk limits or Trader behaviour.
- The stock-pick shadow tracking screen, which has its own spec.

## 7. Risks

- **Data rights.** The PDF reports that Yahoo restricts automated commercial use and IDX restricts commercial redistribution. This is not verified here. It blocks offering the product commercially, whatever the UI shows.
- **Thin history.** Some risk metrics will show as unavailable until enough candles exist; the candle backfill has not been run.
- **Stale design claims.** Without Phase 0 screenshots, layout problems are guesses.

## 8. Decisions (owner, 2026-12-30)

| # | Decision |
|---|---|
| D1 | Keep the current palette; fix faint-text contrast only |
| D2 | Inter and IBM Plex Mono, self-hosted |
| D3 | The PDF's five groups, with the other pages assigned and Trader as its own group |
| D4 | Portfolio risk is the first feature phase |

## 9. Order and next step

Order: Phase 0, Phase 2 (first feature, D4), then 1, 3 to 8. Phase 9 checks apply throughout. Phase 2 does not depend on Phase 1.

Next: a task-level plan (files, interfaces, tests) for Phase 0 and Phase 2, reviewed before any code is written.
