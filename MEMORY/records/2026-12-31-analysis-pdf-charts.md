# AI Analysis PDF - contextual charts and visual evidence

**Date:** 2026-12-31
**Task:** Owner-requested visual PDF export
**Author:** Codex
**Status:** Verified locally on feat/analysis-pdf-charts; not merged or deployed
**Spec refs:** docs/04-UX-UI/05-ANALYSIS-PDF-EXPORT.md; ADR-072;
docs/superpowers/specs/2026-12-31-analysis-pdf-charts-design.md

## What Changed

The research PDF opens with recommendation, confidence and horizon cards and a
native vector candlestick/volume chart. The chart includes numbered reference
levels from the exported recommendation, a source/date/timeframe caption and the
last observation time in WIB. Equal target/resistance prices have separate legend
keys. Levels outside the plotted range remain in the legend with an asterisk.
Target and stop methods remain in the text. No reference line is a forecast path.

Export loads up to 180 stored candles on demand using the saved analysis timeframe.
When available, the analysis price timestamp bounds the observations. Invalid OHLC
and ambiguous duplicate timestamps leave gaps; missing volume remains unavailable
and real zero volume is retained. Missing/error/mismatched data yields an explicit
panel without preventing export. The request has a ten-second timeout and does not
start analysis or forecasting. A strategy with a different analysis ID, label or
confidence is excluded with an explanation.

The recorded calibration components have percentage bars. Recorded agent directions
have a categorical bearish/neutral/bullish diagram with data sufficiency. Directions
are not converted to fabricated confidence or probabilities. Supporting/conflicting
factors, risks and bullish/bearish scenarios have visual panels which paginate
without truncating either side. Both strategy views and agent reports have identity
bands. Body text, source evidence, branding, page totals and the separate disclaimer
are retained. No application dependency, backend schema or trading path changed.

The original checkout's landing-page changes were preserved in place; implementation
used a native managed worktree based on main at 0eb2fd0. Its existing dependencies
were reused through a local node_modules junction.

## Verification

- npm.cmd test -- --pool=vmThreads --maxWorkers=2: **467 passed, 45 files**.
- npm.cmd run lint: passed. npm.cmd run build: passed, including TypeScript.
- .venv/Scripts/python -m pytest tests/test_frontend_export_and_shell.py
  tests/test_architecture_constraints.py -q -p no:cacheprovider: **45 passed**.
  The architecture test file is unchanged. The raster-content guard now examines
  all export modules, including the vector renderer.
- AnalysisPdf.test.ts exercises real jsPDF output, contextual price/volume and
  calibration captions, logo-only images, complete long opposing factors,
  unavailable values, single/flat/very small/very large prices, and existing
  typography, pagination, branding and disclaimer regressions. The new chart
  assertions failed before implementation.
- AnalysisPdfData.test.ts covers saved timeframe requests, outages, malformed and
  empty responses, invalid timeframes/numbers, future observation cutoffs,
  duplicate timestamps, missing/zero volume and exact categorical directions.
- AssetDetail.test.ts adds an export click test: the saved 1w analysis is exported
  while the screen's chart selector is 1d; a mismatched strategy is excluded,
  the download is called and no POST/model call occurs.
- The real production builder, loaded through Vite, generated four explicitly
  synthetic PDFs: English 6 pages, Indonesian 6 pages, long/gapped stress 18 pages,
  and unavailable-data 4 pages. PyMuPDF rendered all **34 pages** and checked text
  bounds and text overlap. Final geometry checks found no issues. Full-size
  English/Indonesian chart pages, the calibration page and the complete contact
  sheet were visually inspected for legibility, clipping and layout continuity.
- Visual review found and fixed a pre-existing title/ticker glyph overlap.
  The token-discipline regression caught direct white literals in the first
  renderer draft; the implementation now uses the existing brand palette.
- git diff --check: passed. No live API, exchange, credential or host action.

## Artifacts

Run node scripts/preview-analysis-pdf.mjs in frontend/ to regenerate the four
synthetic fixtures. The --output option can place results in another directory.
The local review output is in the original checkout's output/pdf/:

- aidss-analysis-visual-synthetic-en.pdf
- aidss-analysis-visual-synthetic-id.pdf
- aidss-analysis-visual-synthetic-stress.pdf
- aidss-analysis-visual-synthetic-unavailable.pdf
- aidss-analysis-visual-contact-sheet.png
- aidss-analysis-visual-review.json

All preview numbers and prose are artificial formatting fixtures and labelled as
synthetic. They are not real analysis or evidence of performance. The preview
generator and optional PyMuPDF review script are committed; generated review files
are local artifacts.

## What Was Not Determined

No production deployment, real-data browser download, physical print or PDF/UA
conformance check was performed. The download interaction was mocked in the UI
test; the real builder and rendered files were checked separately. Full Unicode
coverage is unchanged. Old analyses can lack candles within the current stored
180-bar window; charts do not claim an immutable original data archive. The report
keeps the existing interface-provided prose labels while new chart captions follow
the chosen export language. No standalone Kronos forecast is triggered or added.
