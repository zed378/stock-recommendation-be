# Workspace consistency revamp plan

**Date:** 2026-12-31. **Branch:** `docs/workspace-consistency-plan`.
**Status:** design proposal and implementation plan prepared locally for review; implementation not started.
**Source baseline:** `main` at `e96da30`, after the separately completed landing merge/push.

## Request and scope

The owner asked for a dashboard revamp plan, then clarified that it covers every
page except landing, login and register, with consistent components throughout.
This includes the complete signed-in workspace, Admin and Trader presentation.
The earlier request to merge/push applied to the completed landing task; this
planning task does not perform integration or deployment.

## What Changed

- [Design proposal](../../docs/superpowers/specs/2026-12-31-workspace-consistency-design.md):
  current implementation findings, three delivery approaches, proposed visual
  system, shared component families, motion/SVG policy, route coverage and invariants.
- [Implementation plan](../../docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md):
  twelve tasks WS-00 through WS-11 with dependencies, file ownership, component
  interfaces, regression scenarios, representative-screen review and completion gates.
- Memory index, changelog and progress entries identify the deliverable as a plan.

No application source, dependency, API schema, migration or deployment file changed.

## Proposed approach and alternatives

Build on the existing workspace primitives and dark financial palette, establish
tokens and shell patterns, then prove them on dashboard, watchlist, asset analysis
and profile. Migrate the remaining route families through the same catalogue.
Independent page styling would retain drift; a complete frontend replacement
would enlarge the regression surface without helping the consistency goal.
These are proposed choices, not an accepted architecture decision or an instruction
to implement. Existing dashboard persistence, widget order, hidden-request behaviour
and the `/watchlist` post-login destination remain fixed.

The proposal follows unslop's craft order and product-derived direction. Original
SVGs support empty/explanatory states; available real data and evidence carry the
visual detail on populated pages. No external image acquisition is required.
Unslop methodology credit: Damir Sokolovsky (@heydamir), CC BY 4.0.

## Source review and useful findings

The review used the codebase knowledge graph and targeted source inspection of
the router, shell, navigation, workspace primitives/tokens, dashboard, Admin and
Trader presentation. Existing UX specifications, the custom-dashboard design and
the prior baseline/landing records supplied behavioural constraints.

- There are 24 protected route patterns. Expanding default/explicit asset tabs
  and base/named Admin sections produces 39 signed-in happy-path cases. Five
  widths and two locales give 390 proposed layout cases; failure/permission
  scenarios are additional. This harness is a future WS-00 deliverable.
- Existing Button/Card/Field/Modal contracts should evolve compatibly rather
  than creating a competing component system.
- Body-portalled dialogs/toasts need their own workspace token scope; styling
  only the shell would miss them, while styling `body` would affect excluded pages.
- Responsive dashboard composition must keep saved DOM, visual, keyboard and
  editor order aligned and avoid requests for hidden widgets.

Historical fixture screenshots inspected: dashboard and asset analysis at
1440x900, and Admin users at 390x844, under the earlier local
`aidss-baseline-2026-12-31/` artifact directory. Those predate Decision Lens logo
integration. The newer `frontend/node_modules/.tmp/public-revamp/workspace-id-1440.png`
confirms the integrated mark. No new full rendered workspace audit was performed.

## Review and validation

- A fresh read-only builder review of the design proposal returned no important
  unresolved question. The plan was then self-reviewed for coverage, step scope,
  interfaces, failure scenarios and proportion.
- Self-review made the PageLayout width contract explicit, added a preserved
  public screenshot baseline, and assigned session-event loss to shell regression QA.
- Documentation validation passed for six documents: balanced Markdown fences,
  twelve relevant local links, twelve ordered tasks, explicit shared contracts
  and all 74 implementation steps still unchecked. New-document whitespace and
  encoding checks passed; the changed-file review contains documentation only.
- `git diff --check`: passed for tracked documentation changes.
- Application lint, build, unit/architecture tests and browser acceptance were
  not rerun for this documentation-only task. Prior test counts in the plan are
  explicitly historical; proposed verification commands do not claim a result.

## Safety and operational boundaries

No credential, live account, provider, exchange or funded action was performed.
The Trader work proposed here is presentation only: preserve StateBar/HALT,
origin separation, permissions, confirmations, step-up, risk, order and audit
behaviour. No financial number or operating interval is proposed. No security
control or architecture guard was changed.

## What Was Not Determined

- The owner has confirmed scope, not the proposed token values, visual direction
  or execution method. No implementation or representative-screen approval is claimed.
- Current rendered defects across every route remain to be inventoried in WS-00.
- The planned 390-case workspace harness and component catalogue do not exist yet.
- No fresh browser/device/screen-reader/performance result, implementation, merge,
  push or deployment is part of this planning task.

## Links

- [Existing dashboard decisions](../../docs/superpowers/specs/2026-12-31-custom-dashboard-design.md)
- [Earlier visual baseline](2026-12-31-aidss-baseline.md)
- [Completed landing task](2026-12-31-landing-illustrations-motion.md)
- [Progress](../../TASKS/PROGRESS.md)
