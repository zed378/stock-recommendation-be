# Progress — Single Status Board

What is shipped, what is not. Updated in the same commit as the work it reflects.

---

## Phase Status

| Phase | Name | Status | Notes |
|---|---|---|---|
| T0 | Specification | 🔎 in review (2026-11-14) | Documents written; **awaiting the owner's review**. See `MEMORY/records/2026-11-14-trader-docs-scaffolding.md`. 108 files in `docs/`, 45 ADRs, 8 open questions |
| T1 | Foundation | 🚧 built, deployed HALTED on VM, in review (2026-11-15) | Code and tests exist (`515` Trader+arch+routing tests pass, no xfail; S13 is closed by a 28-package hash lock of the Trader's own dependencies, ADR-050 and ADR-053; the lock is in the deployed image `7d03693`, 2026-11-16). Trader image built and deployed on VM (`zed378/aidss-trader:7d03693`, `zed378/aidss-frontend:latest` (= `603e606`), `zed378/aidss-api:latest` (= `603e606`)), migrations `0001..0008` applied (`30` tables), lease held, authenticated `GET /auth/me` verified on VM (`MEMORY/records/2026-11-15-first-deploy.md`). `7/7` `-m postgres` privilege & index tests pass on local PostgreSQL 18; PG 16 VM clone rehearsal passed (`6/6` privilege tests, isolate `1.1s`, rollback `1.2s`, `MEMORY/records/2026-11-15-pg16-host-hardening-rehearsal.md`); VM production hardening (`aidss_app` role, port 5432 closure) was applied on 2026-11-16 (host-backup record) |
| T2 | Exchange connector | 🚧 built, in review (2026-11-14) | T2-07 phases A (public) and B (signed read-only) were run on 2026-11-18 and resolved part of `06/11` (hosts, units, candle boundary, error codes, signed GET); phase C (orders, needs a Trade key, T5-06) is not done, so order creation and cancel are still mock-verified only |
| T3 | Strategy, backtest, paper | 🚧 built, in review (2026-11-15) | Mechanism only; OQ-5 and OQ-11 values unset, tests use their own numbers. Backtest runs persist to `trading.backtest_run` (`0007_backtest_runs`) and feed the promotion `backtest` gate (`MEMORY/records/2026-11-15-j4-missing-features.md`). ADR-049 accepted (owner, 2026-11-16): single parameter set for all pairs; per-pair override design not adopted. AI context deferred (ADR-032) |
| T4 | Execution core | 🚧 built, in review (2026-11-14) | Risk, order manager, exits, kill switch, reconciliation exist and are tested; now wired into the run loop (mock-tested only); a fresh install starts `HALTED`. OQ-9 values unset |
| T5 | Operator surface and `APPROVAL` | 🚧 built, component-tested, live browser verified (`2026-11-15`) | T5-01, 02, 03, 05, the T5-04 API and front end exist with Vitest + Testing Library tests (`85` passing with `--pool=vmThreads`; `tsc` + `oxlint` 0 warnings), WCAG AA contrast (`text-muted` ≥ 6.08:1 across all 7 screens), localized ID/EN ledger headers, OpenAPI response models (`trader-schema.d.ts`), OQ-12 promotion thresholds editor, origin-separated `LIVE`/`PAPER`/`BACKTEST` portfolio panels, and CSV exports. Frontend deployed as `zed378/aidss-frontend:latest` (= `603e606`) (`index-BR0mddld.js`, `primitives-DAGn815L.js`; 44px phone height on header controls, notification bell, `All controls`, and `tickerLinkHitArea`; brand text hidden under 368px). Live Playwright verification on `https://aidss.zedth.my.id` (`MEMORY/records/2026-11-15-q-production-layout-remeasure.md`, `MEMORY/records/2026-11-15-r-production-header-ticker-remeasure.md`) confirmed `0` overflow across all 8 routes and 6 `/assets/BBCA` tabs (`en`/`id`) at `375/320px`, `<header>` `under44Count: 0` at `375/360/320px` (`AIDSS` visible at `375px` & hidden at `360/320px`, `Sign out` 1 line), `55` `/picks` + `25` `/monitoring` ticker links at `47×44` (`under44Count: 0`, `gapPx: 110`, click `AREA` → `/assets/AREA`), `1280px` unchanged (`96px`, `31×20`), and `768px` compact (`30×30` menu); non-shared `<44px` controls in `Admin.tsx`, `Strategy.tsx`, `TranslateToggle.tsx`, `MultiSelect.tsx`, `Users.tsx`, and `13×13` checkboxes recorded as findings. T5-06 is owner-led and not started; needs OQ-12, OQ-16 |
| T6 | Hardening and release | 🚧 partial, mock-verified, owner-led steps pending (2026-11-15) | T6-01 tests + review packet, T6-02 resilience/soak tests, T6-03 restore rehearsal script (`deploy/trader/rehearse_restore.sh`), T6-04 host liveness monitor (`deploy/trader/check_liveness.py`, Acceptance A13), and T6-05 evidence-populated release checklist exist (`MEMORY/records/2026-11-15-t6-security-and-resilience-tests.md`, `MEMORY/records/2026-11-15-t6-03-04-05-liveness-and-release-prep.md`). **Owner-led:** independent review, VM restore & kill-switch drills, host cron installation, and `AUTO` readiness |

## What Exists Today

### Git workspace cleanup (2027-01-01)

The primary checkout is on main. Two retired linked worktrees and the temporary
review clone were removed after safety checks. Redundant feature history and final
BBCA reports were preserved; application source remains identical to reviewed
`bbe74b6`. A newly appearing `wt-release` worktree was retained as potentially
active. [Record](../MEMORY/records/2027-01-01-branch-worktree-cleanup.md).

### Cross-thread review and integration (2027-01-01, merged; not deployed)

Workspace integration `c623591` and visual PDF/default/cleanup work through
`93e7db9` were reviewed together. The combined checkout passed 506 frontend tests,
45 export/architecture tests, lint, build, 60 public browser cases, 390 workspace
layout cases plus 54 state/access cases, and 34 synthetic PDF pages. No blocking
review finding was identified. Workspace WS-06..11 and its visual checkpoint
remain open. [Record](../MEMORY/records/2027-01-01-thread-review-integration.md).

### Default visual analysis PDF (2027-01-01, merged; not deployed)

The standard analysis PDF export now uses the approved
`aidss-analysis-visual-synthetic*.pdf` layout. Its visual cards and charts accompany
the complete original report detail. No summarization or page cap is applied to
recommendation reasoning, price methods, factors, both position strategies or
the previously exported agent prose fields. English/Indonesian full-detail
regressions and pixel comparisons against all twelve reference pages pass.
An owner-authorized read-only BBCA snapshot also verified the real stored report:
21 Indonesian / 20 English pages, 231 prose fields/list items per language, no
missing source words or text-bound/overlap issues. Detailed agent arguments,
commentary and risk evaluations are included alongside the original summaries.
Superseded PDF QA artifacts were removed on the owner's follow-up cleanup request;
regenerable previews are ignored by Git. Final BBCA exports remain available.
[Record](../MEMORY/records/2027-01-01-analysis-pdf-default.md).

### Workspace consistency revamp (2027-01-01, initial integration; not deployed)

Scoped tokens and compatible primitives, workspace shell, table/chart/status frames,
dashboard/watchlist/profile pilots, asset research presentation and an offline
39-route browser harness are implemented. This is partial delivery of WS-00..05;
the representative visual checkpoint, remaining route families (WS-06..10) and
final acceptance (WS-11) remain open. The owner requested workspace-only merge,
commit and push on 2027-01-01; separate PDF work is excluded.
[Record](../MEMORY/records/2027-01-01-workspace-integration.md) ·
[Plan](../docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md).

### Landing illustrations and motion (2026-12-31, merged, not deployed)

All nine main landing sections have original SVG artwork. Hero evidence controls
update the research lens; viewport entrances run once and honour keyboard focus,
reduced motion and no-JavaScript rendering. Uses existing public design tokens,
with no animation dependency or market-data connection. Verified with 448 frontend
tests, 35 architecture guards, lint, production build and 60 offline browser layout
cases. [Record](../MEMORY/records/2026-12-31-landing-illustrations-motion.md).

### Visual AI Analysis PDF (2026-12-31 implementation; integrated locally 2027-01-01)

The approved visual report is implemented on feat/analysis-pdf-charts: summary
cards, native vector candlestick/volume and reference levels, recorded calibration
and agent-direction diagrams, and paginated opposing evidence/risk/scenario panels.
Charts use the saved analysis timeframe and its recorded price timestamp when
available. Missing data and mismatched strategies are explicit. Verified with 467
frontend tests, 45 export/architecture guards, lint, production build and 34 rendered
synthetic PDF pages. Integrated into the default export as recorded above; not
deployed. [Original record](../MEMORY/records/2026-12-31-analysis-pdf-charts.md).

### AI Analysis enterprise PDF and smooth scrolling (2026-12-31, merged, not deployed)

Analysis exports have repeated Decision Lens/AIDSS headers and footers, numbered
sections, corrected financial-symbol encoding, safer page breaks and a separate
disclaimer page. Global smooth scrolling retains the reduced-motion override.
Validated with 444 frontend tests, 45 export/architecture guards, lint, production
build and rendered synthetic PDFs. No deployment. [Record](../MEMORY/records/2026-12-31-analysis-pdf-enterprise.md).

### Public frontend and Decision Lens branding (2026-12-31, merged, not deployed)

The public-page brief is implemented and merged into `main` from `feat/public-revamp` (`1a41684`): shared auth components, dedicated `/register`, compatible legacy signup links, static labelled demos, bilingual copy and visible Back to home buttons. The selected `design/branding` identity is integrated into public/auth pages, workspace navigation, browser/app icons, the social cover, PDF reports and README. Verified with 444 frontend tests, 60 offline browser layout cases, a production build, lint and 45 frontend/export/architecture guards. Initial JavaScript is 174,547 gzip bytes against the 175,550-byte limit. Backend/auth contracts and trading controls are unchanged. Not deployed. [Record](../MEMORY/records/2026-12-31-public-revamp-and-branding.md).

### AIDSS brand icons (2026-12-31, local deliverables)

Three SVG identity recommendations and a local review gallery are prepared. The owner
selected direction 03, Decision Lens; its dedicated ZIP contains 16 SVG assets and a
usage guide. All 49 SVGs across the alternatives passed structural validation; the
comparison, selected brand board and cover applications were inspected in Figma.
The selected kit is now integrated locally as recorded above; it has not been deployed. [Record](../MEMORY/records/2026-12-31-aidss-brand-icons.md).

### T3-07 — Signal decision builder foundation (2026-11-20)

Target confirmed by the owner: **Indodax spot IDR**. Merged to main as `85f7f45`;
Trader/frontend deployed at that tag and healthy, migration 0013 applied (2026-11-20).
The Trader was HALTED then and was resumed to PAPER on 2026-11-23. The audit-chain break at
seq 1423 was traced to a concurrent-write race and fixed (see
`MEMORY/records/2026-11-23-audit-append-race.md`). Public URL checks returned 403;
internal route/health checks passed. See the deployment record
`MEMORY/records/2026-11-20-signal-builder-deploy.md`. Declarative entry/exit
rules are shared with a pure Trader `signal_builder` strategy; existing audited
strategy definitions persist it. Strategies has a visual rule editor and SHADOW
review history. A separate opt-in model worker consumes stored Indodax candle work
through the authenticated Trader API, then posts append-only, audited reviews
(migration 0013). PAPER entry requires exact version/candle/data and fresh passing
Kronos + AI evidence; exits do not wait for models. Existing risk, ownership and
promotion controls remain; non-reference strategies are PAPER-only. Backtests are
explicitly rule-only. This is not the deferred candle-in analysis API or a live
promotion. A CPU Kronos/AI worker with a scoped token was prepared (`533c782`), but as of
2026-12-15 no worker container, secrets or weight cache exist on the host, no
`signal_builder` strategy exists and no review has been stored. Browser visual QA was
unavailable; validation is recorded in
`MEMORY/records/2026-11-20-signal-builder.md` for verification and limitations.

### Analysis platform revamp (`8bfc916..f1736f2`, 2026-12-31)

Deployed 2026-12-31 (`b89b200`): `GET /market-overview` and page, `GET /assets/search` and global ticker search, five-group navigation (plus Trader and System), portfolio risk/correlation/what-if simulation, 7 URL-addressable asset tabs (including decisions), recommendation evidence reading order, agent disagreement and labelled Kronos forecast, additive price provenance fields with shared `Freshness` strip, self-hosted `Inter`/`IBM Plex Mono` with AA text tokens, landing page pre-rendered into `dist/index.html`, `frontend/nginx.conf` updates, and `noindex`. Not verified: browser QA done against a mock API only (`MEMORY/records/2026-12-31-aidss-browser-qa.md`), `nginx.conf` never run. See `docs/07-API-CONTRACTS/03-ANALYSIS-PLATFORM-API.md`, `docs/04-UX-UI/04-ANALYSIS-PLATFORM-REVAMP.md`, and `MEMORY/records/2026-12-31-aidss-revamp-docs.md`.

Built in git after that release, **not deployed**: custom dashboard (`/dashboard`, migration `d4f8a1c6e290`) and price provenance on alerts and trading decisions (`MEMORY/records/2026-12-31-aidss-custom-dashboard.md`, `...-price-provenance.md`).

Phase 3 follow-up (2026-12-31, local only): Decisions and Monitoring show recorded entry and observed price metadata. [Verification and limits](../MEMORY/records/2026-12-31-aidss-price-provenance.md).

Phases 0 and 9 (2026-12-31, local only): [Post-revamp browser baseline](../MEMORY/records/2026-12-31-aidss-baseline.md) covers the dashboard, all asset tabs, admin and Trader routes in both languages, with mock API checks, UI fixes and an inventory of the 86 screenshots.

### The analysis platform (built; not changed by this plan)

Python 3.11+, FastAPI, PostgreSQL 16 with pgvector, React and Vite. Market data, indicators, a multi-agent
analysis pipeline with a calibrated recommendation, TradingAgents-style debate, Kronos-base CPU forecasting,
portfolio analytics, news and RAG, reporting, and a dashboard. Decision support only: no order, broker, or
execution path, enforced by `tests/test_architecture_constraints.py`.

Last full test run (2026-11-14): **1,754 passed, 1 failed**
(`tests/test_output_language.py::test_translation_covers_every_prose_field`, pre-existing, unrelated).

Deployed on the project's host as images `zed378/aidss-api` and `zed378/aidss-frontend`, published to a
**public** Docker Hub repository at the owner's choice.

### The Trader

| Item | State |
|---|---|
| `aidss_trader` package | exists: T1 foundation plus connector, market data, strategy, intents, paper, backtest, risk, orders, exits, killswitch, reconcile |
| `trading` schema, roles, migrations | eight migrations (`0001..0008`, `30` tables) applied on VM PostgreSQL; `3` `trader_rw` privilege tests passed on VM scratch DB, `7/7` `-m postgres` tests passed on local PostgreSQL 18; `aidss_app` isolation was applied on VM on 2026-11-16 (host-backup record, steps 1/2) |
| Indodax connector, mock exchange | exist; mock is synthetic, the connector has never touched the real API |
| Order code | exists and is wired into the run loop (mock-tested only); starts `HALTED`, every owner number unset, no exchange URL configured, so it trades nothing |
| Strategy library and builder (2026-11-19, not deployed) | four extra rules, template builder, `/trader/v1/strategy-defs` and `/backtests`, tabs on the Strategies screen; **backtest only**, the paper loop still runs `ema_adx` alone (ADR-061) |
| Documentation | exists (T0) |
| Indodax API key | none; none has been seen |
| Live response from Indodax | none captured |

Every Indodax detail in `docs/06-INTEGRATIONS/` is **documented, not yet observed**.

## Task Board

### T0 — Specification

| Task | Status | Notes |
|---|---|---|
| T0-01 Design interview and ADRs | REVIEW | ADR-001 to ADR-027 |
| T0-02 `docs/` tree (13 categories) | REVIEW | 108 files (four added after the owner approved them) |
| T0-03 `MEMORY/` and `TASKS/` | REVIEW | |
| T0-04 `CLAUDE.md`, `AGENTS.md`, catalog | REVIEW | |
| T0-05 Archive the planning document; README note | REVIEW | `git mv`; one README line |
| T0-06 Owner fills the numbers worksheet | TODO | Owner-led; every value is the owner's |

### T1 — Foundation

| Task | Status | Notes |
|---|---|---|
| T1-01 Scaffold, `Dockerfile.trader`, Compose override | REVIEW | Image built from `git archive HEAD` and deployed on VM (`zed378/aidss-trader:813d9cd`, then `e410ab7`) with Compose stdin override; starts `HALTED` (`2026-11-15-first-deploy.md`) |
| T1-02 Guard tests | REVIEW | Import boundary, no-withdrawal, no-float, tree-not-empty. CI workflow added in `.github/workflows/ci.yml` (`architecture-guard` verifies `tests/test_architecture_constraints.py` is unmodified on PRs, plus `trader-backend` and `frontend` jobs; awaiting GitHub Actions run) |
| T1-03 Schema, roles, privileges, Alembic | REVIEW | Migrations `0001..0008` applied on VM PostgreSQL as `trader_owner` (`30` tables); `3/3` `trader_rw` privilege tests passed on VM scratch DB (`2026-11-15-first-deploy.md`) and `7/7` `-m postgres` tests passed on local PostgreSQL 18 (`2026-11-15-d2-d3-d4-postgres-rehearsal-and-checklist.md`). `aidss_app` isolation was applied on VM on 2026-11-16 (host-backup record, steps 1/2) |
| T1-04 Credential store | REVIEW | Fernet, key from a file (`~/.aidss-trader-master.key`, `0600`); not derived from the JWT secret (tested) |
| T1-05 Audit log | REVIEW | Hash chain detects an altered or removed row (tested). External head-hash anchoring (`record_head_anchor`, `verify_head_anchor`, `audit-anchor` CLI, ADR-054 accepted) built and hermetic-tested; **installed on the VM 2026-11-17** (hourly, `/var/lib/aidss-anchor/anchor.jsonl`, append-only; first anchor seq 1 written and verified; the first cron-triggered run is expected at 09:07 UTC and was not yet observed when this was written) |
| T1-06 Configuration, unset means disabled | REVIEW | Risk-limit mechanism and tests. Loading operational settings from the database is built (`runtime/settings_store.py`) and tested on SQLite |
| T1-07 Lease | REVIEW | Tested on SQLite and observed held in VM PostgreSQL (`trading.lease`, `healthcheck` exit 0 in `2026-11-15-first-deploy.md`) |
| T1-08 Token verification, `trader` role | REVIEW | `trader` role added (`viewer`-level platform rights) and `admin` holds all trader permissions (ADR-048); `TokenVerifier` (`GET /auth/me`) built and proved by one authenticated 200 call in VM Trader logs (`2026-11-15-first-deploy.md`) |

### T2 to T4

Built and in review; see `MEMORY/records/2026-11-14-t2-t4-connector-strategy-execution.md` for what is and is not verified.

### T5

API and front end built. The stage-11 handoff identifies frontend/API `latest` as `603e606`, with Trader pinned to `7d03693`, still `HALTED`. Historical browser verification is recorded in the K/Q/R handoffs; the earlier DevTools block was resolved. The prompt reports 100 frontend Vitest tests, not rerun during this operations-only change. T5-06 remains owner-led and untouched.

### T6

Partial: mock security/resilience tests, restore scripts, liveness mechanism, release checklist and historical PostgreSQL rehearsals exist. Host role isolation, password rotation, port hardening and image-only Compose were applied on 2026-11-16/17 (host-backup record, steps 1 to 6). Audit anchoring was installed separately (step 7); the liveness monitor is still pending. Stage-11 V supplies the local encrypted off-host backup tool; W supplies an unapplied firewall plan and disabled draft wrapper; X synchronizes operating instructions. Stage-12 A..D add explicit Git Bash selection in `test_aidss_anchor_script.py`, offline `nft -c` syntax validation (`validate-draft.sh`, passed against `nftables v1.1.3` on Stage-1 firewall draft `docker-user.nft`, unapplied), read-only `inventory-clients.sh` for Stage 2, and `aidss-anchor-watch.sh` / R16 (draft cron, not installed). Stage 2 firewall restrictions await host client inventory. No real off-host copy or firewall application is claimed. ADR-052 remains deferred; independent review, live gates and owner-led drills remain open.

## Open Risks (named, not fixed)

- Position has **no stop while the Trader is down** (ADR-007).
- The trade key **cannot be IP-restricted** (ADR-013).
- No exchange sandbox exists; mock-only verification until T2-07.
- The analysis platform cannot supply AI context for crypto pairs; deferred to post-MVP (ADR-032).
- The deployment host keeps database backups on the same machine (`~/aidss-pre-trader-*.sql.gz`); off-host copies are manual (ADR-040).
- Host PostgreSQL port 5432 exposure, superuser password rotation, and moving the analysis API to limited role `aidss_app` (ADR-021) were scripted in `deploy/trader/isolate_analysis_role.sql` + `rollback_analysis_role.sql` and **applied on `10.1.200.13` on 2026-11-16** (`MEMORY/records/2026-11-16-host-backup-pg-dumpall.md`); port 5432 and the api port 7153 are no longer published and port 5173 is bound to `127.0.0.1` (2026-11-17). The host `docker-compose.yml` was hardened (2026-11-17). Open: no host firewall, no off-host copy. The JWT secret lives in `~/stocks/.env` (now `infra:infra 600`), and the host compose file has no default for it.
- The host Compose file was changed to images on 2026-11-17 (hardening record, step 5); the repository's development Compose file still builds from source. The migration kit provides a separate production file.
- A production server password was shared in chat on 2026-11-14 and should be rotated.
