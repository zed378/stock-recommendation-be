# Workspace Component Catalogue

**Status:** WS-00 source inventory and initial WS-01..05 implementation; contract freeze and final acceptance pending.
**Recorded:** 2027-01-01, for the 2026-12-31 workspace consistency plan.
**Scope:** every signed-in route, including Admin and Trader presentation.

The [design proposal](../superpowers/specs/2026-12-31-workspace-consistency-design.md)
and [implementation plan](../superpowers/plans/2026-12-31-workspace-consistency-revamp.md)
define the migration. This catalogue records the current component families, the
contracts they will share and the exceptions that must retain their domain meaning.
The initial integration implements the shared components and representative pages;
the baseline observations below describe their pre-migration consumers. WS-05 still
requires the reference-page review and contract freeze; WS-11 checks the completed migration.

Source observations below come from the codebase graph and targeted source reads.
**The integration browser baseline is recorded in MEMORY/records/2027-01-01-workspace-integration.md; final rendered acceptance remains open.** Historical screenshots are context, not
evidence of a defect in the current build. Browser measurements and their artifact
paths belong in the WS-00 baseline report when that run completes.

## Ownership and boundaries

| Area | Owner in the plan | Contract |
|---|---|---|
| Tokens and compatible primitives | WS-01 | Workspace scope; preserve existing exports and semantic colours |
| Shell, navigation and page headers | WS-02 | Preserve URLs, role restrictions, saved sidebar state and session-event lifecycle |
| Tables, forms, overlays, charts and states | WS-03 | Shared presentation; feature owners retain data and actions |
| Dashboard, watchlist, profile | WS-04 | Reference collection, dashboard and form patterns; preserve saved preferences |
| Asset research | WS-05 | Reference reading/chart patterns; freeze catalogue after review |
| Discovery, holdings, follow-up and conversations | WS-06 to WS-08 | Apply frozen patterns to their route families |
| Admin | WS-09 | Preserve permission, confirmation and audited per-user mutation flows |
| Trader | WS-10 | Presentation only; preserve safety controls and execution boundaries |
| Regression and catalogue closure | WS-11 | Resolve source findings with current browser and behaviour evidence |

`/`, `/login`, `/register` and the legacy signup redirect keep their current
presentation. The post-login destination remains `/watchlist`. Public components
under `components/ui/` are separate consumers and must not acquire workspace
styles. No backend, API payload, schema, risk number, trading behaviour, new
dependency or deployment is part of this catalogue.

## Pre-migration source inventory

Paths in this section are relative to `frontend/src/`. Consumer lists identify the
current families to migrate, including local controls within those families; they
are not a claim that every instance already uses a shared primitive.

| Family | Current implementation and consumers | Migration contract |
|---|---|---|
| Shell and navigation | `components/Layout.tsx`, `Sidebar.tsx`, `navigation.ts`; header search, notifications, locale/account controls, footer and `trader/StateBar.tsx` wrap protected pages | One shell, one `main`, persistent StateBar and session subscription; common page header inside the outlet |
| Buttons, panels and metrics | `components/primitives.tsx`: `Button`, `Card`, `Stat`; consumed across dashboard widgets, research, forms, Admin and Trader. `Layout.tsx`, page headers and feature toolbars also contain local buttons | Keep primitive imports compatible; use one size/variant/focus language; labelled icon actions |
| Text, numeric and choice fields | `Field`, `inputClass`, `inlineControlClass`; local forms in Profile, Portfolio, Journal, Chat, ScreenBuilder, Admin and Trader; `CronPicker` for scheduling | Retain native types, autocomplete, validation and values on failure; associate label/help/error with the field |
| Multi-selection and checkboxes | `MultiSelect` in MarketScan and Admin Issuers; native selection checkboxes in Admin Users; pair selection in `trader/PairPicker.tsx`; signal options in `pages/TraderSignals.tsx` | Keep checkbox/indeterminate semantics and visible selection; enlarge the complete labelled target on phones |
| Tabs and toggles | `TabStrip` in Monitoring, TraderSignals and `trader/StrategyWorkspace.tsx`; asset URL tabs, Admin section links, Strategy/TranslateToggle and other local controls | Navigation, tab panels and filter toggles retain their distinct semantics; selection is visible without colour alone |
| Tables | Native tables in market TopMovers/SectorPerformance, asset fundamentals/analysis/forecast, Portfolio/Monitoring, portfolio risk/correlation/simulation, Admin and Trader | Shared frame and named local scrolling; retain native headers, table structure, columns and action meaning |
| Paging | `Pager` in MarketScan, `pages/Admin.tsx`, Admin Users, Issuers and NewsSources | Preserve current page/size/count callbacks and disabled bounds; common toolbar/footer placement |
| Dialogs and confirmations | `Modal`, `ConfirmDialog`; Admin Users/NewsSources/AIProviders/Issuers, Monitoring and Trader strategy, credential, paper, parameter, limit and kill controls | Preserve busy guards, safe initial focus, Escape rules, focus trap, scroll containment and return focus |
| Popovers and search | `TickerSearch`, `Notifications`, MultiSelect and PairPicker use feature-owned open/search/selection state | Shared frame and control styling; preserve keyboard/search/cache behaviour and accessible names |
| Toasts and notices | `ToastProvider`/`ToastCard`, `ErrorNote`, `Caveat`, inline validation and feature feedback | Toasts report completion; persistent errors, stale warnings and blocking notices stay in context |
| Loading, empty and failure states | `Spinner`, `Loading`, `Empty`, `ErrorNote`; query-specific states in dashboard widgets, research, conversations, Admin and Trader | Distinguish initial load, refresh, empty, partial, unavailable, failed and denied; retain usable data |
| Route failure | `App.tsx` owns `ChunkErrorBoundary`, lazy loading and reload recovery; feature/API failures are handled locally | A lazy-chunk failure remains recoverable without claiming service availability or weakening restrictions |
| Charts and provenance | PriceChart/EvidenceChart use lightweight-charts and `components/tokens.ts`; forecast, portfolio and market components own their data/legends; `components/Freshness.tsx` owns analysis source/time/delay labels | ChartFrame supplies presentation only; retain series gaps, forecast/evidence labels, metadata and library attribution |
| Domain badges | Recommendation stances, Trader `OriginBadge`, mode/state/risk labels and feature-specific badges | Shared visual tone does not choose domain meaning or merge domain labels |
| Bulk actions and files | Admin Users selects accounts and sequences existing per-user confirmations/audited mutations. Trader exposes CSV download controls | Keep per-user guards and partial-result feedback. The source audit found no current native file-upload or FileReader consumer; do not introduce an upload workflow |

Native-table consumers needing the common frame include `Recommendation.tsx`,
`KronosForecastPanel.tsx`, `asset/AssetFundamentalsTab.tsx`, `market/TopMoversCard.tsx`,
`market/SectorPerformanceCard.tsx`, `portfolio/{PortfolioAnalysis,CorrelationMatrix,Simulation}.tsx`,
`pages/{Portfolio,Monitoring,Admin,Trader,TraderStrategies,TraderSignals}.tsx`,
`admin/{Users,Issuers}.tsx` and `trader/{BuilderReviews,HoldoutCard,StrategyWorkspace}.tsx`.
Their current wrappers vary between horizontal overflow containers, minimum table
widths and narrow-screen block layouts. A frame must not replace these tables with
an invented grid widget or silently remove financially relevant columns.

### Portals, focus and attribution

`Modal`, `TickerSearch` and `ToastProvider` portal to `document.body`. A class on
the shell cannot style those roots through inheritance alone. WS-01/03 must scope
workspace styles to both `.workspace-shell` and each `.workspace-overlay` root;
do not place that scope on `body`. Dialog focus remains owned by `useDialogFocus`;
the existing ConfirmDialog initially focuses Cancel and blocks confirmation while
busy. Search retains its keyboard shortcut, list navigation and focus return.
Toasts retain their polite live region and individual dismissal.

PriceChart and EvidenceChart read current CSS colours/fonts through `readToken`.
`components/tokens.ts` mirrors the `index.css` values for stylesheet-free tests;
keep that parity. The chart library's attribution link remains visible and usable.
`index.css` currently gives `main a#tv-attr-logo` a 44px phone target while keeping
the artwork at its native size; shared chart framing must preserve that target and
must not cover the attribution with a legend, footer or overlay.

## Source findings to resolve

These are source-level differences or audit obligations, not browser-confirmed
layout failures. Use each ID in the baseline/final report so resolution is traceable.
The craft review follows spacing, colour, icons, copy, type, layout, details, visuals
and motion, using Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.

| ID | Observed source evidence | Required follow-up | Owner |
|---|---|---|---|
| SRC-01 | Layout uses `w-56` sidebar, `max-w-6xl` content, `px-4 py-6`; proposed shell uses 240px/1440px and responsive gutters | Establish the proposed shell dimensions and inspect wrapped ID/EN headers, StateBar and 200% zoom | WS-02 |
| SRC-02 | Dashboard, Profile and TraderPaper use `text-lg` page headings; Card string titles use `text-sm`; headers are repeated locally | Adopt a repeatable page/section hierarchy and one h1, then inspect actual reading order | WS-02 to WS-10 |
| SRC-03 | Button uses `rounded-md` and padding-based desktop sizes; Card uses `rounded-lg`/`p-4`; local controls have separate padding rules | Consolidate height, radius, spacing and busy/disabled/focus treatment while retaining compact density where useful | WS-01/03 |
| SRC-04 | Field currently accepts `label`, `hint`, `children`; it wraps a label but has no explicit help/error association API | Add compatible optional composition for help/error associations and verify native validation and failed-submit focus | WS-01/03 |
| SRC-05 | Sidebar group labels and several Trader section headings use uppercase plus wide tracking; small metadata uses sizes such as `0.65rem` | Use the agreed type scale and sentence-case prose; preserve literal tickers, API role/state codes and origin labels where meaningful | WS-02/09/10 |
| SRC-06 | Layout draws 16px and 18px line glyphs locally; feature actions also supply their own glyphs | Inventory useful glyphs before consolidation; align to the proposed 18px/1.5px line style without adding a dependency | WS-01/02/03 |
| SRC-07 | Native table wrappers and phone transformations differ among Portfolio, Monitoring, Admin and Trader | Verify labelled scrolling, headers, action targets, paging and selection at all widths and 200% zoom | WS-03 and family owners |
| SRC-08 | Body portals currently use local classes; the proposed workspace scope does not exist yet | Add scope to portal roots and compare excluded public/auth pages before and after | WS-01/03/11 |
| SRC-09 | `index.css` defines a 260ms stage entrance and opt-in 2.8s flow-line animation; feature charts share motion helpers | Reconcile nonessential motion with the proposed timings; verify reduced motion, refresh without replay and immediate safety notices | WS-03/05/11 |
| SRC-10 | Source styles mix shared primitives, utility-class controls and local status frames across route families | Check each instance during migration; a token-only change does not close the family checklist | WS-04 to WS-10 |

The signs review has not established current rendered defects in colour contrast,
icon alignment, clipping, decorative imagery, copy length or motion timing. It has
not established that every route is free of gradients, emoji, hype copy or other
signs either. Those checks remain part of the current browser/content audit. RTL
and CJK adaptation are outside the current ID/EN locale matrix.

## Proposed shared tokens

The following aliases and values are proposals for
`design-system/workspace/{tokens,layout,motion}.css`. Alias names are provisional
until the shared-pattern review. Existing global semantic values stay in place.

| Role / proposed alias | Proposed value or rule |
|---|---|
| `--ws-space-{1,2,3,4,6,8,12}` | 4, 8, 12, 16, 24, 32, 48px |
| `--ws-control-height`, `--ws-control-height-compact` | 40px normal; 32px compact desktop |
| `--ws-target-min` | At least 44px for interactive targets below 640px, including icon, checkbox label and attribution targets |
| `--ws-control-radius`, `--ws-panel-radius` | 8px / 12px |
| `--ws-panel-padding` | 24px desktop; 16px narrow |
| `--ws-sidebar-width` | 240px at 1024px and above; retain collapse/drawer behaviour |
| `--ws-page-max`, `--ws-reading-max` | 1440px collections/data; 880px reading/forms |
| `--ws-page-gutter` | 24px desktop; 16px narrow |
| UI and figures | Existing Inter and IBM Plex Mono; tabular numbers; existing locale/domain formatters |
| Title / section / body / dense / helper | 24px / 18px / 14px / 12-13px / 12px; title/section weight 500-600 |
| Icons | Existing line SVG language, 18px, 1.5px stroke; accessible label on icon-only controls |
| `--ws-motion-feedback`, `--ws-motion-overlay`, `--ws-motion-section` | 160ms / 200ms / 240ms, using the existing public ease-out curve |
| Entrance | At most 8px travel and 120ms total stagger; one entrance, no refresh replay |
| Contrast | Text at least 4.5:1; meaningful boundaries and focus at least 3:1; selection also has a non-colour cue |

Current surface/text colours are `surface #0b0f14`, `raised #121821`,
`hover #1a2230`, `line #1e2733`, `ink #e6edf3`, `muted #9aa7b8`,
`faint #7a8a9e`. Rise/buy `#26a69a`, fall/sell `#ef5350`, hold `#7c98ba`
and watch `#b8893f` retain their existing meanings. Contrast acceptance requires
measurement of the final text/background and state combinations; this inventory
does not certify every current combination.

Safety controls, errors and stale warnings have no entrance delay. Reduced motion
shows content immediately. Motion never gates data visibility, rewrites prices,
creates a new retry timer or lowers the opacity of an entire warning panel.

## Proposed component interfaces and examples

These interfaces are planned, not currently importable implementations. Existing
`Button`, `Card`, `Modal`, `ConfirmDialog`, `Field` and state exports remain compatible;
new options on them must be optional. Feature owners continue to own queries,
sorting, filters, pagination, selection, form state and mutations.

```tsx
import type { ComponentProps, ReactNode } from "react";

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

`PageLayout` defaults to `wide` and does not add another `main`. `PageHeader` owns
the page h1; a Card title remains a section heading or caller-supplied heading
node. `IconButton` requires its spoken label. `DataTableFrame` provides a named,
keyboard-scrollable region around a native table, plus toolbar/footer slots; it
does not add sorting, page state or `role=grid`. `ChartFrame` does not construct
series, interpolate missing points or infer availability. `StatusBadge` styles
an explicit domain label and tone chosen by its caller.

Illustrative composition, to be made executable in WS-03 examples/tests:

```tsx
<PageLayout>
  <PageHeader title={title} context={<Freshness data={data} />} actions={actions} />
  <DataTableFrame label={tableLabel} toolbar={filters} footer={pager}>
    {nativeTable}
  </DataTableFrame>
</PageLayout>

<ChartFrame title={chartTitle} meta={sourceAndTime} legend={legend} fallback={unavailable}>
  {existingChart}
</ChartFrame>
```

Use `Button` variants `primary`, `ghost`, `danger`, sizes `sm`/`md`, and `busy`
through the compatibility API. Busy blocks duplicate activation without removing
the accessible name. A field keeps its label, input and associated helper/error
together. Failed saves retain entered values and an accessible recovery action.
Confirmations retain the existing safe default focus and domain-specific wording.
An optional original-SVG slot for `Empty` is proposed; no new financial sample data
or new workflow is implied.

## State contract and required examples

Every migrated family demonstrates the states its existing API/UI supports. State
selection comes from current flags and responses; fixtures must not add production
claims. `Loading`, `Empty`, `ErrorNote`, `Caveat`, Freshness and domain adapters are
the starting points, rather than a new generic state machine.

| State | Presentation and recovery contract | Required example |
|---|---|---|
| Initial loading | Named progress; keep shell and immediate controls available | First query has no usable data |
| Refreshing | Retain usable content and its recorded source/time; quiet progress without replaying entrance | Refetch of a populated widget/table |
| Empty | Explain the absent collection and offer only an existing relevant action | Empty watchlist, holdings or journal |
| Partial | Show valid available fields and specific gaps; a valid zero remains zero | Missing close with valid zero volume, incomplete history or partial summary |
| Unavailable | Say what cannot be supplied and preserve its reason; do not draw fabricated data | Forecast/provider/evidence unavailable |
| Failed | In-context error and existing retry/reload action; preserve valid data and unsaved input | Query failure, failed form save or lazy-chunk load |
| Stale/delayed | Visible warning with recorded source/time/delay; no whole-panel dimming | Delayed quote, stale evidence or disconnected session state |
| Denied | Preserve existing permission restriction and navigation behaviour | Standard account opens an Admin/Trader-restricted surface |
| Busy mutation | Prevent repetition; retain error and recovery target if it fails | Save, delete confirmation or operator confirmation |
| Disabled control | Remains readable and distinguishable, with the existing reason where available | Pending action or unmet existing prerequisite |

Also exercise focus, hover, selected, checked/indeterminate and validation-error
states; long Indonesian labels; keyboard-only use; 200% zoom; reduced motion;
dialog scroll/Escape/focus return; and a lost/restored session event connection.
These scenarios are additional to the 390 happy-path layout cases. Browser audit
must separately record any unsupported or unverified state, rather than marking it
passed because the populated page renders.

## Intentional domain exceptions

| Domain pattern | What remains intentional |
|---|---|
| Financial direction and recommendation | Rise/fall colours and distinct stance labels keep their meanings. Confidence describes evidence strength, not profit probability; counter-evidence stays visible |
| Analysis Freshness | Recorded data source, session/date/time, delay unknown/true/false, manual/import holding source and entry/observed provenance remain explicit; unknown is never zero |
| Forecast and evidence | Observed candles, model forecasts, rule-only backtests and recommendation evidence retain their labels and gaps; the frame does not manufacture continuity |
| Trader origins | `OriginBadge` retains separate LIVE/PAPER/BACKTEST meanings and totals; its literal codes may remain uppercase |
| Trader safety | StateBar stays in the shell; authorised HALT remains reachable through scrolling, long reasons and zoom. Freshness, translated errors, step-up and confirmations remain domain adapters |
| Trader parameters and limits | No UI default for an owner-set loss limit, cost assumption, promotion threshold or interval; missing configuration retains the existing disabled/fail-closed behaviour |
| Admin bulk work | Selection may share visuals, but server guards, per-user confirmations, individual audit writes and partial failures remain intact |
| Dashboard layout | Existing five widget IDs and saved order drive DOM, visual row-major and keyboard order. Hidden widgets do not fetch; cancel/reset/save-failure semantics stay intact |
| Dense tables and forms | Wide data may scroll within a named region; reading/forms use the narrower width. Domain-relevant columns and warnings remain visible or reachable |
| Tickers, roles and state codes | Literal identifiers retain required casing; sentence-case guidance applies to surrounding prose |

No shared visual wrapper grants permissions, bypasses the Risk Engine, changes an
order or substitutes a toast for a persistent safety notice.

## Route coverage checklist

The durable matrix is `frontend/scripts/workspace-qa/manifest.mjs`: **39 routes ×
2 locales (`id`, `en`) × 5 widths (360, 390, 768, 1440, 1920px) = 390 happy-path
layout cases**. The `standard`, `operator` and `admin` names select local fixture
sessions; they are not new application role values. Assets use the synthetic
`BBCA` fixture. Public/auth comparison captures and denied/unknown/failure cases
are counted separately.

Every route below is inventoried. The unchecked column is migration plus current
browser verification, which remains pending for this WS-00 catalogue. A family
is complete only when its page, overlays and applicable states are checked.

| Done | Manifest route | Session | Family owner |
|---|---|---|---|
| [ ] | `/dashboard` | standard | WS-04 |
| [ ] | `/watchlist` | standard | WS-04 |
| [ ] | `/picks` | standard | WS-06 |
| [ ] | `/market-overview` | standard | WS-06 |
| [ ] | `/screens` | standard | WS-06 |
| [ ] | `/assets/BBCA` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=overview` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=technical` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=fundamental` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=analysis` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=forecast` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=news` | standard | WS-05 |
| [ ] | `/assets/BBCA?tab=decisions` | standard | WS-05 |
| [ ] | `/portfolio` | standard | WS-07 |
| [ ] | `/journal` | standard | WS-07 |
| [ ] | `/monitoring` | standard | WS-08 |
| [ ] | `/agenda` | standard | WS-08 |
| [ ] | `/chat` | standard | WS-08 |
| [ ] | `/market-chat` | standard | WS-08 |
| [ ] | `/profile` | standard | WS-04 |
| [ ] | `/shared` | standard | WS-08 |
| [ ] | `/admin` | admin | WS-09 |
| [ ] | `/admin/overview` | admin | WS-09 |
| [ ] | `/admin/users` | admin | WS-09 |
| [ ] | `/admin/news` | admin | WS-09 |
| [ ] | `/admin/issuers` | admin | WS-09 |
| [ ] | `/admin/queue` | admin | WS-09 |
| [ ] | `/admin/providers` | admin | WS-09 |
| [ ] | `/admin/settings` | admin | WS-09 |
| [ ] | `/admin/budget` | admin | WS-09 |
| [ ] | `/admin/audit` | admin | WS-09 |
| [ ] | `/trader` | operator | WS-10 |
| [ ] | `/trader/approvals` | operator | WS-10 |
| [ ] | `/trader/strategies` | operator | WS-10 |
| [ ] | `/trader/parameters` | operator | WS-10 |
| [ ] | `/trader/paper` | operator | WS-10 |
| [ ] | `/trader/credentials` | operator | WS-10 |
| [ ] | `/trader/signals` | operator | WS-10 |
| [ ] | `/trader/limits` | operator | WS-10 |

Before closing WS-11, attach the current ID/EN browser reports, source-finding
resolutions, public/auth comparison, applicable state/interaction results and
documented remaining limitations. Preserve the existing public initial-JavaScript
ceiling of 175,550 bytes and keep workspace-only features lazy. A source checklist
or historical screenshot alone does not close a rendered acceptance item.
