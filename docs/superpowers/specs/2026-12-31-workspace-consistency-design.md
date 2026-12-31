# AIDSS Workspace Consistency Revamp — Design Proposal

**Date:** 2026-12-31. **Status:** initial implementation authorised by the owner on 2026-12-31; representative visual checkpoint pending.
**Source baseline:** `main` at `e96da30`, after the landing illustration merge.
**Implementation plan:** [Workspace consistency revamp](../plans/2026-12-31-workspace-consistency-revamp.md).

## 1. Intent and confirmed scope

The owner initially asked for a dashboard revamp plan, then clarified: every page
except landing, login and register, with consistent components and page patterns.
The scope is the entire signed-in workspace, including Admin and Trader presentation.

The preceding landing work establishes a preference for crafted visuals, original
SVG illustration, useful microinteractions and considered motion. Here the content
is financial research and operations: charts, numbers, evidence and task states
carry the visual richness. Illustrations support empty states and explanations.

The owner subsequently instructed implementation and parallel subagents on
2026-12-31. This accepts the initial direction for the representative screens;
the visual checkpoint after WS-05 remains. No new dependency or deployment is authorised.

## 2. Current implementation and audit

The code was inspected through the codebase graph and targeted source reads.
Screenshots from the earlier QA record were also inspected; they are historical
fixture captures, not a new audit of every current rendered route. Older screenshots
predate the selected logo integration, so their old logos are not current defects.
A current local `workspace-id-1440.png` confirms the integrated Decision Lens mark.

| Finding | Evidence | Design consequence |
|---|---|---|
| Public and workspace styles are separate | `frontend/src/design-system/tokens.css`, `components/ui/Button.tsx`, `index.css`, `components/primitives.tsx` | Share brand intent, with a scoped workspace implementation; do not restyle the three excluded pages |
| Shared controls exist, but screens also write their own buttons and headings | `Dashboard.tsx`, `Layout.tsx`, `Admin.tsx`, `primitives.tsx` | Standardise component contracts and migrate consumers; a token-only edit is insufficient |
| The custom dashboard is a vertical stack of five widgets | `Dashboard.tsx`, `components/dashboard/` | Improve hierarchy and responsive composition while retaining saved order and keyboard controls |
| Page headers are often 18px while card headings are 14px, with dense helper text | Current source and historical dashboard/analysis captures | Introduce a repeatable page/section/body hierarchy, not enlarged marketing headlines |
| Research, admin and operations need different density but the same controls | `pages/AssetDetail.tsx`, `pages/Admin.tsx`, `pages/Trader*.tsx` | Use a shared system with deliberate reading, wide-data and form layouts |
| The shell owns search, notifications, events and Trader state | `components/Layout.tsx` | Keep shell lifecycle and safety controls intact during visual migration |
| Critical data semantics already have tests | `Freshness.tsx`, `Recommendation.tsx`, `trader/components.tsx`, existing tests | Preserve unknown values, provenance, counter-evidence and origin labels |
| Routes and deep links are already public contracts | `App.tsx`, `navigation.ts`, asset tabs and admin sections | Preserve all URLs, query parameters, permissions and the post-login destination |

## 3. Approaches considered

| Approach | Benefit | Trade-off |
|---|---|---|
| Restyle each page independently | Visible changes quickly | Repeats controls and leaves visual drift between pages |
| Replace the complete frontend at once | A single clean cutover | Large review surface; unnecessary risk to dashboard state, research and Trader controls |
| Shared foundation, representative pilot, then page families | Reusable decisions, reviewable increments and a clear completion checklist | Some pages temporarily retain the previous presentation during migration |

**Recommendation:** the third approach, without replacing React, the router, query
layer, chart library or API contracts. Start with the shell and `/dashboard`, then
prove the patterns on a table, a research report and a form before broad migration.
This is a proposed choice, not a recorded owner preference.

## 4. Goals and boundaries

Goals:

- Every signed-in page reads as the same AIDSS product: spacing, typography,
  controls, tables, charts, navigation, feedback and states.
- Make the primary information and next relevant action clear on each page.
- Make dense research readable and operational warnings immediately noticeable.
- Preserve working keyboard navigation, ID/EN copy, responsive layouts and account preferences.
- Deliver a component catalogue and route checklist so later features remain consistent.

Out of scope:

- Redesigning `/`, `/login` or `/register`, including their content, illustration and motion.
- New financial metrics, market feeds, API endpoints, schemas, trading behaviour or model prompts.
- Changing the post-login destination from `/watchlist` to `/dashboard`.
- New dashboard widgets, drag-and-drop, resizing, multiple dashboards or client-only persistence.
- A new theme switcher, charting library, component framework or animation dependency.
- New live, account, provider or exchange calls for design review or tests.

Failure conditions include: visually identical boxes that obscure information
priority; decorative charts without data; missing values shown as zero; warnings
hidden behind disclosure; or safety actions made slower or harder to find.

## 5. Proposed visual system

**Product:** a research and operating workspace for investment decisions.
**Character:** precise, composed, responsive.
**World:** research instruments, evidence notes and financial ledgers.
**Moments:** a carefully framed primary chart/evidence report on populated pages;
an original contextual SVG beside a useful action in empty or explanatory states.
**Signature:** Decision Lens identity, restrained accent and clearly traceable evidence.

Use the unslop craft order within each migrated page: spacing, colour, icons,
copy, typography, layout, details, visuals, then motion. Preserve factual copy,
financial labels and safety wording. The initial inventory records concrete
inconsistencies before changing them; the final review checks each recorded item.
Methodology credit: Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0.

### 5.1 Tokens and typography

Preserve the existing dark low-chroma surface palette and the financial meaning
of rise/fall and the six recommendation labels. Use the Decision Lens mark,
consistent focus treatment and shared composition to connect with public pages.
Do not copy ivory marketing panels, large serif headlines or 800ms entrances
into every workspace screen. No palette recolour is required by this proposal.

Proposed UI values, all subject to the initial representative-screen review:

| Role | Value |
|---|---|
| Main UI / numeric detail | Existing self-hosted Inter / IBM Plex Mono |
| Page title / section title | 24px at 500–600 / 18px at 500–600 |
| Main body / dense data / helper text | 14px / 12–13px / 12px |
| Spacing scale | 4, 8, 12, 16, 24, 32, 48px |
| Panel padding | 24px desktop, 16px narrow screens |
| Control / panel radius | 8px / 12px |
| Control heights | 40px normal, 32px compact desktop; at least 44px interactive target below 640px |
| Sidebar | 240px from 1024px upward; retain collapse and mobile drawer behaviour |
| Main content | Up to 1440px for collections/data; up to 880px for reading/forms |
| Page gutters | 24px desktop, 16px narrow screens |
| Icon language | Existing line SVG style, 18px, 1.5px stroke; no new icon dependency |

Numbers remain tabular and formatted through existing locale/domain formatters.
Common text must reach 4.5:1; focus rings and meaningful non-text boundaries must
reach 3:1 against adjacent colours. Selection also uses text, shape or underline.
These are UI measurements, not financial thresholds or owner-set trading numbers.

### 5.2 Shared components

Evolve `components/primitives.tsx` as the compatibility entry point. Do not create
another independent Button/Card/Input system or change `components/ui/` public
consumers. Split focused implementations into `components/workspace/` only where
it keeps responsibilities clear; old exports delegate without breaking callers.

| Family | Standard behaviour |
|---|---|
| Page layout/header | One h1; description, context/provenance and actions in stable positions; wide and reading widths |
| Card/section/stat | One padding/radius/header language; meaningful metrics without decorative mini-charts |
| Buttons and icon buttons | Same variants, heights, busy/disabled/focus feedback; labels for icon-only actions |
| Forms | Common field label/help/error placement; native input semantics, validation and autocomplete retained |
| Tables and toolbars | Search/filter/actions alignment, row density, action column, empty/error states, named keyboard-scroll region |
| Tabs, chips and badges | Consistent selected state; keep navigation tabs distinct from filter toggles |
| Dialogs/drawers/popovers | Consistent frame, scrolling, dismiss behaviour, focus containment and return |
| Toasts and notices | Consistent severity, source and dismissal; critical notices remain persistent |
| Charts | Common frame, legend, metadata, empty state and accessible description; existing chart engines |
| Data states | Loading, refreshing, empty, partial, unavailable, error and permission-denied remain distinct |

Trader-specific `OriginBadge`, freshness, step-up and error translation remain
domain adapters; sharing their visual frame does not merge their meaning or logic.
Workspace token scope must cover both the shell and body-portalled overlay roots
(`.workspace-shell` and `.workspace-overlay`). A dialog or toast must not lose its
theme because it is outside the shell DOM tree. Do not apply workspace scope to
`body` or to the excluded public/auth pages.

### 5.3 Motion and illustration

- Feedback 160ms, overlays 200ms, non-critical section entrance 240ms; one existing
  public ease-out curve, maximum 8px entrance movement and 120ms total stagger.
- No hiding offscreen application data behind scroll reveal. A route entrance
  must not wait for an observer, a timer, a model response or an animation callback.
- No entrance delay on the StateBar, HALT, errors, stale-data warnings or blocking notices.
- Query refresh does not replay entrances, animate fabricated prices or shift focus.
- Reduced motion exposes content immediately and disables nonessential movement.
- Use original SVGs for empty watchlists, no holdings, first journal entry and explanatory
  method panels. Existing empty-state actions lead to existing workflows.
- Populated pages get richness from real available charts and evidence. A widget
  without a suitable series uses a list/table, not invented chart points.
- No third-party images are required. Any later asset must carry explicit commercial
  use permission and attribution; image generation is a separate decision.

## 6. Shared shell and page composition

```text
Desktop
┌ Sidebar ──────┬ Search / notifications / language / account ─────────┐
│ Decision Lens│ Existing Trader StateBar and HALT when authorised    │
│ Route groups ├ Page title · context                    Page actions ┤
│ Active route │ Filters / tabs / local toolbar                       │
│              │ Primary evidence or main working area                │
│              │ Supporting detail, source and relevant next action   │
└──────────────┴──────────────────────────────────────────────────────┘

Mobile
Menu · search · notifications · account
Existing authorised Trader state and controls
Title / context
Actions and filters, wrapped in reading order
Main content, one column; local table scrolling where needed
```

The shell owns only session navigation and shared controls. Pages own local
actions. Forms do not put Save in a different position per screen. Table-heavy
pages retain meaningful columns on mobile with a named horizontal scroll area;
they do not become anonymous cards or hide risk-relevant values.

### Dashboard reference composition

Use the five existing widgets and the stored account order. A CSS grid may use
different widths on desktop, but DOM, visual row-major order, keyboard order and
Up/Down editor order must agree. Do not use dense placement or CSS `order`.
Narrow screens use one column. The saved widget list remains the only layout input.

The header offers Customise. Each widget has a consistent heading, its relevant
source/time, a link to the full page, and its own loading/error/empty state.
Do not add a summary strip that requests data belonging to hidden widgets.
Keep server persistence, cancel/reset semantics, pending-save guards and focus recovery.

## 7. Route coverage

Current `App.tsx` has 24 protected route patterns. Expanding asset tabs and admin
sections gives 39 signed-in happy-path browser cases; denied/unknown routes and
failure scenarios are additional cases, not part of that count.

| Family | Required routes / states | Primary source |
|---|---|---|
| Workspace home | `/dashboard`, five widgets and layout editor | `pages/Dashboard.tsx`, `components/dashboard/` |
| Monitoring list | `/watchlist` | `pages/Watchlist.tsx` |
| Discovery | `/picks`, `/market-overview`, `/screens` | `pages/StockPicks.tsx`, `MarketOverview.tsx`, `ScreenBuilder.tsx`; `components/market/` |
| Asset research | `/assets/:ticker`; default and `overview`, `technical`, `fundamental`, `analysis`, `forecast`, `news`, `decisions` tabs | `pages/AssetDetail.tsx`, `components/asset/`, recommendation/debate/forecast/chart components |
| Holdings and decisions | `/portfolio`, `/journal` | `pages/Portfolio.tsx`, `Journal.tsx`, `components/portfolio/` |
| Follow-up | `/monitoring`, `/agenda` | `pages/Monitoring.tsx`, `Agenda.tsx` |
| Conversations | `/chat`, `/market-chat` | `pages/Chat.tsx`, `MarketChat.tsx` |
| Account/collaboration | `/profile`, `/shared` | `pages/Profile.tsx`, `Shared.tsx` |
| Administration | `/admin`; `/admin/overview`, `/admin/users`, `/admin/news`, `/admin/issuers`, `/admin/queue`, `/admin/providers`, `/admin/settings`, `/admin/budget`, `/admin/audit` | `pages/Admin.tsx`, `components/admin/` |
| Trader operations | `/trader`, `/trader/approvals`, `/trader/strategies`, `/trader/parameters`, `/trader/paper`, `/trader/credentials`, `/trader/signals`, `/trader/limits` | `pages/Trader*.tsx`, `trader/` |

Every family must migrate page headers, component instances, overlays and all
supported data states. Styling just the default populated screenshot is incomplete.

## 8. Functional invariants

- All current URLs, query state, auth/role checks and deep-link reloads stay valid.
- APIs, payloads, server persistence and query invalidation remain unchanged.
- Keep source/time/delay on prices; separate observed time, trigger time and entry time.
- Missing numbers, valid zero and unavailable reasons remain distinguishable.
- Counter-evidence remains visible; confidence is evidence strength, not profit probability.
- Model forecasts remain labelled separately from observed data.
- LIVE, PAPER and BACKTEST do not share a financial total or ambiguous badge.
- StateBar stays mounted at shell level; HALT remains available under existing permissions.
- No safety state is muted by lowering the whole panel's opacity.
- No defaults for loss limits, cost assumptions, promotion thresholds or operating intervals.
- No change to step-up, confirmation wording requirements, audit mutations, Risk Engine or order flow.
- No implementation edits to `src/aidss*`, API schemas, migrations or deployment files for this visual revamp.

## 9. Acceptance and delivery

The first implementation gate reviews a representative dashboard, watchlist table,
asset analysis and profile form in both languages at 390 and 1440px. Tokens and
patterns are refined there before the remaining page migrations.

Completion requires: all route families migrated, documented exceptions for
necessary domain patterns, no unintended differences in excluded public pages,
working keyboard/focus/zoom/reduced-motion behaviour, no document overflow,
preserved data and safety invariants, and a checked component catalogue.

Each implementation task is one branch/PR with its own record. Migration happens
in dependency order; merge and deployment require separate owner instructions.
Implementation was subsequently authorised on 2026-12-31. Deployment remains outside scope.
