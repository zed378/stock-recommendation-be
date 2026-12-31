# AI Analysis PDF — corporate layout and global smooth scrolling

**Date:** 2026-12-31
**Task:** Owner-requested analysis PDF repair, enterprise branding and global smooth scroll
**Author:** Codex
**Status:** Verified locally; integrated into `main` with the public revamp; not deployed
**Spec refs:** docs/04-UX-UI/05-ANALYSIS-PDF-EXPORT.md

## What Changed

The AI Analysis PDF generator now draws Decision Lens/AIDSS headers and footers on
every page, with the report type, ticker/timeframe, export timestamp and page totals.
The first page has a title hierarchy and a generation/timeframe panel. Sections are
numbered and use the existing public brand palette, read from tokens.css rather than
introducing hardcoded colours into the application. The existing report-logo PNG
integration was reused.

The renderer reserves separate header, content and footer bands, wraps long source
URLs and metadata, uses hanging bullet indentation, and keeps headings with their
opening content. Paragraph starts and final two-line groups are kept together where
possible. The disclaimer now starts on its own branded page, matching the intent of
the existing source comment. Recommendation, both strategy views and agent prose
remain selectable text; only logo artwork uses an image. Agent reasoning, signals and
supporting factors are included alongside the existing printable prose fields.

Common financial symbols are normalized before line measurement. A synthetic PDF
reproduced the old core-font fault: comparisons/arrows caused incorrectly encoded,
widely spaced text running past the right edge. The updated renderer writes readable
equivalents such as >=, <= and ->. A small optical gutter accounts for differences
between jsPDF core-font measurements and the actual glyph bounds in PDF readers.

The owner's additional request for global smooth scroll is implemented in index.css
for the document and nested containers. The existing prefers-reduced-motion override
still forces automatic scrolling for users requesting less motion.

## Verification

- npm.cmd test -- --pool=vmThreads --maxWorkers=2: **444 passed, 44 files**.
- npm.cmd run build: passed, including TypeScript and Vite production output.
- npm.cmd run lint: passed.
- .venv/Scripts/python -m pytest tests/test_frontend_export_and_shell.py
  tests/test_architecture_constraints.py -q: **45 passed**. The architecture test
  file was not changed. The export guard permits images only for reportLogo.
- New AnalysisPdf.test.ts cases exercise real PDF generation:
  - repeats the project logo in the header and footer of every page;
  - normalizes unsupported financial symbols before measuring and writing text;
  - keeps long paragraphs, source URLs and metadata inside the printable width;
  - reserves header and footer bands on continuation pages;
  - starts the disclaimer on a separate branded page;
  - keeps each agent heading with the start of its evidence;
  - keeps the strategy section title with its first guidance group;
  - emits a real text PDF, including the unchanged disclaimer and zero confidence.
- Failing regression cases were observed before their corresponding fixes.
- The actual builder generated a 9-page synthetic stress PDF and a 3-page synthetic
  demonstration through Vite. PyMuPDF rendered all 12 pages and checked their glyph
  bounds, two logo placements per page, page totals and extracted-text encoding.
  No text crossed the printable column or footer boundary. The contact sheets and
  full-size demonstration pages were visually inspected without clipping/overlap.
  Geometry results are saved in output/pdf/aidss-analysis-enterprise-review.json.
- PyMuPDF was installed only in the local development virtualenv for rendering.
  No application dependency or server-side PDF rendering service was added.

## Scope and Safety

No live market/exchange calls, trading code, risk limits, order paths, credentials,
database schema or recommendation rules were changed. All preview content is marked
synthetic; it is not presented as real analysis. The frontend revamp and branding work
already present in the shared worktree was preserved.

## What Was Not Determined

The browser's interactive download click and physical print output were not tested.
The actual PDF builder, generated files, production build and hermetic suites were
tested locally. Complete Unicode/writing-system support, PDF/UA accessibility
conformance and production deployment are not claimed. Smooth scrolling was checked
in source/build with its reduced-motion override; it was not measured in a browser.

## Artifacts

- output/pdf/aidss-analysis-enterprise-demo.pdf — three-page synthetic preview
- output/pdf/aidss-analysis-enterprise-preview.png — first-page visual preview
- output/pdf/aidss-analysis-layout-stress.pdf — nine-page synthetic stress case
- output/pdf/aidss-analysis-enterprise-review.json — per-page geometry checks
