# Visual Analysis PDF Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** Export a contextual visual research PDF with price/volume charts and recorded evidence graphics.

**Architecture:** Keep browser jsPDF rendering and add vector graphics through a focused report-visuals module. Load stored candles on export using the saved analysis timeframe; render reference levels from that same analysis payload. Maintain the current text renderer for complete evidence and the disclaimer.

**Tech Stack:** TypeScript, React Query, jsPDF, Vitest, Python/PyMuPDF for local visual verification.

**Spec:** docs/superpowers/specs/2026-12-31-analysis-pdf-charts-design.md

## Global Constraints

- Frontend-only rendering; no new application dependency or model execution.
- Raster artwork is limited to the project logo.
- Missing values are unavailable, never zero.
- Direction is categorical; no invented per-agent confidence or probability.
- Both strategy views and complete evidence/disclaimer remain selectable text.
- Preserve unrelated landing-page work in the original checkout.

## Task 1: Stored chart data and vector chart rendering

**Files:** Create frontend/src/export/analysisPdfVisuals.ts; modify frontend/src/export/analysisPdf.ts; extend frontend/src/components/__tests__/AnalysisPdf.test.ts.

**Interfaces:** ExportInput gains optional market data (status, bars, timeframe). The visual module consumes jsPDF, the input, content bounds and palette, and exposes measured drawing methods returning their ending vertical coordinate.

- [x] Add regression tests using real jsPDF that verify price/volume and recorded categorical evidence captions, invalid/gapped data, absence of invented scores and geometry.

```ts
expect(text).toContain("Price and volume");
expect(text).toContain("Recorded agent signals");
expect(text).not.toContain("NaN");
```

- [x] Run `npm.cmd test -- --pool=vmThreads src/components/__tests__/AnalysisPdf.test.ts` and observe the new assertions fail.
- [x] Implement chart normalization, vector candles/volume, non-overlapping numbered level labels and legends, source/time metadata, and calibration visuals.

```ts
const finite = (value: unknown) =>
  (typeof value === "number" || typeof value === "string" && value.trim() !== "") &&
  Number.isFinite(Number(value));
```

- [x] Integrate summary cards, atomic chart blocks and paginated evidence/strategy panels with existing text flow. Keep the original disclaimer renderer and repeated identity bands.
- [x] Re-run the focused PDF tests.

## Task 2: Export integration with stored analysis provenance

**Files:** Modify frontend/src/components/asset/AssetAnalysisTab.tsx; create frontend/src/export/analysisPdfData.ts and frontend/src/components/__tests__/AnalysisPdfData.test.ts.

**Interfaces:** `loadPdfMarketData(ticker: string, timeframe: string)` returns a labelled ready/unavailable result; it reads the existing candles endpoint only.

- [x] Write tests for successful stored bars, server errors, thrown requests and metadata mismatch.

```ts
expect(result.status).toBe("unavailable");
expect(post).not.toHaveBeenCalled();
```

- [x] Run the loader tests and observe the missing implementation failure.
- [x] Load market data only when export is requested. Select `result.timeframe`, ensure strategy matches the analysis result, and let the report describe unavailable chart data while preserving report export.
- [x] Run loader, asset analysis and PDF tests, then TypeScript, lint and the production build.

## Task 3: Visual verification and project handover

**Files:** Update docs/04-UX-UI/05-ANALYSIS-PDF-EXPORT.md, MEMORY/DECISIONS.md, MEMORY/records/2026-12-31-analysis-pdf-charts.md, MEMORY/MEMORY-INDEX.md, MEMORY/CHANGELOG.md and TASKS/PROGRESS.md. Generate labelled previews under output/pdf/.

- [x] Run the frontend hermetic suite and Python export/architecture guards.
- [x] Generate English/Indonesian populated, missing-data and long-content PDFs through the actual builder.
- [x] Render every PDF page with PyMuPDF, inspect contact sheets and full-size chart pages, and check text/graphics bounds. Fix every clipping/overlap before final output.
- [x] Record actual verification and limitations, update the spec and approved deviation decision, and commit only this feature's files on its isolated branch.

```powershell
npm.cmd test -- --pool=vmThreads --maxWorkers=2
npm.cmd run lint
npm.cmd run build
.venv/Scripts/python -m pytest tests/test_frontend_export_and_shell.py tests/test_architecture_constraints.py -q
```
