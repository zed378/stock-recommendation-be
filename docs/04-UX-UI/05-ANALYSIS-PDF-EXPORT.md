# AI Analysis PDF export

The browser builds a selectable-text A4 research report with jsPDF, loaded on demand.
The implementation is frontend/src/export/analysisPdf.ts. It uses the selected
Decision Lens report logo and the existing public-surface colour tokens.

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
and the disclaimer. The Python export guard permits only the report logo as an image.

A synthetic three-page preview is available in output/pdf/aidss-analysis-enterprise-demo.pdf.
The separate layout stress PDF contains synthetic content only. Neither is a real
asset analysis, forecast, recommendation or performance result.

See MEMORY/records/2026-12-31-analysis-pdf-enterprise.md for verification and limits.
