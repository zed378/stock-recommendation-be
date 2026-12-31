# AI Analysis PDF export

The browser builds a selectable-text A4 research report with jsPDF, loaded on demand.
The implementation is frontend/src/export/analysisPdf.ts. It uses the selected
Decision Lens report logo and the existing public-surface colour tokens.

The default Export PDF action uses the visual layout approved in
output/pdf/aidss-analysis-visual-synthetic-en.pdf and
output/pdf/aidss-analysis-visual-synthetic-id.pdf. These files establish presentation
only. Export uses the selected stored analysis and retains its complete detail; it
does not use the synthetic fixture values or generate a shorter version. Summary
cards and diagrams accompany the complete report.

Recommendation reasoning, target/stop prices and methods, every supporting,
conflicting and risk factor, both strategy rationales with every condition,
invalidation and reference level, all previously exported agent prose fields and
the disclaimer remain in full. Long content continues onto additional pages; no
word, factor, agent or page count limit is applied to those details.
Stored agent details also include bull/bear arguments and counterpoints, news
themes/events, technical and fundamental commentary, trader invalidations, research
plans, portfolio rationale and risk evaluations. These are printed directly from
the stored payload, alongside each agent's original summary, without generating
new prose.

## Document layout

- Every page has the AIDSS logo, project descriptor, report type, ticker and timeframe
  in its header. English and Indonesian report-type captions follow the export language.
- Every footer repeats the logo/project name, export timestamp, ticker/timeframe and
  current page/total pages. Long repeating metadata is shortened to fit; the main
  document preserves the full ticker and export timestamp.
- The first page has a clear title and a two-column generation/timeframe panel.
  Main sections are numbered, with restrained dividers and forest/ivory accents.
- Body text stays inside the printable column and reserved identity bands. Long
  paragraphs, list continuations and unbroken URLs wrap instead of crossing margins.
- Section and agent headings remain with their opening content. Paragraph starts and
  final two-line groups are kept together when space permits.
- The disclaimer is mandatory and starts on a separate branded page. It is written
  as selectable text, as are the recommendation, both strategy views and agent prose.
  Raster artwork is limited to the project logo.

## Contextual charts and evidence panels (ADR-072)

The opening page pairs recommendation/confidence/horizon cards with a native vector
candlestick chart and volume histogram. Support, resistance, target and suggested
stop values come from the exported recommendation. Their numbered legend stays
readable even when two levels share a price. Levels outside the plotted price range
are listed with an asterisk; they do not flatten the observed candles or become
forward price paths. Target and stop methods remain in the selectable report text.

On export, the browser reads up to 180 stored candles using the saved analysis's
timeframe, not the independent timeframe selector. When the analysis records a price
timestamp, later observations are excluded. Each chart names its source, timeframe,
date range and final observed timestamp in WIB. Invalid OHLC values and ambiguous
duplicate timestamps leave empty slots. Missing volume is omitted, while an actual
zero volume is retained. No price is interpolated or fabricated. An unavailable,
empty or mismatched series produces an explanatory panel and the rest of the report
still exports. The stored-data request has a ten-second timeout.

Recorded coverage, agreement and evidence-balance components are shown as percentage
bars only for finite numeric fractions in [0, 1]. The confidence-basis signals are
shown on a bearish/neutral/bullish axis with their recorded data sufficiency. Their
directions are categories, not estimated confidence or return probabilities. Missing
components/directions stay unavailable. Long signal lists continue across pages.

Supporting and conflicting factors appear in paired panels, followed by risk and
bullish/bearish scenario panels. Long columns continue without discarding evidence.
Both position strategies and agent reports have distinct identity bands. A strategy
whose analysis ID/label/confidence does not match the exported recommendation is
excluded with an explicit explanation. All prose and the separate disclaimer remain
selectable. Charts use paths and text, so no raster report content or new chart
dependency is required. English and Indonesian chart captions follow the export
language. Model generation is never started by export.

## Text encoding

The PDF core font supports the Latin text used by the English/Indonesian UI. Common
financial comparison, arrow and mathematical symbols are converted to equivalent
text before measuring or writing: for example, greater-than-or-equal becomes >=,
less-than-or-equal becomes <= and a right arrow becomes ->. This avoids the core-font
encoding fault that previously expanded lines and made them run beyond the page.
This is not a claim of complete Unicode or arbitrary writing-system coverage.

## Verification

AnalysisPdf.test.ts generates real jsPDF documents while checking geometry, repeated
branding, page totals, financial-symbol handling, long metadata, section continuity
and the disclaimer. The Python export guard permits only the report logo as an image
across all export modules, including the vector renderer. The data and UI tests cover
the saved timeframe, cutoff, invalid observations, unavailable requests and strategy
identity mismatch.

A synthetic three-page preview is available in output/pdf/aidss-analysis-enterprise-demo.pdf.
The separate layout stress PDF contains synthetic content only. Neither is a real
asset analysis, forecast, recommendation or performance result.

See MEMORY/records/2026-12-31-analysis-pdf-enterprise.md for verification and limits.

Run node scripts/preview-analysis-pdf.mjs from frontend/ to regenerate four
explicitly synthetic reports (English, Indonesian, missing data and layout stress)
under output/pdf/. Pass --output <directory> to choose a different output folder.
The real production builder draws these fixtures; no API or model call is made.
With the optional local PyMuPDF package, run Python on
frontend/scripts/review-analysis-pdf.py from the repository root to render every
page and check bounds/overlap. Its --output option selects the fixture directory.
See MEMORY/records/2026-12-31-analysis-pdf-charts.md for the visual report verification.

To review existing stored data without model or network calls, pass an authorized
snapshot containing `analysis`, `strategy` and `candles` (the existing API response
shapes) to `node scripts/render-stored-analysis-pdf.mjs <snapshot.json> <output-dir>`
from frontend/. The script uses the same default builder and existing translation
labels, keeps matching strategies only, writes both languages and records analysis
identity and timestamps separately. Missing stored translations retain the original
prose; the script never calls a translation provider. Keep raw snapshots local.

The 2027-01-01 owner-authorized review used the BBCA analysis generated on
2026-12-31 at 09:07 WIB, timeframe 1w, with 15 agents and 79 stored candles.
The complete reports are output/pdf/BBCA-analysis-id.pdf (21 pages) and
output/pdf/BBCA-analysis-en.pdf (20 pages). All 41 pages passed printable-bound
and overlap checks. A word inventory found no missing source words across 231
printed prose fields/list items per language. These are historical stored findings,
not fresh market analysis.

The renderer review also accepts `--pattern BBCA-analysis-*.pdf --prefix BBCA-analysis`
to inspect these reports. See MEMORY/records/2027-01-01-analysis-pdf-default.md for
integration verification and limitations.
