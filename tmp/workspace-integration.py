"""Prepare only the workspace revamp in the managed integration worktree."""
import json
from pathlib import Path
import shutil
import subprocess
import sys

SOURCE = Path(__file__).resolve().parents[1]
TARGET = Path(r"C:/Users/Zed/.codex/worktrees/df23/stock-recommendation")
RECORD = "2027-01-01-workspace-integration.md"


def git(*args, cwd=SOURCE):
    return subprocess.run(["git", *args], cwd=cwd, check=True, capture_output=True).stdout


def write(relative, text):
    path = TARGET / relative
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")


def insert_after(relative, anchor, addition):
    text = (TARGET / relative).read_text(encoding="utf-8")
    assert text.count(anchor) == 1, relative
    write(relative, text.replace(anchor, anchor + addition, 1))


def prepare():
    assert not git("status", "--porcelain", cwd=TARGET), "Integration checkout must be clean"
    git("switch", "-c", "feat/workspace-consistency-integration", cwd=TARGET)
    excluded = {
        "frontend/src/components/__tests__/AnalysisPdf.test.ts",
        "frontend/src/components/asset/AssetAnalysisTab.tsx",
    }
    tracked = [p for p in git("diff", "--name-only", "--", "frontend/src").decode().splitlines()
               if p not in excluded and not p.startswith("frontend/src/export/")]
    assert tracked and all("Pdf" not in p for p in tracked)
    patch = SOURCE / "tmp/workspace-only.patch"
    patch.write_bytes(git("diff", "--binary", "--full-index", "--", *tracked))
    applied = subprocess.run(["git", "apply", "--3way", "--index", str(patch)], cwd=TARGET, capture_output=True, text=True)
    print(applied.stdout, applied.stderr)
    if applied.returncode:
        raise SystemExit(applied.returncode)
    prefixes = ("frontend/scripts/workspace-qa/", "frontend/public/illustrations/workspace/",
                "frontend/src/components/workspace/", "frontend/src/design-system/workspace/")
    exact = {"docs/04-UX-UI/05-WORKSPACE-COMPONENT-CATALOG.md",
             "frontend/src/components/__tests__/WorkspacePatterns.test.tsx",
             "frontend/src/components/__tests__/WorkspacePrimitives.test.tsx",
             "frontend/src/components/asset/workspace-research.css",
             "frontend/src/pages/__tests__/WorkspacePilot.test.tsx",
             "frontend/src/pages/pilot.css"}
    untracked = git("ls-files", "--others", "--exclude-standard").decode().splitlines()
    copied = [p for p in untracked if p in exact or p.startswith(prefixes)]
    copied += ["docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md",
               "docs/superpowers/specs/2026-12-31-workspace-consistency-design.md",
               "MEMORY/records/2026-12-31-workspace-consistency-plan.md"]
    for relative in copied:
        destination = TARGET / relative
        destination.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(SOURCE / relative, destination)
    (SOURCE / "tmp/workspace-integration-manifest.json").write_text(
        json.dumps({"tracked": tracked, "copied": copied}, indent=2), encoding="utf-8")
    insert_after("MEMORY/MEMORY-INDEX.md", "One line per record, newest first. Add new entries at the top.\n",
                 f"\n- [Workspace revamp integration (2027-01-01)](records/{RECORD}): scoped foundation, shell, interaction patterns and representative pages; workspace-only integration; final route-family migration remains open.\n"
                 "- [Workspace consistency plan (2026-12-31)](records/2026-12-31-workspace-consistency-plan.md): approved initial implementation direction for all signed-in routes; public/auth pages excluded.\n")
    insert_after("MEMORY/CHANGELOG.md", "## 2026-12-31\n",
                 f"\n- Workspace revamp integrated 2027-01-01: scoped controls, shell and shared frames, dashboard/watchlist/profile pilots and asset research presentation. Further route families and final visual acceptance remain open. [Record](records/{RECORD}). Not deployed.\n")
    insert_after("TASKS/PROGRESS.md", "## What Exists Today\n",
                 "\n### Workspace consistency revamp (2027-01-01, initial integration; not deployed)\n\n"
                 "Scoped tokens and compatible primitives, workspace shell, table/chart/status frames,\n"
                 "dashboard/watchlist/profile pilots, asset research presentation and an offline\n"
                 "39-route browser harness are implemented. This is partial delivery of WS-00..05;\n"
                 "the representative visual checkpoint, remaining route families (WS-06..10) and\n"
                 "final acceptance (WS-11) remain open. The owner requested workspace-only merge,\n"
                 "commit and push on 2027-01-01; separate PDF work is excluded.\n"
                 f"[Record](../MEMORY/records/{RECORD}) · \n"
                 "[Plan](../docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md).\n")
    plan = "docs/superpowers/plans/2026-12-31-workspace-consistency-revamp.md"
    text = (TARGET / plan).read_text(encoding="utf-8")
    text = text.replace("**Status:** implementation authorised by the owner on 2026-12-31; WS-00 in progress.",
                        "**Status:** initial workspace implementation integrated on 2027-01-01 at the owner's request.\nWS-00..05 are partially delivered; the visual checkpoint and WS-06..11 remain open.", 1)
    write(plan, text)
    write("MEMORY/records/" + RECORD, "# Workspace revamp integration\n\nVerification is in progress; this draft is not a completion claim.\n")
    print(json.dumps({"target": str(TARGET), "tracked_files": len(tracked), "copied_files": len(copied)}))


def setup():
    destination = TARGET / "frontend/node_modules"
    assert not destination.exists(), "Dependencies already linked"
    subprocess.run(["cmd", "/c", "mklink", "/J", str(destination),
                    str(SOURCE / "frontend/node_modules")], check=True)
    print("Linked existing frontend dependencies; no package installation")


def finalize():
    write("MEMORY/records/" + RECORD, """# Workspace revamp — initial integration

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
- Browser reports and final diff checks are recorded below after completion.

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
""")
    progress = "TASKS/PROGRESS.md"
    write(progress, (TARGET / progress).read_text(encoding="utf-8").replace(") · \n", ") ·\n"))
    changelog = "MEMORY/CHANGELOG.md"
    text = (TARGET / changelog).read_text(encoding="utf-8")
    text = text.replace("## 2026-12-31\n\n- Workspace revamp integrated", "## 2027-01-01\n\n- Workspace revamp integrated", 1)
    text = text.replace(f"[Record](records/{RECORD}). Not deployed.\n",
                        f"[Record](records/{RECORD}). Not deployed.\n\n## 2026-12-31\n", 1)
    write(changelog, text)
    catalog = "docs/04-UX-UI/05-WORKSPACE-COMPONENT-CATALOG.md"
    text = (TARGET / catalog).read_text(encoding="utf-8")
    text = text.replace("**Status:** WS-00 source inventory; shared contracts below are proposed.",
                        "**Status:** WS-00 source inventory and initial WS-01..05 implementation; contract freeze and final acceptance pending.", 1)
    text = text.replace("It does not describe the proposed components as implemented. WS-03 establishes the\ncommon patterns; WS-05 freezes their values and interfaces after the reference-page\nreview; WS-11 checks the completed migration.",
                        "The initial integration implements the shared components and representative pages;\nthe baseline observations below describe their pre-migration consumers. WS-05 still\nrequires the reference-page review and contract freeze; WS-11 checks the completed migration.", 1)
    text = text.replace("**The current rendered audit is pending.**",
                        "**The integration browser baseline is recorded in MEMORY/records/2027-01-01-workspace-integration.md; final rendered acceptance remains open.**", 1)
    text = text.replace("## Current source inventory", "## Pre-migration source inventory", 1)
    write(catalog, text)
    print("Integration record and partial-delivery status updated")


def evidence():
    report = json.loads((TARGET / "frontend/node_modules/.tmp/workspace-revamp/baseline/report.json").read_text(encoding="utf-8"))
    assert report["measuredLayoutCases"] == 390
    assert report["additionalStateAndDeniedCases"] == 54
    assert report["defectCount"] == 0
    assert report["acceptanceClaim"] is False
    relative = "MEMORY/records/" + RECORD
    text = (TARGET / relative).read_text(encoding="utf-8")
    old = "- Browser reports and final diff checks are recorded below after completion."
    assert old in text
    text = text.replace(old, """- In the isolated checkout, `node src/landing/check-public.mjs --screens`:
  **60 cases passed**, no browser errors, initial JavaScript **175,297 gzip bytes**
  against the existing 175,550-byte ceiling. Screenshots remain under
  `frontend/node_modules/.tmp/public-revamp/`.
- In that checkout, `node scripts/workspace-qa/check-workspace.mjs --baseline`:
  **390 layout cases and 54 state/denied/unknown-route cases**, **0 observations**.
  The report explicitly sets acceptanceClaim=false; this is baseline evidence,
  not completion of WS-11. Its 39 routes cover ID/EN at 360/390/768/1440/1920px.
  Report: `frontend/node_modules/.tmp/workspace-revamp/baseline/report.json`.
- `git diff --check` and `git diff --cached --check`: passed after removing one
  trailing space in the progress entry. Generated browser/PDF outputs stay local.""", 1)
    write(relative, text)
    print("Recorded final browser and scope evidence")


if __name__ == "__main__":
    if sys.argv[1:] == ["prepare"]:
        prepare()
    elif sys.argv[1:] == ["setup"]:
        setup()
    elif sys.argv[1:] == ["finalize"]:
        finalize()
    elif sys.argv[1:] == ["evidence"]:
        evidence()
    else:
        raise SystemExit("Supported actions: prepare, setup, finalize, evidence")
