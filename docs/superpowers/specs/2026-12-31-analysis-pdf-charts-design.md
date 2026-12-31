# Visual analysis PDF

Approved by the owner on 2026-12-31 after reviewing the short design in chat.

## Intent

Make the exported AI Analysis report visually informative instead of a sequence of
text paragraphs. Preserve complete evidence and the existing AIDSS print identity.

## Design

- Lead with recommendation, confidence and horizon cards.
- Draw an A4-sized vector candlestick chart, volume histogram and horizontal
  support/resistance/target/stop levels from stored data. Each chart names its
  timeframe, source and observed timestamp; levels retain their methods.
- Visualize the recorded calibration signals as bearish/neutral/bullish positions
  and show their sufficiency. These categorical directions are not probabilities.
  Visualize recorded calibration components only when valid values exist.
- Use paired supporting/conflicting evidence panels, a separate risk panel, and
  visually distinct holding/not-holding strategy blocks. Keep all report prose.
- Retain repeated branding, page totals, selectable text, language selection and
  the mandatory disclaimer on its own page.
- Missing, invalid, mismatched or unavailable chart data produces an explicit
  explanation. Never synthesize market bars, replace missing values with zero or
  generate new analysis/forecasts during export.

## Approaches

Chosen: native jsPDF vector drawing. It prints sharply, keeps captions selectable,
preserves the existing logo-only raster restriction and adds no dependency.
Screen capture was considered: quicker, but screen dimensions and raster quality
make it unsuitable for a consistent A4 report.

## Boundaries and verification

Frontend-only browser rendering, with the existing authenticated stored-data APIs.
No trading, recommendation, model, database or live exchange changes. Use the
analysis result timeframe, not a separately selected chart timeframe. Tests cover
valid/invalid bars, gaps, categorical signals, missing evidence, complete prose and
pagination. Generate labelled synthetic PDFs with the real builder, render every
page and inspect for clipping, overlaps and readable charts before delivery.
