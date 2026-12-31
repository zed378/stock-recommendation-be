# Workspace revamp — initial integration

**Date:** 2027-01-01
**Task:** WS-00..05, partial implementation checkpoint
**Author:** Codex
**Spec refs:** docs/superpowers/specs/2026-12-31-workspace-consistency-design.md;
docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md

## What Changed

Integrated the existing workspace implementation at the owner's explicit request
to merge, commit and push. A follow-up clarified that only the workspace revamp
belongs in this integration. A managed worktree based on main isolates this commit
from the unfinished PDF merge and PDF changes in the original checkout.

The initial implementation includes scoped workspace tokens, compatible Button,
Card and Field contracts, shell/navigation presentation, PageLayout/PageHeader,
IconButton, native table/chart frames and caller-owned status badges. Existing
search, notifications, tabs, paging and toast portals adopt the shared patterns.
Dashboard/watchlist/profile and asset research use the initial reference layouts;
two original empty-state SVGs and an offline route/fixture harness are included.

Two new asset tests supplied an unsupported `exact` option to getByRole. Anchored
accessible-name expressions preserve exact matching and pass TypeScript. No PDF
export module, PDF script, PDF regression, PDF specification or generated report
is included in this integration. AssetAnalysisTab is unchanged from main.

## Why and Alternatives

The owner selected workspace-only integration while another task was editing PDF
files in the same checkout. Copying the complete working tree would mix the two
tasks. Applying only workspace changes against main preserves both tasks. The
original checkout, unresolved PDF merge state and local generated reports remain.
The owner explicitly requested direct integration; no new PR was opened.

## Verification

- In the isolated workspace-only checkout, `npm.cmd test -- --pool=vmThreads
  --maxWorkers=2`: **481 passed, 47 files**. Named coverage includes
  WorkspacePrimitives.test.tsx (busy/disabled buttons and associated help/errors),
  WorkspacePatterns.test.tsx (native table/chart context, paging, keyboard tabs,
  multiselect and toast portals), WorkspacePilot.test.tsx (watchlist focus and
  profile failed-save preservation), Dashboard.test.tsx (widget persistence), and
  AssetDetail.test.tsx (direct tabs, ticker/timeframe changes and provenance).
- In that checkout, `npm.cmd run lint` and `npm.cmd run build`: passed, including
  TypeScript. `node --test scripts/workspace-qa/fixtures.test.mjs`: **6 passed**;
  covers denied APIs/mutations, real role values, distinct zero/unknown/stale data,
  request clones, failed reads and dashboard account isolation.
- In that checkout, `python -m pytest tests/test_architecture_constraints.py
  tests/test_frontend_export_and_shell.py -q -p no:cacheprovider`: **45 passed**.
  Architecture tests, backend code and both backend test files are unchanged.
- The full hermetic backend suite in the original checkout before isolation:
  **3109 passed, 2 skipped, 46 deselected**. Its only changed backend test was the
  separate PDF export guard; the unchanged integration version was rerun above.
  `python -m ruff check src tests` passed; no backend source is part of this commit.
- In the isolated checkout, `node src/landing/check-public.mjs --screens`:
  **60 cases passed**, no browser errors, initial JavaScript **175,297 gzip bytes**
  against the existing 175,550-byte ceiling. Screenshots remain under
  `frontend/node_modules/.tmp/public-revamp/`.
- In that checkout, `node scripts/workspace-qa/check-workspace.mjs --baseline`:
  **390 layout cases and 54 state/denied/unknown-route cases**, **0 observations**.
  The report explicitly sets acceptanceClaim=false; this is baseline evidence,
  not completion of WS-11. Its 39 routes cover ID/EN at 360/390/768/1440/1920px.
  Report: `frontend/node_modules/.tmp/workspace-revamp/baseline/report.json`.
- `git diff --check` and `git diff --cached --check`: passed after removing one
  trailing space in the progress entry. Generated browser/PDF outputs stay local.

## Completion Boundaries

This is an initial integration of the available WS-00..05 implementation, not
completion of the twelve-task plan. The representative visual checkpoint and
contract freeze remain open, followed by WS-06..10 route-family migrations and
WS-11 final acceptance. The plan checkboxes are not marked complete merely from
unit tests or a baseline browser report.

## Security and Trading Boundaries

No backend, schema, migration, order path, risk setting, credential, exchange call
or deployment changed. Browser QA uses explicitly synthetic fixtures and blocks
off-origin traffic. Existing domain owners keep their data, mutations, auth and
financial meanings. No change to the analysis architecture guard was made.

## What Was Not Determined

Production behavior and performance, physical devices, other browser engines,
screen-reader use and the full WS-11 interaction/visual acceptance remain
unverified. No production deployment or funded action was performed. Baseline
layout observations do not close the remaining plan tasks.

## Follow-Ups

Continue the open tasks and representative visual review in the linked workspace
plan. These are existing implementation tasks; no new owner number is requested.

## Links

- Planning record: [2026-12-31-workspace-consistency-plan.md](2026-12-31-workspace-consistency-plan.md)
- [Progress](../../TASKS/PROGRESS.md)
- [Changelog](../CHANGELOG.md)
