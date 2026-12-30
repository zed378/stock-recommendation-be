# Analysis Platform Revamp Documentation (`8bfc916..f1736f2`)

**Date:** 2026-12-31
**Task:** Documentation sync for `docs/superpowers/plans/2026-12-30-aidss-revamp.md` and `docs/superpowers/plans/2026-12-30-landing-revamp.md`
**Author:** Agent (documentation-only pass)
**Spec refs:** `docs/superpowers/plans/2026-12-30-aidss-revamp.md`, `docs/superpowers/plans/2026-12-30-landing-revamp.md`

---

## Hook

Documented the 13 revamp commits from `8bfc916` to `f1736f2` (market overview API and page, ticker search, five-group navigation, portfolio risk/correlation/simulation, 7-tab asset workspace, recommendation evidence order, agent disagreement and labelled forecast, data provenance/freshness fields, tokens and self-hosted fonts, landing pre-render, `nginx.conf` changes, and `noindex`). None of these changes are deployed, `nginx.conf` has not been run, and no live browser QA was performed across the app.

---

## What Changed

New documents (no existing `docs/` file covers the analysis platform's HTTP contract or web UX):
- `docs/07-API-CONTRACTS/03-ANALYSIS-PLATFORM-API.md`: `GET /market-overview`, `GET /assets/search`, additive `PriceProvenanceResponse` / `data_source`, `latest_data_at`, and `is_delayed` across candles, indicators, analysis, recommendation, forecast, strategy, market scan, stock picks, chart evidence, and portfolio holdings, plus newly consumed existing endpoints.
- `docs/04-UX-UI/04-ANALYSIS-PLATFORM-REVAMP.md`: design tokens and self-hosted `Inter` + `IBM Plex Mono` (with computed WCAG AA contrast ratios), five-group navigation plus Trader and System, global ticker search, portfolio risk/correlation/simulation, 7 URL-addressable asset tabs including decisions, recommendation evidence reading order, TradingAgents disagreement and Kronos labelled forecast, market overview page, shared `Freshness` strip, and spec-level landing page requirements (noting the landing page implementation may still be replaced).

Updated existing documents:
- `docs/00-PROJECT-CONTEXT/00-README.md`: replaced the statement that the analysis platform is not changing with a pointer to the two new docs while keeping the ADR-001 guarantee.
- `docs/07-API-CONTRACTS/00-API-STANDARDS.md`: replaced "The analysis platform's API is unchanged." with a pointer to `03-ANALYSIS-PLATFORM-API.md`.
- `docs/06-INTEGRATIONS/13-AIDSS-ANALYSIS-PLATFORM.md`: added `GET /market-overview`, `GET /assets/search`, and provenance notes to the capabilities table.
- `docs/04-UX-UI/00-UX-PRINCIPLES.md`: added a short reference to the analysis-platform UI revamp.
- `docs/04-UX-UI/03-LOADING-EMPTY-ERROR-STALE-STATES.md`: cross-referenced `Freshness.tsx` and `isMarketValue`.
- `docs/03-DATA-MODEL/06-DATA-RETENTION-AND-PROVENANCE.md`: added `PriceProvenance` semantics (`is_delayed = null` on historical rows, `idx_trading_summary` session-date display).
- `docs/10-OPERATIONS/02-DEPLOYMENT-ARCHITECTURE.md`: documented `prerenderLandingPlugin` (`dist/landing.html`, canonical link), `index.html` metadata and `noindex`, `robots.txt`, `/sitemap.xml` 404, `/fonts/` 30-day cache, `/` serving `/landing.html` with fallback, `internal;` on `/landing.html`, and repeated security headers (noting `/api/docs|redoc|openapi.json` predates `8bfc916`).
- `docs/09-SECURITY-PRIVACY/06-INBOUND-SECURITY.md`: noted repeated security headers in `frontend/nginx.conf`, `internal;` on `/landing.html`, and `/sitemap.xml` 404.
- `trader-document-catalog.md`: indexed the two new documents under `04-UX-UI/` (5) and `07-API-CONTRACTS/` (4).
- `MEMORY/MEMORY-INDEX.md` and `TASKS/PROGRESS.md`: indexed this record and added a brief status note.

Root `README.md`, source code, `tests/test_architecture_constraints.py`, and `src/aidss_trader/` were not edited.

---

## Why

Existing `docs/` files were written primarily for the AIDSS Trader (`trader-document-catalog.md`). Without updating them and adding the two analysis-platform reference files, `docs/` contradicted the repository by claiming the analysis platform API was unchanged and by omitting the new endpoints, UX structure, provenance semantics, pre-rendering, and `nginx.conf` rules.

---

## Alternatives Considered

- Cramming all analysis-platform API schemas and web UX specs into Trader-specific files (`01-TRADER-API.md`, `01-TRADING-DASHBOARD-SPEC.md`): rejected because it blurs the separation between the Trader and the analysis platform.
- Documenting internal landing section components in detail: rejected because the landing page may still be replaced by another implementation; only spec-required behaviour and delivery/metadata rules were recorded.

---

## What Surprised Me

- `/api/docs`, `/api/redoc`, and `/api/openapi.json` blocking in `frontend/nginx.conf` predates `8bfc916` (checked via `git show 8bfc916:frontend/nginx.conf`), so it is noted as pre-existing rather than attributed to the revamp.
- `frontend/src/api/schema.d.ts` already contains `/assets/search` (line 204), `/market-overview` (line 1621), and `data_source` fields, even though `TickerSearch.tsx` still retains a local `SearchClient` type cast from the earlier commit `fccf0af`.
- `AssetDecisionsTab` and `Monitoring` alerts currently render `<Freshness label="freshness.priceData" />` with no metadata because `TradingDecisionResponse` and `AlertResponse` do not yet carry provenance fields; those rows explicitly show unknown metadata.

---

## Tests

Documentation-only pass; no code changes and no frontend/backend test suites were executed.

Checks run for factual accuracy:
- `git log --oneline 8bfc916..HEAD` and `git diff --stat 8bfc916..HEAD` (13 commits plus merges up to `f1736f2`, 104 files changed).
- `git show 8bfc916:frontend/nginx.conf` to separate pre-existing rules from revamp additions.
- Python calculation of WCAG 2.x contrast ratios for `index.css` tokens (`ink`, `muted`, `faint`, `hold`, `buy`, `watch`, `sell` on `surface`, `raised`, `hover`).
- Route/schema inspection of `src/aidss/api/routes/market.py`, `assets.py`, `analysis.py`, `portfolio.py`, `auth.py`, `src/aidss/market/overview.py`, `frontend/src/api/schema.d.ts`, `frontend/nginx.conf`, `frontend/vite.config.ts`, `frontend/index.html`, and `frontend/public/robots.txt`.

---

## Definition of Done

- [x] Docs match the repository code and git diff (`8bfc916..f1736f2`)
- [x] No code changes; `src/aidss_trader`, `tests/test_architecture_constraints.py`, and root `README.md` untouched
- [x] No fabricated figures, unverified claims, or secrets
- [x] Landing statements limited to spec-required behaviour
- [x] Documentation updated and catalog indexed
- [x] This record written and indexed in `MEMORY/MEMORY-INDEX.md` and `TASKS/PROGRESS.md`
- [ ] Lint / typecheck / tests run (waived: documentation-only task)

**Waived:** code checks and tests (documentation-only pass explicitly requested).

---

## Security and Compliance

No security-relevant code change. Documented `frontend/nginx.conf` header repetition (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`), `internal;` on `/landing.html`, `/sitemap.xml` 404, and `noindex` in `frontend/index.html`. No secrets committed.

---

## What to Watch

- Nginx drops server-level `add_header` inside any location that defines its own `add_header`; verify actual HTTP response headers once `frontend/nginx.conf` is run in a container.
- Font files in `frontend/public/fonts/` are cached for 30 days without hashed filenames; changing a font file in place will serve stale bytes to returning browsers until cached copies expire or filenames are versioned.
- `AssetDecisionsTab` and `Monitoring` alerts will display unknown provenance until backend responses include those fields.
- Remove the `SearchClient` cast in `TickerSearch.tsx` if desired during future cleanup since `/assets/search` is now in `schema.d.ts`.

---

## What Was Not Determined

- **No live browser QA** was run across the revamped application (390 px layout, keyboard paths, screen readers, or visual check).
- **`frontend/nginx.conf` was never executed** against an nginx binary or container in this worktree.
- **Not deployed:** commits `8bfc916..f1736f2` are in git only; production status was not checked.
- **Landing page finality:** `frontend/src/pages/Landing.tsx` and `frontend/src/landing/` may still be replaced by another implementation.
- **Test suites not rerun** in this doc-only pass (`pytest`, `ruff`, `tsc`, `oxlint`, `vitest`, `vite build`).
- **Performance metrics:** no new Lighthouse or Core Web Vitals measurement exists for the revamp build.

---

## Follow-Ups

- Run `nginx -t` and verify live response headers on `/`, `/index.html`, `/landing.html`, `/fonts/*`, `/static/*`, `/robots.txt`, and `/sitemap.xml` before deploying.
- Perform live browser QA across the revamped routes at 390 px and desktop widths (Phase 9 of `2026-12-30-aidss-revamp.md`).
- Confirm final landing page implementation before public promotion or removing `noindex`.
- Add provenance fields to `TradingDecisionResponse` and `AlertResponse` if those rows should display stored source/time/delay metadata instead of unknown.

---

## Links

- Plans: `docs/superpowers/plans/2026-12-30-aidss-revamp.md`, `docs/superpowers/plans/2026-12-30-landing-revamp.md`
- New docs: `docs/07-API-CONTRACTS/03-ANALYSIS-PLATFORM-API.md`, `docs/04-UX-UI/04-ANALYSIS-PLATFORM-REVAMP.md`
- Related records: `MEMORY/records/2026-11-16-landing-redesign.md`, `MEMORY/records/2026-11-16-u-production-landing-measure.md`

---

## Update 2026-12-31: landing page replaced

The landing page described above was replaced by a second, independent implementation (merge of
`feat/rv-landing-oc`). Statements above about `dist/landing.html`, `/og-image.png`, the `/` and
`/landing.html` nginx locations and the 30-day font cache no longer apply; the current behaviour is in
`docs/10-OPERATIONS/02-DEPLOYMENT-ARCHITECTURE.md` and `frontend/src/landing/README.md`.

Checked on the merge: typecheck, 320 frontend tests, build, `check-build.mjs` (both languages), lint with
two existing warnings, and 61 Python frontend-source and architecture tests. The tab-title tests were
rewritten because the bell now takes its base title from the translated app name.

