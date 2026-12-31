# AIDSS Workspace Consistency Revamp Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make all signed-in AIDSS pages and components consistent, readable and responsive without changing their domain behaviour.

**Architecture:** Evolve the existing workspace primitives and scoped design tokens,
then migrate the shell and complete route families. Preserve public/auth styles,
router paths, queries, financial semantics and Trader controls. Use representative
screens to establish the patterns before broad migration.

**Tech Stack:** Existing React 19, TypeScript, Vite, Tailwind CSS, React Router,
TanStack Query, lightweight-charts, Vitest/Testing Library and offline Chrome QA.
No new dependency is planned.

**Spec:** [Workspace consistency design proposal](../specs/2026-12-31-workspace-consistency-design.md).

**Status:** initial workspace implementation integrated on 2027-01-01 at the owner's request.
WS-00..05 are partially delivered; the visual checkpoint and WS-06..11 remain open.
The owner also requested multiple parallel implementation subagents. The initial
direction is accepted for implementation; the WS-05 visual checkpoint remains.
**Baseline:** `e96da30`. The last integration verification recorded 448 frontend
tests, 35 architecture tests and 60 public browser layout cases; these are existing
results, not a fresh test run for this documentation task.

## Global constraints

- Exclude `/`, `/login`, `/register` from the redesign; keep the legacy signup redirect.
- Preserve all 24 protected route patterns, query parameters and existing auth/role checks.
- Preserve `/watchlist` as the post-login destination.
- Use existing dark surface and semantic financial colours; no new theme switcher.
- Apply the unslop craft order from the design within each page migration; record
  findings in WS-00 and check their resolution in WS-11.
- Proposed UI tokens: spacing 4/8/12/16/24/32/48px; controls 40px or 32px compact
  desktop; interactive targets at least 44px below 640px; control/panel radii 8/12px.
- Inter UI, IBM Plex Mono figures; title 24px, section 18px, body 14px, dense data
  12–13px, helpers 12px. Keep tabular number formatting.
- Sidebar 240px at 1024px and above; main maximum 1440px, reading/form maximum
  880px; gutters 24px desktop and 16px narrow.
- Ordinary text contrast at least 4.5:1; meaningful boundaries/focus at least 3:1.
- Feedback/overlay/section motion 160/200/240ms; at most 8px entrance travel and
  120ms total stagger. No entrance delay for safety controls, errors or stale warnings.
- All new styles are workspace-scoped, including body portals; public styling must not leak.
- Keep existing API payloads, validation, cache behaviour and persistence.
- Missing does not mean zero; preserve provenance, timestamps, unavailable reasons,
  evidence/forecast labels and separate LIVE/PAPER/BACKTEST origin displays.
- Preserve visible counter-evidence, StateBar, HALT, confirmations, step-up and audit flows.
- Do not change backend, schemas, migrations, order flow, risk numbers or deployment.
- Tests and browser QA use fixtures and deny off-origin traffic; no real credentials or live actions.
- Keep the existing 175,550-byte initial public JavaScript ceiling. Workspace-only
  components remain lazy; charts use the existing engines and design token bridge.

## Review focus

1. A modal/toast portalled to `body` must retain workspace styles and restore focus
   without recolouring login/register; owned by WS-01/WS-03 and the public regression gate.
2. A hidden/reordered dashboard widget must neither request data nor change the
   account's saved order; failed saves preserve the draft; owned by WS-04.
3. Partial or stale financial responses must retain valid zero, unknown values and
   recorded source/time without dimming warnings; owned by WS-05/07/08/10.
4. Long Indonesian labels, wide tables, 200% zoom and a sticky StateBar must not
   conceal actions or keyboard focus; owned by WS-02/03 and every family browser check.
5. Permission changes, a failed lazy chunk or a lost event connection must preserve
   the existing restriction/error/recovery behaviour; owned by WS-02/09/10/11.

## File responsibilities and compatibility contracts

| File / area | Responsibility |
|---|---|
| `frontend/src/design-system/workspace/tokens.css` — new | Workspace dimensions/type/motion aliases; reuse current semantic colours |
| `frontend/src/design-system/workspace/layout.css` — new | Scoped page, panel, form, table, overlay and responsive rules |
| `frontend/src/design-system/workspace/motion.css` — new | Scoped feedback/entrance/reduced-motion rules |
| `frontend/src/index.css` | Import workspace styles; retain public imports and existing token values |
| `frontend/src/components/primitives.tsx` | Existing compatibility exports, Button/Card/Field/Modal/states; remove local duplication through consumers |
| `frontend/src/components/workspace/Page.tsx` — new | PageLayout, PageHeader and their heading/context/action composition |
| `frontend/src/components/workspace/IconButton.tsx` — new | Accessible labelled icon action built on Button |
| `frontend/src/components/workspace/DataTableFrame.tsx` — new | Toolbar, named scrolling region and footer around a native table |
| `frontend/src/components/workspace/ChartFrame.tsx` — new | Chart title, description, metadata, legend and unavailable presentation |
| `frontend/src/components/workspace/StatusBadge.tsx` — new | Visual semantic badge; domain adapters continue to choose labels and meaning |
| `frontend/src/components/Layout.tsx`, `Sidebar.tsx`, `navigation.ts` | Shared shell and navigation; no route or role policy redesign |
| `frontend/src/components/Toasts.tsx`, `TickerSearch.tsx`, `Notifications.tsx` | Existing overlays and feedback adopting the common visual contracts |
| `frontend/src/components/tokens.ts` | Existing chart token/fallback bridge, kept in parity with CSS |
| `frontend/src/pages/`, feature components and `frontend/src/trader/` | Route-family consumers and preserved domain presentation |
| `frontend/scripts/workspace-qa/manifest.mjs`, `fixtures.mjs`, `check-workspace.mjs` — new | Durable offline route inventory, synthetic data and browser acceptance harness |
| `docs/04-UX-UI/05-WORKSPACE-COMPONENT-CATALOG.md` — new | Tokens, examples, states, ownership and intentional domain exceptions |

Proposed new component interfaces, to freeze after WS-03:

```tsx
type PageWidth = "wide" | "reading";
type PageLayoutProps = { children: ReactNode; width?: PageWidth };
type PageHeaderProps = {
  title: string; description?: ReactNode; context?: ReactNode;
  breadcrumb?: ReactNode; actions?: ReactNode;
};
type IconButtonProps = Omit<ComponentProps<typeof Button>, "children"> & {
  label: string; children: ReactNode;
};
type DataTableFrameProps = {
  label: string; children: ReactNode; toolbar?: ReactNode; footer?: ReactNode;
};
type ChartFrameProps = {
  title: string; description?: string; children: ReactNode;
  meta?: ReactNode; legend?: ReactNode; fallback?: ReactNode;
};
type StatusBadgeProps = {
  tone: "neutral" | "positive" | "negative" | "warning" | "info";
  children: ReactNode;
};
```

The named components accept the corresponding props and return JSX. `PageLayout`
defaults to `wide` (1440px maximum); `reading` uses an 880px maximum. Import
`ReactNode` and `ComponentProps` from React. `PageLayout` does not add a second
`main`; `DataTableFrame` does not invent sorting, pagination or `role=grid`;
`ChartFrame` never constructs a data series. Keep existing Button/Card/Modal/Field
signatures compatible. New flags on existing components must be optional.

## Delivery order

`WS-00 → WS-01 → WS-02 → WS-03 → WS-04 → WS-05 → representative-screen review`

Then migrate WS-06 through WS-10, and finish WS-11. Those family migrations share
the frozen interfaces, but each remains a separate reviewable delivery. Prioritise
WS-06, WS-07 and WS-08 before the more operational Admin/Trader screens.

Each task below uses a branch such as `feat/WS-04-workspace-dashboard` and one PR.
Every task includes its record/index/progress update with the work. Implementation
commits do not authorise merge, deploy, provider tests or production actions.

## WS-00 — Route/state inventory and baseline

**Depends on:** design review; no product implementation.
**Files:** create `frontend/scripts/workspace-qa/{manifest.mjs,fixtures.mjs,check-workspace.mjs}`
and `docs/04-UX-UI/05-WORKSPACE-COMPONENT-CATALOG.md`; inspect `App.tsx`,
`navigation.ts`, `primitives.tsx` and `src/landing/check-public.mjs`.
**Consumes:** existing router and typed API contracts.
**Produces:** the 39-case signed-in manifest, component/state inventory and baseline
metrics. Fixtures expose `standardSession`, `operatorSession`, `adminSession`
using actual existing role values; no new role is sent to an API.

- [ ] Enumerate the routes in the design's coverage table. Include default asset
  plus seven explicit tabs, base admin plus nine sections, and all eight Trader pages.
- [ ] Identify every shared/inline control family and its current consumers, including
  chart attribution, error boundaries, portals, file inputs, checkboxes and bulk actions.
  Use unslop's signs checklist to record observed inconsistencies by route/component;
  do not infer defects from historical screenshots alone.
- [ ] Build the offline harness using installed Chrome and the existing CDP approach.
  Fail unexpected requests and WebSockets rather than contacting a real service.
  Add labelled populated, empty, partial, unavailable, failed and stale fixture scenarios.
- [ ] Capture ID/EN at 360, 390, 768, 1440 and 1920px. Record headings, document
  overflow, hit areas, focus visibility, image failures, per-route script bytes and requests.
  Store screenshots/diagnostics under ignored `frontend/node_modules/.tmp/workspace-revamp/`.
- [ ] Run the existing public harness with `node src/landing/check-public.mjs --screens`
  and archive its report/screenshots under `workspace-revamp/baseline/public/` before
  later runs overwrite them. These are the excluded-page comparison baseline for WS-11.
- [ ] Run `node scripts/workspace-qa/check-workspace.mjs --baseline`; expect a report
  for all 390 happy-path layout cases plus separately listed defects, not invented green results.
- [ ] Commit the harness, route/state catalogue and record: `test(WS-00): capture workspace route baseline`.

## WS-01 — Scoped foundation and compatible primitives

**Depends on:** WS-00.
**Files:** create the three workspace CSS files; modify `index.css`,
`components/primitives.tsx`; retain `components/tokens.ts` parity.
**Tests:** extend `components/__tests__/DesignTokens.test.ts`; create
`components/__tests__/WorkspacePrimitives.test.tsx`.
**Consumes:** the design token table and current primitive prop contracts.
**Produces:** scoped token/control classes used by the remaining tasks.

- [ ] Add behavioural tests: a busy Button blocks repeated activation and retains
  its accessible name; Field help/error remains associated; a Card custom heading
  does not create an extra h1; disabled controls stay distinguishable and readable.
- [ ] Run the focused tests with Vitest; new behaviour assertions must first fail
  for the intended missing contract, rather than failing on a setup error.
- [ ] Implement scoped aliases under `.workspace-shell` and `.workspace-overlay`.
  Add consistent control sizing, panel padding and typography without changing
  public variables, existing financial colours or fallback token values.
- [ ] Keep existing exported signatures working; make no new icon/animation dependency.
  Use the existing line SVG style. Catalogue existing single-use glyphs before consolidation.
- [ ] Run the focused suites and browser probes for actual control height/contrast.
  Verify no workspace selector changes the computed styles of the excluded pages.
- [ ] Commit with its record: `feat(WS-01): standardise workspace tokens and controls`.

## WS-02 — Shell, navigation and page headers

**Depends on:** WS-01.
**Files:** create `components/workspace/Page.tsx` and `IconButton.tsx`; modify
`components/Layout.tsx`, `Sidebar.tsx`, `TickerSearch.tsx`, `Notifications.tsx`,
`App.tsx` only for consistent fallback presentation; preserve `navigation.ts` route order.
**Tests:** extend existing `Layout.test.tsx`, `Sidebar.test.tsx`,
`TickerSearch.test.tsx`, `Notifications.test.tsx`, `pages/__tests__/LazyPages.test.ts`.
**Consumes:** workspace foundation; existing session/event/sidebar hooks.
**Produces:** PageLayout/PageHeader/IconButton interfaces and the shared shell.

- [ ] Test collapse persistence, mobile focus trap/Escape/return, language switching,
  Ctrl/Cmd+K and notification dismissal with the existing hooks/providers.
- [ ] Test that StateBar stays mounted through route navigation; authorised HALT
  remains reachable with a long halt reason and at 200% zoom. Unauthorised users
  retain the existing restriction behaviour.
- [ ] Test a failed lazy import and retry/reload recovery without losing the shell
  or falsely displaying an available service.
- [ ] Exercise a lost/restored session event connection using fixtures. Preserve
  existing reconnect, restriction and stale/error behaviour, with one subscription
  through navigation; do not introduce new retry timers or health claims.
- [ ] Implement the standard shell sizes, grouped navigation, active-route cue,
  page widths and header composition. Keep one session event subscription and
  current cache invalidation; do not recreate it on every route change.
- [ ] Validate at the five target widths in ID/EN; confirm every focused control
  can scroll clear of the sticky header/StateBar.
- [ ] Commit: `feat(WS-02): align workspace shell and navigation`.

## WS-03 — Tables, forms, overlays, charts and states

**Depends on:** WS-02.
**Files:** create `DataTableFrame.tsx`, `ChartFrame.tsx`, `StatusBadge.tsx` in
`components/workspace/`; modify `primitives.tsx`, `Pager.tsx`, `TabStrip.tsx`,
`MultiSelect.tsx`, `Toasts.tsx`, `useDialogFocus.ts` only where required.
**Tests:** create `WorkspacePatterns.test.tsx`; extend `ScrollLock.test.tsx`,
`TabStrip.test.tsx` and `PhoneTapTargets.test.tsx`.
**Consumes:** Page primitives and `.workspace-overlay` scope.
**Produces:** the remaining interfaces in the contract section; catalogue examples.

- [ ] Test body-portalled dialogs/toasts retain scope, nested scroll containment,
  Escape semantics and focus return. A busy failed confirmation keeps the error
  and an accessible recovery target; accidental Enter must not confirm deletion.
- [ ] Test labelled fields, preserved entered values on failure, native validation,
  disabled reasons and non-colour selected/error states.
- [ ] Test named keyboard-scrollable tables, table headers/action labels, pagination
  state and visible full action targets under long ID text and 200% zoom.
- [ ] Implement common frames and field/state composition; keep sorting, filters,
  selection, form state and API writes in their existing feature owners.
- [ ] Test and implement loading vs refreshing, empty vs unavailable, partial vs
  error, and denied states using existing data flags. Add optional original SVG
  illustration slots to Empty without creating sample financial data.
- [ ] Implement the shared chart frame around the existing engines; preserve
  attribution, real data gaps, legends, axis contrast and readable metadata.
- [ ] Add scoped motion at the specified timings. In the browser verify normal
  entry once, no replay on refresh, and immediate content under reduced motion.
- [ ] Publish the component/state examples and commit: `feat(WS-03): unify workspace interaction patterns`.

## WS-04 — Dashboard, watchlist and profile pilot

**Depends on:** WS-03.
**Files:** modify `pages/Dashboard.tsx`, `Watchlist.tsx`, `Profile.tsx`,
`components/dashboard/{LayoutEditor,WatchlistWidget,PortfolioWidget,MarketOverviewWidget,AlertsWidget,StockPicksWidget}.tsx`;
create original empty-state SVGs in `frontend/public/illustrations/workspace/`.
**Tests:** extend `pages/__tests__/Dashboard.test.tsx`, `Watchlist.test.tsx`,
`QaPhase9Fixes.test.tsx`; add `WorkspacePilot.test.tsx` for new interactions.
**Consumes:** frozen shared interfaces; existing five widget ids and `/me/dashboard`.
**Produces:** reference collection, dashboard and form layouts; no layout schema change.

- [ ] Test hidden widgets make no calls; arbitrary saved orders remain in DOM and
  row-major visual order; Up/Down controls and keyboard focus agree.
- [ ] Test cancel/reset, a delayed save failure retaining the draft, and an empty
  dashboard restoring defaults only through the existing explicit action.
- [ ] Migrate the three pages and dashboard widgets. Use responsive grid spans
  without CSS `order`, dense packing, new widget data or request-forcing summary KPIs.
- [ ] Move watchlist search/groups/add actions into the shared toolbar/form language.
  Keep notes, multi-group membership and delete/move confirmation semantics.
- [ ] Give profile sections common Field/group/save feedback; changing a choice
  must not accidentally submit the form. Preserve all stored questionnaire answers.
- [ ] Add contextual original empty-state SVGs with existing actions. Review
  dashboard/watchlist/profile at 390/1440px in both languages and all data states.
- [ ] Commit: `feat(WS-04): apply consistent dashboard watchlist and profile layouts`.

## WS-05 — Asset research reference page and visual checkpoint

**Depends on:** WS-04.
**Files:** modify `pages/AssetDetail.tsx`, `components/asset/`, `Recommendation.tsx`,
`TradingAgentsPanel.tsx`, `KronosForecastPanel.tsx`, `PriceChart.tsx`, `EvidenceChart.tsx`,
`Freshness.tsx` presentation only.
**Tests:** existing `components/asset/__tests__/AssetDetail.test.tsx`,
`Recommendation.test.tsx`, `TradingAgentsPanel.test.tsx`, `KronosForecastPanel.test.tsx`,
and `pages/__tests__/MarketFreshness.test.tsx`.
**Consumes:** standard header, tabs, section, state and chart patterns.
**Produces:** the reference analytical/report layout and approved component catalogue revision.

- [ ] Test each direct `?tab=` link and reload, keyboard tab navigation, ticker change,
  timeframe change and existing PDF export.
- [ ] Keep the evidence reading order, always-visible conflicting factors, matching
  strategy/analysis identity and explicit mismatch/unavailable states.
- [ ] Test zero volume vs missing close, incomplete history, forecast gaps and
  recorded entry provenance distinct from settlement. No invented price series.
- [ ] Migrate all seven tabs and the default view with consistent page context,
  toolbars, panel titles, charts, source/time and long report reading widths.
- [ ] Review dashboard, watchlist, profile and asset analysis together. Freeze
  token values and component contracts before WS-06..10; record any revised choices.
  This is the first visual approval checkpoint, not approval of trading operations.
- [ ] Commit: `feat(WS-05): align asset research and freeze workspace patterns`.

## WS-06 — Market discovery and screening

**Depends on:** WS-05 checkpoint.
**Files:** modify `pages/{StockPicks,MarketOverview,ScreenBuilder}.tsx`,
`components/MarketScan.tsx`, `components/market/`; `i18n/messages.ts` as needed.
**Tests:** extend existing freshness/mobile QA suites; create `WorkspaceDiscovery.test.tsx`.
**Consumes:** headers, toolbars, native table frames and standard states.
**Produces:** consistent discovery routes without new data definitions.

- [ ] Test `session_date`/`limit`, current horizon/filter selection, nested screening
  controls, empty saved screens, failed field metadata and retry.
- [ ] Test incomplete market sessions, missing pick prices and unknown match counts
  remain distinct from zero. Do not introduce an unsupported IHSG/live/regime label.
- [ ] Migrate all three pages, filters, result rows and method notes to the catalogue.
  Keep URLs, query state and ticker links intact.
- [ ] Run the family fixtures at all widths/locales and commit:
  `feat(WS-06): unify market discovery and screening presentation`.

## WS-07 — Portfolio and journal

**Depends on:** WS-05 checkpoint.
**Files:** modify `pages/{Portfolio,Journal}.tsx`, `components/portfolio/`;
add original no-holdings/no-journal SVGs if the pilot assets do not cover the meaning.
**Tests:** extend `pages/__tests__/Journal.test.tsx`; create `WorkspacePortfolio.test.tsx`.
**Consumes:** section/stat/form/table/chart/state patterns; existing financial formatters.
**Produces:** coherent holdings/risk/simulation/decision-record layouts.

- [ ] Test an unpriced holding, short risk history, valid zero exposure and an
  unavailable correlation coefficient. No unavailable value becomes zero.
- [ ] Test editing a simulation input invalidates the displayed result; simulation
  labelling, before/after/delta and existing input limits remain intact.
- [ ] Migrate position actions, risk blocks, correlation region and journal editor.
  Keep manual/import provenance and existing CSV/file parsing flows.
- [ ] Review keyboard correlation/table scrolling and form recovery on mobile;
  commit `feat(WS-07): align portfolio risk and journal presentation`.

## WS-08 — Monitoring, agenda, conversations and sharing

**Depends on:** WS-05 checkpoint.
**Files:** modify `pages/{Monitoring,Agenda,Chat,MarketChat,Shared}.tsx`, relevant
notification/markdown presentation and existing shared controls.
**Tests:** extend `MarketFreshness.test.tsx`, `QaPhase9Fixes.test.tsx`;
create `WorkspaceFollowUp.test.tsx` for uncovered flows.
**Consumes:** common timelines/lists, fields, feedback and reading layouts.
**Produces:** consistent follow-up and communication pages.

- [ ] Test observed quote time/source separate from alert trigger time, unknown
  legacy metadata, read failure recovery and existing alert acknowledgements.
- [ ] Test long event titles, date selection and optional source links at narrow widths.
- [ ] Test failed/blank chat responses remain attached to the original question,
  retry preserves its text, and long source/markdown content does not cover controls.
- [ ] Test shared-list failures retain retry rather than appearing empty; keep
  sharing permissions and confirmation behaviour unchanged.
- [ ] Migrate the five pages. Retain the existing chat request/response model; do
  not add streaming, tools or model-provider changes as part of visual consistency.
- [ ] Verify scroll/focus/keyboard input and commit:
  `feat(WS-08): unify monitoring conversations and sharing layouts`.

## WS-09 — Administration

**Depends on:** WS-05 checkpoint.
**Files:** modify `pages/Admin.tsx`, `components/admin/{Users,NewsSources,Issuers,AIProviders,PlatformSettings}.tsx`,
`components/Pager.tsx` only for uncovered compatible styling.
**Tests:** existing `components/admin/__tests__/AIProviders.test.tsx` and QA suites;
create `WorkspaceAdmin.test.tsx`.
**Consumes:** common page, field, bulk-action table, status, toast and dialog patterns.
**Produces:** base admin plus all nine consistent sections.

- [ ] Test direct URLs, the existing unknown-section fallback and ordinary-user
  denied page. Hiding a sidebar link is not an authorisation change.
- [ ] Test bulk selection, paging/filter continuity and complete keyboard-visible
  Delete actions on narrow screens. Keep dangerous confirmations and permission limits.
- [ ] Test delayed provider/feed-test success/failure restores focus and preserves
  masked fields, unknown latency and entered unsaved values. All calls are fixture-intercepted.
- [ ] Migrate overview, users, news, issuers, queue, providers, settings, budget and
  audit; do not leave embedded queue/spend/audit renderers on older control styles.
- [ ] Verify all nine sections with no real job trigger, account write or provider
  call; commit `feat(WS-09): standardise all administration screens`.

## WS-10 — Trader presentation adapters

**Depends on:** WS-05 checkpoint and verified shell safety behaviour.
**Files:** modify `pages/Trader*.tsx` and presentation in `trader/components.tsx`,
`StateBar.tsx`, `StrategyCard.tsx`, `StrategyWorkspace.tsx`, `StrategyBuilder.tsx`,
`SignalBuilder.tsx`, `BuilderReviews.tsx`, `HoldoutCard.tsx`, `PairPicker.tsx`,
`StepUpDialog.tsx`, `KillControls.tsx` only where necessary for the shared UI.
**Tests:** existing `frontend/src/trader/__tests__/` and `TraderLazyRoutes.test.tsx`;
create `WorkspaceTraderPresentation.test.tsx` for uncovered display regressions.
**Consumes:** common frames/tokens; existing Trader status/mutations/permissions.
**Produces:** consistent operations screens with the same execution controls and contracts.

- [ ] Test all eight routes, long halted/reconciliation reasons, stale/failed panels,
  UNKNOWN order emphasis, unavailable limits and partial signal statistics.
- [ ] Test LIVE/PAPER/BACKTEST stay separately labelled and totals remain separate.
  Negative results must not become neutral decoration or disappear into muted text.
- [ ] Test HALT remains immediately reachable; CANCEL/FLATTEN/resume/promotion retain
  existing confirmation and step-up conditions. Use only intercepted/mock requests.
- [ ] Migrate tables, parameters, paper assumptions, credentials, approval cards,
  builders and strategy views. Keep credential masking and all form constraints.
- [ ] Inspect the diff: no change to mutation methods/payloads, timers, risk values,
  audit behaviour, mode gates or backend source. Run the hermetic Trader/architecture suite.
- [ ] Commit `feat(WS-10): align Trader presentation without changing controls`.

## WS-11 — Full consistency acceptance and handover

**Depends on:** WS-06..10.
**Files:** finalise the QA manifest/harness, component catalogue, relevant UX docs,
records and progress; remove obsolete workspace-only styles after consumer verification.
**Consumes:** every migrated route and the component catalogue.
**Produces:** coverage evidence, explicit exceptions and a reviewable release candidate.

- [ ] Audit every family against the catalogue: no unexplained local button/input/
  header/table/dialog variants. Preserve necessary domain adapters as documented exceptions.
- [ ] Close each WS-00 unslop finding with a rendered comparison or a documented
  domain exception. Check shared spacing, semantic colour, icons, copy, type, layout,
  details, meaningful SVG/data visuals and motion in that order.
- [ ] Run all 390 signed-in happy-path layout cases, additional denied/failure/
  unknown-route cases, 200% zoom, reduced motion and keyboard interaction scenarios.
- [ ] Compare representative populated, partial, empty and error screenshots with
  the WS-05 reference. Check clipping, source labels, warning prominence and focus.
- [ ] Rerun the unchanged public browser workflow for its 60 cases; explicitly
  compare `/`, `/login`, `/register` visuals against WS-00 captures.
- [ ] Run the final verification commands below and report actual results. Do not
  claim a completed migration merely because unit tests are green.
- [ ] Record bundle/request deltas, unresolved cross-browser/device limitations,
  and any intentional domain exception. Update the record/index/progress with the work.
- [ ] Commit `test(WS-11): verify workspace consistency across all routes`; request
  review of the completed implementation before any separately authorised integration/deployment.

## Verification commands and completion rules

From `frontend/`:

```text
npm.cmd run lint
npm.cmd test -- --pool=vmThreads --maxWorkers=2
npm.cmd run build
node scripts/workspace-qa/check-workspace.mjs --screens
node src/landing/check-public.mjs --screens
```

The workspace harness is a deliverable of WS-00, not a command available today.
Its default run asserts the route/state acceptance criteria; `--baseline` reports
observations without representing inherited defects as passing.

From repository root:

```text
.venv/Scripts/python -m pytest tests/test_architecture_constraints.py -q
.venv/Scripts/python -m pytest tests/trader tests/test_architecture_constraints.py
.venv/Scripts/python -m ruff check src tests
git diff --check
```

Run focused component/family suites while working, then the full frontend suite
at each integration gate. Add behaviour tests for changed contracts; do not write
tests that merely repeat JSX classes or turn a visual opinion into a brittle source regex.
Use rendered checks for contrast, responsive dimensions and motion. Architecture
guards remain unmodified; Trader tests are hermetic with network/PostgreSQL opt-in
markers excluded by the repository configuration.

Release candidate acceptance requires every route-family row in the design
coverage table complete, every new component documented with its states, no
unexplained visual exception, no console errors or unintended document overflow,
and preserved public/auth/safety behaviour. Real devices, other browser engines,
screen-reader testing and production performance remain explicit limitations unless
they are actually exercised; synthetic figures are never represented as market results.

## Decisions and approval checkpoints

Already fixed by the owner: all non-public pages/components are in scope; landing,
login and register are excluded. Existing dashboard customisation decisions stand.

Proposed by this document: retain the dark workspace palette, use the listed UI
tokens, migrate the existing primitives incrementally, and use no new dependency.
Review the design before implementation. Review the four representative pages
after WS-05 before broad migration. No approval for changing financial behaviour
or performing a live action is implied by either visual review.
