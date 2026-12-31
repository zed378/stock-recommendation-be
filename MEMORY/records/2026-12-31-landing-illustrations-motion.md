# Landing SVG illustrations and motion

**Date:** 2026-12-31. **Branch:** `feat/landing-motion-illustration`. **Status:** merged into `main` at the owner's request; verified locally; not deployed.

## Request and scope

The owner requested a less sparse landing page, interactive and dynamic illustrations, microinteractions, and reveal/entrance animation, using the unslop skill. Follow-ups requested SVG artwork, free commercial use for any third-party images, and an illustration for each landing section/component where possible. The existing public-page implementation was already merged; no Trader dependency or owner-set financial number is involved.

Specification: `docs/superpowers/briefs/codex-brief.md`, especially section 4.5 (motion), together with the owner's explicit follow-ups. The established forest/ivory palette, typefaces, content order, product boundary and labelled illustrative data remain the visual foundation.

## Unslop audit and direction

- Hero: a large static text note carried almost all the visual weight. Added a research-lens illustration tied to selectable evidence.
- Main sections: editorial text and rules lacked contextual visual explanations. Added a distinct original SVG diagram to each main section.
- Motion: only a small initial hero entrance existed. Added one-time viewport entrances and small, consistent feedback on controls, navigation and diagrams.
- Feedback: evidence in the hero was read-only. Added keyboard-operable, described buttons and a persistent selected state linked to the illustration.

**Product:** structured IDX investment research for investors.
**Character:** calm, exact, responsive.
**World:** a research desk, financial notes and optical instruments.
**Moments:** a lens combining the evidence, followed by contextual diagrams for each research topic.
**Signature:** the Decision Lens and a visible trail from source material to the research note.

The owner explicitly requested section illustrations; this takes precedence over the skill's general preference for one or two visuals. Existing spacing, colours, icons, copy, typography and section order were retained except for the additions and their local spacing. No generated photograph or third-party stock image was used. Unslop methodology credit: Damir Sokolovsky, [@heydamir](https://x.com/heydamir), CC BY 4.0.

## Implementation

- Nine original standalone SVG assets in `frontend/public/illustrations/`: research lens, preview, issuer research, workflow, interpretation comparison, portfolio ledger, evidence scale, execution boundary and open research notebook. No external references, fonts, raster images or scripts.
- The hero's supporting/against/coverage buttons update the selected evidence and inherited SVG properties. Descriptions and illustrative-data labels remain visible.
- `SectionIllustration` renders decorative diagrams through external SVG use references. HTML wrappers carry motion; adjacent text conveys the content.
- `useLandingReveal` uses one IntersectionObserver, reveals each group once, unobserves completed targets and cleans up on unmount. Keyboard focus exposes its group immediately. Unsupported APIs leave content visible.
- Motion uses the existing public durations/easing, opacity and transforms; no scroll listener, animation dependency, live-looking looping status or layout-property animation was added. Changing to reduced motion reveals all pending groups. Printing and no-JavaScript prerender remain readable.
- Removed 19 obsolete landing translation keys in each language after checking direct and templated consumers. This preserves the existing initial JavaScript budget.
- Extended the offline production browser harness to exercise the lens, one-time reveals, keyboard focus, reduced motion, no-JavaScript rendering and section screenshots. Enter-key dispatch includes its native text so the harness exercises native button activation.

## Validation

- `npm.cmd run lint`: passed.
- `npm.cmd test -- --pool=vmThreads --maxWorkers=2`: 44 files, 448 tests passed. Includes both-language hero keyboard selection, viewport reveal/unobserve, focus exposure, dynamic reduced motion and illustration presence in every main section in `Landing.test.tsx`, plus all existing frontend suites.
- `npm.cmd run build`: TypeScript and production build passed; Indonesian prerender retained.
- `node src/landing/check-public.mjs --screens --scenes`: 60 layout cases across ID/EN and 360, 390, 430, 768, 1366, 1440 and 1920px; no browser errors or unexpected external requests. Also covers the existing auth guards, labelled demo and branded PDF. Final initial JavaScript is 174,875 gzip bytes, below the unchanged 175,550-byte limit.
- `.venv/Scripts/python -m pytest tests/test_architecture_constraints.py -q`: 35 passed; the guard file was not edited.
- `.venv/Scripts/python -m ruff check src tests`: passed.
- `git diff --check`: passed.

Screenshots are local ignored artifacts under `frontend/node_modules/.tmp/public-revamp/`, including the baseline, the updated hero, all seven lower editorial sections at 390/1440px, selected evidence and a revealed workflow. Desktop research and mobile analysis were visually inspected.

The in-app Browser tool failed during setup with `codex/sandbox-state-meta: missing field sandboxPolicy`. Validation used the repository-mandated offline Chrome harness, which serves all requests from the build or synthetic fixtures. No live exchange, real account or market-data request was made.

## Integration

The owner subsequently requested merge into `main` and push. Frontend lint, all
448 frontend tests, the production build and the 35 architecture guards were
rerun before integration. Unrelated untracked PDF outputs and `tmp/` are excluded
from this commit. No host deployment was requested.
Feature commit `83424a7` was merged without conflicts. The merged tree was checked
with the full frontend suite and offline production browser harness before push.

## What Was Not Determined

- No deployment, real-device test, screen-reader session, cross-browser run or field-performance measurement.
- The full Python backend suite was not rerun for this frontend-only change; architecture guards and Python lint passed.
- Third-party image licence verification was unnecessary: all new illustrations were authored directly for this repository, with no third-party image assets.
