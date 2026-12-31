# AIDSS post-revamp browser baseline, 2026-12-31

**Scope:** [Revamp plan](../../docs/superpowers/plans/2026-12-30-aidss-revamp.md), Phases 0 and 9. Local working tree on `feat/rv-p9`, starting at `8db10cb`, including the dashboard and the price provenance follow-up. The screenshots and final measurements include the fixes from this pass. The starting build was already post-revamp. There are no pre-revamp measurements in this record.

## What changed and why

The first populated pass covered 172 visits and 5,746 keyboard stops. Local axe-core flagged 42 rule violations across 34 visits: empty table headers, unnamed selects, malformed definition lists, low contrast and scroll regions that a keyboard could not reach. DOM measurements found 69 small phone targets across 36 visits, 16 unnamed fields across 12 visits, four clipped strings and an h2 preceding the h1 on Stock picks in all four configurations. No page exceeded the viewport width. Testing individual actions and incomplete responses exposed additional failures, including lost focus and missing data displayed as zero.

Fixes are in `frontend/src/` and its existing test suites. They use the existing palette, shared controls and bilingual dictionaries. The dashboard persists through its existing API. Trader changes cover presentation, table access and missing-value formatting. No server, role, order, strategy, risk, credential-handling or dependency changes. No live actions or deployment.

## How to interpret the checks

- Installed the locked frontend packages with `npm ci --offline --no-audit --no-fund` (175 packages; npm blocked the `core-js@3.50.0` postinstall). Ran `npm run build` before browser testing. Used `npm.cmd` on Windows.
- Headless Google Chrome 159.0.8154.113, cached Playwright and local axe-core 4.13.0. Served `frontend/dist` on `127.0.0.1:5183`, with API paths proxied to a local mock on `127.0.0.1:5283`. Blocked off-origin requests and intercepted WebSockets. Used synthetic sessions, schema-based data and frontend fixtures. Mock data, browser scripts and diagnostic reports are outside git in `C:/Users/Zed/AppData/Local/Temp/opencode/p9/`.
- `App.tsx` supplied the routes. The 43 cases include signup, the default asset and each of its seven explicit tabs, the default admin page and all nine sections, all eight Trader URLs and an unmatched URL. Each ran at **390×844** and **1440×900** in Indonesian and English, with Asia/Jakarta time. The public pages used a signed-out session. The workspace used a synthetic admin; a separate viewer check covered restricted admin access.
- Compared populated, held request, empty, HTTP 500 and partial responses. Kept session and shell responses available so each destination could render. For dependent asset requests, released the prerequisite candles before holding the tab request. Separately held or failed the dashboard layout and individual widget requests. Some pages share requests or have no distinct state for a particular field. The counts below describe visits, not five unique UI designs per URL.
- Checked document width, local scrollers, text and control bounds, selected options, 44×44 CSS px mobile targets including clickable labels, headings, accessible names, visible focus, non-colour cues, console messages and exceptions. Walked the populated screens by Tab and compared focus order with the DOM. Used arrow keys, Enter, Space, Shift+Tab and Escape on interactive paths. Reviewed the Indonesian screenshot sheets, checked canvas text bounds and investigated text rectangles that intersected sticky controls or a popover.

## Final browser results

| Scenario | Visits | axe scans | axe violations | What the mock served |
|---|---:|---:|---:|---|
| Populated | 172 | 172 | 0 | Loaded examples, including a forecast and replies in both chats. |
| Loading | 172 | 172 | 0 | At least one held request per visit. |
| Empty | 172 | 172 | 0 | Empty lists and missing records, including 12 visits with no analysis. |
| HTTP 500 | 172 | 172 | 0 | A failed registration check on public pages or failed workspace reads and chat/forecast requests. |
| Partial | 172 | 172 | 0 | Incomplete values, legacy records and stale data where applicable. |
| **Total** | **860** | **860** | **0** | One result per URL, size, language and scenario. Targeted checks and reruns are excluded. |

- All 860 reports loaded `index-BJC3lNhB.js`. All 43 distinct JS and CSS files requested in these runs matched the final rebuild. The DOM checks found no document overflow, clipped text, intersecting text at initial render, unnamed fields, heading-order failures or undersized enabled phone targets in these reports. The largest observed CSS motion duration under Reduce was 0.01 ms. Populated visits included 88 visible tables and 12 visits with visible canvases.
- Reached **5,822 of 5,822** tab stops counted across populated pages, with visible focus. The only repeated positions were the native date input segments on Market overview in all four configurations. Checked horizontal scrolling separately with arrow keys.
- axe left contrast undecided for 1,276 nodes on 127 populated visits and 4,615 nodes on 451 state visits. For all **5,891** instances, resolved the selector, composited computed background and text colours, and checked the WCAG contrast ratio. The lowest computed ratio was **5.055:1**. Canvas labels required separate measurement.
- Populated pages logged no warnings, errors or exceptions. The state visits returned 552 intentional HTTP 500s and 20 expected no-analysis 404s, including retries. Chrome logged 572 matching resource errors. No unexpected application errors or warnings appeared.
- Repeated early captures after waiting for the dependent analysis and pair catalogue requests. All four empty Limits views showed no matching pairs. Empty asset views finished loading, with a single localized mode selector and Run button on the Analysis tab. Checked all 86 PNGs for dimensions, content, locale, corresponding URL and record entry.

## Dashboard and provenance

- **Layout:** Repeated keyboard moves kept focus on the moved widget. Hide and Show previously dropped focus when the row changed lists. Focus now follows the opposite action. Cancel and Escape return to the initiating control, including the second opener on an empty dashboard. Save and restore guard against concurrent edits. A failed restore previously gave no visible error; it now announces the failure. A failed save retains the draft and returns lost focus to the button, without moving it away from another control.
- **Persistence:** Saved Portfolio above Watchlist, reloaded and compared the order. Hid Watchlist and verified that no quote request ran. Hid every widget, saved and reloaded: only session, notification count and layout were requested under `/api`. Checked reset, cancel, default restore, layout load failure, failed PUT and retry. Persistence was in memory on the mock.
- **Isolation:** Loaded Watchlist, Portfolio and risk, Market overview, Alerts and Stock picks individually. Checked each destination link. Held and failed quotes, holdings, portfolio analysis, market overview, alerts and picks one at a time. Only the affected widget showed loading or the injected error. All six recovered on retry. Checked partial prices, an unpriced holding, short risk history, incomplete market breadth, missing alert metadata and missing pick prices.
- **Recorded prices:** On Dashboard and Monitoring, the alert used `QA-Quote` at `2026-12-30T07:45:00Z` (14:45 WIB) while the current quote was at 16:00 WIB. The settled decision used `QA-Entry` at `2026-11-09T08:30:00Z` (15:30 WIB), separate from its December 30 settlement. Compared the visible source and time with `<time datetime>` in both languages. Legacy rows showed unknown source, time and delay. These are fixture observations.

## Screen checks and screenshot inventory

**Folder:** `C:/Users/Zed/Documents/Project/aidss-baseline-2026-12-31/`. The 86 PNGs are populated Indonesian viewport captures. Filenames below are relative to that folder. Each row also describes what the targeted checks found, in addition to the checks above.

| URL | 390×844 | 1440×900 | Observation and disposition |
|---|---|---|---|
| `/` | `landing-id-390x844.png` | `landing-id-1440x900.png` | Checked registration availability, entry links, keyboard navigation and reduced motion. No local defect reproduced. |
| `/login` | `login-id-390x844.png` | `login-id-1440x900.png` | The canvas kept drawing after the OS motion preference changed. It now stops and resumes on change and removes its listener on unmount. |
| `/login?mode=signup` | `signup-id-390x844.png` | `signup-id-1440x900.png` | Checked account fields and the fallback when registration is closed or its status fails. Shares the canvas fix. |
| `/dashboard` | `dashboard-id-390x844.png` | `dashboard-id-1440x900.png` | Fixed the editor paths above, invalid metric lists and 40 px mover links. |
| `/watchlist` | `watchlist-id-390x844.png` | `watchlist-id-1440x900.png` | Checked groups, add dialog, keyboard containment and focus return. Shared dialog sizing and landmark fixes apply. |
| `/assets/BBCA` | `asset-id-390x844.png` | `asset-id-1440x900.png` | Checked default tab, arrow navigation through all seven URLs, End and timeframe selection. Added a non-colour selection cue. Missing import counts now read unavailable, while recorded zero stays zero. |
| `/assets/BBCA?tab=overview` | `asset-overview-id-390x844.png` | `asset-overview-id-1440x900.png` | Both canvas charts clipped edge labels and kept gliding with reduced motion. Fixed axis bounds, label contrast, motion, chart names and attribution hit areas. Underlined the selected translation. |
| `/assets/BBCA?tab=technical` | `asset-technical-id-390x844.png` | `asset-technical-id-1440x900.png` | Checked indicators, support/resistance, derived features and absent close/indicator values. No local defect reproduced. |
| `/assets/BBCA?tab=fundamental` | `asset-fundamental-id-390x844.png` | `asset-fundamental-id-1440x900.png` | Checked table layout, missing values and empty results. No local defect reproduced. |
| `/assets/BBCA?tab=analysis` | `asset-analysis-id-390x844.png` | `asset-analysis-id-1440x900.png` | Fixed definition-list markup, debate contrast and translation selection. The no-analysis response produced two selectors and two Run buttons, with an English label in Indonesian. Kept a single localized set. Checked expanded evidence and disagreement. |
| `/assets/BBCA?tab=forecast` | `asset-forecast-id-390x844.png` | `asset-forecast-id-1440x900.png` | Ran the mock forecast. Tab skipped the wide table. Added a named focusable region and checked horizontal arrow scrolling. |
| `/assets/BBCA?tab=news` | `asset-news-id-390x844.png` | `asset-news-id-1440x900.png` | Enlarged the article link target. Checked rows without a URL or summary. |
| `/assets/BBCA?tab=decisions` | `asset-decisions-id-390x844.png` | `asset-decisions-id-1440x900.png` | Checked recorded entry data, legacy rows, missing outcome figures and expanded reflections. Added a non-colour filter cue. |
| `/portfolio` | `portfolio-id-390x844.png` | `portfolio-id-1440x900.png` | Named the empty action header. Checked risk, correlation, unavailable reasons and a mock what-if result with deltas. |
| `/journal` | `journal-id-390x844.png` | `journal-id-1440x900.png` | Checked summary, optional ticker, form and empty history. No local defect reproduced. |
| `/picks` | `picks-id-390x844.png` | `picks-id-1440x900.png` | Market scan h2 preceded h1. Corrected order, selected horizon cue and criteria search name. Verified Escape returns to the filter. |
| `/market-overview` | `market-overview-id-390x844.png` | `market-overview-id-1440x900.png` | Fixed breadth list semantics. Checked partial totals, signed movement, sector rows and mover tab arrows. Repeat Tab stops were segments of the same native date input. |
| `/monitoring` | `monitoring-id-390x844.png` | `monitoring-id-1440x900.png` | Checked observations, alert details, recorded source/time and legacy unknowns. No local defect reproduced. |
| `/trader` | `trader-id-390x844.png` | `trader-id-1440x900.png` | Made positions, ledger and orders keyboard-scrollable and enlarged the approvals link. Across all eight Trader pages, stale panel opacity caused contrast failures. Removed the opacity and retained the stale/lost text. |
| `/trader/approvals` | `trader-approvals-id-390x844.png` | `trader-approvals-id-1440x900.png` | Checked paper origin, missing cost disclosure, reason and action focus. No approval or denial submitted. |
| `/trader/strategies` | `trader-strategies-id-390x844.png` | `trader-strategies-id-1440x900.png` | Checked comparison and single-strategy navigation, gates and unset thresholds. Fixed narrow navigation and keyboard access to comparison and backtest tables. |
| `/trader/signals` | `trader-signals-id-390x844.png` | `trader-signals-id-1440x900.png` | Checked worker and four subpanels. Partial four-hour stats printed `undefined` and `NaN pp`. Absent values now render as dashes; zero remains zero. Named and enabled scrolling on group, history, candidate, four-hour and receiver tables. |
| `/trader/limits` | `trader-limits-id-390x844.png` | `trader-limits-id-1440x900.png` | Checked limits, allowlist and group controls. Enlarged the small group deletion target. No values changed. |
| `/trader/parameters` | `trader-parameters-id-390x844.png` | `trader-parameters-id-1440x900.png` | Checked version, mode and parameter fields with stale and failed reads. No values changed. |
| `/trader/paper` | `trader-paper-id-390x844.png` | `trader-paper-id-1440x900.png` | Checked simulation labels, missing equity and position prices. Fixed keyboard access to positions. |
| `/trader/credentials` | `trader-credentials-id-390x844.png` | `trader-credentials-id-1440x900.png` | Checked labels, masked fields and status layout on fixture data only. No credentials entered or tested. |
| `/chat` | `chat-id-390x844.png` | `chat-id-1440x900.png` | A failed turn could keep loading. Errors now stay with their question. Fixed blank replies, cut-off prompt, text showing through sticky controls, input names, localized modes and pressed targets. |
| `/agenda` | `agenda-id-390x844.png` | `agenda-id-1440x900.png` | A long event title clipped at 390 px. Allowed wrapping, enlarged date windows, checkbox label and ticker targets, and made the selection explicit. |
| `/screens` | `screens-id-390x844.png` | `screens-id-1440x900.png` | Kept the heading on field load/error. Named rule, operator, value and range controls. Enlarged disclosure, result and removal targets. Saved-list errors now offer retry; an unknown match count no longer reads zero. Fixed `1 rules`. |
| `/market-chat` | `market-chat-id-390x844.png` | `market-chat-id-1440x900.png` | Retry previously cleared the message. It now resends the same question. Fixed blank replies, input naming and example/follow-up targets. |
| `/shared` | `shared-id-390x844.png` | `shared-id-1440x900.png` | Failed lists looked empty. Each list now exposes its own error and retry. Fixed clipped notes and small sharing controls. |
| `/profile` | `profile-id-390x844.png` | `profile-id-1440x900.png` | Clicking a group label could submit the first option. Used fieldsets and legends, added selected-state cues and exposed retry when screening questions fail. |
| `/admin` | `admin-id-390x844.png` | `admin-id-1440x900.png` | Checked default routing, viewer restriction and long attention data. Kept an h1 on the restricted page. |
| `/admin/overview` | `admin-overview-id-390x844.png` | `admin-overview-id-1440x900.png` | Fixed 24 px window targets, colour-only selection and `1 days`. Checked inventory, ingestion and spend. |
| `/admin/users` | `admin-users-id-390x844.png` | `admin-users-id-1440x900.png` | The mobile Delete button ended at x=412 in a scroller ending at x=357. Keyboard focus now scrolls the entire action into view. Fixed table headers, checkbox targets, suspension grouping, presets and singular day. Checked create dialog and bulk selection. |
| `/admin/news` | `admin-news-id-390x844.png` | `admin-news-id-1440x900.png` | Fixed targets and selected filter count contrast (4.429:1 before). After a delayed feed test the disabled opener lost focus. The result now returns focus to that button. |
| `/admin/issuers` | `admin-issuers-id-390x844.png` | `admin-issuers-id-1440x900.png` | Named the action header and enlarged the checkbox target. Checked the aliases dialog and Escape. |
| `/admin/queue` | `admin-queue-id-390x844.png` | `admin-queue-id-1440x900.png` | Named and enlarged the status selector and made the jobs table keyboard-scrollable. |
| `/admin/providers` | `admin-providers-id-390x844.png` | `admin-providers-id-1440x900.png` | A delayed result had no focusable button and lost the opener. Added Close and explicit focus return. Missing latency now differs from 0 ms. Enlarged checkbox and localized toast dismissal targets. |
| `/admin/settings` | `admin-settings-id-390x844.png` | `admin-settings-id-1440x900.png` | Checked registration, manual controls and saved schedules. No jobs triggered. |
| `/admin/budget` | `admin-budget-id-390x844.png` | `admin-budget-id-1440x900.png` | Checked spend and missing ceiling/utilisation. No local defect reproduced. |
| `/admin/audit` | `admin-audit-id-390x844.png` | `admin-audit-id-1440x900.png` | Named and enlarged the 26 px entity filter. Enabled keyboard scrolling of the audit table. |
| `/qa-unmatched` | `fallback-id-390x844.png` | `fallback-id-1440x900.png` | Verified the wildcard redirect and captured its destination, `/watchlist`. |

## Browser observations beyond the route scans

- Drawer, notifications and Ctrl+K search: checked keyboard opening, navigating results and Escape. The mobile drawer returned to its button. Closing the bell or dismissing search from that context returned to the bell. ArrowRight visited each asset tab and wrapped to Overview. End reached Decisions. Enter and Space toggled disclosure content.
- Five dialogs (watchlist, users, providers, news, issuers) across the four viewport/language pairs stayed within the viewport, kept Tab and Shift+Tab inside and returned focus on Escape. A separate 170 ms delay reproduced focus loss after provider and feed tests. Retested both with and without a measured latency. The original toast close target was 19×24 px and read “Dismiss” in Indonesian.
- A separate pass recorded 192 interaction results, including 124 further axe scans with no violations. It covered 20 dialog checks, 12 provenance comparisons, eight recoveries from chat failures and 22 arrow-key scrolling checks. The delayed provider and feed results were tested separately in 16 cases.
- Fourteen interaction reports flagged intersecting text after opening a popover, expanding details or running a simulation. Follow-up hit testing also covered strategy navigation and long chats. All 84 sampled intersections under a sticky header or chat controls allowed the underlying content to scroll into view. The other eight involved the opaque criteria popover, unread badge or search shortcut. Escape closed the popover and returned focus. No persistent obstruction reproduced after fixing the chat background. Local horizontal scrolling remains deliberate for wide data tables and tab strips.
- The admin users Delete action measured x=353–412 before the fix. On retest the entire button and its 2 px outline fit inside x=33–357. Removing the opacity on stale Trader content eliminated the contrast failures in a controlled comparison, including 35 flagged nodes on the four-hour panel. Textual stale and connection-loss warnings remain.
- Reduced motion: inspected computed animation and transition durations and start events. Checked the landing stack on scroll and the login canvas before and after toggling the preference. The login probe recorded zero further draws under Reduce and four on resume. Emulated touch swipes with zoom on both asset charts produced redraws with normal motion and none after release with Reduce, including after changing the preference during a glide.
- Canvas text measurements put `9400.00` 2.7 px above the edge, `9500.00` 0.6 px above it and `Sep` 3.7 px outside the left edge. The white-on-colour labels measured about 3.00:1 and 3.49:1. Constraining ticks and using existing tokens for line and label colours removed whole-pixel clipping and improved contrast. The remaining mobile `Sep` glyph bound was 0.2 px outside the canvas. No visible character loss reproduced at the tested scale.

## Tests

From `frontend/`, using the existing package scripts:

| Command | Result |
|---|---|
| `npm run typecheck` | Passed, `tsc -b --noEmit`. |
| `npm run lint` | Passed, `oxlint`. |
| `npm run test -- --pool=vmThreads --maxWorkers=2` | **396 passed in 40 files**, zero test failures. jsdom printed five `HTMLCanvasElement.getContext()` implementation notices. Canvas rendering and motion were checked in Chrome. |
| `npm run build` | Passed. TypeScript and Vite 8.2.0 built 412 modules. |
| `node src/landing/check-build.mjs` | Passed in both languages at ten widths from 320 to 1920 px, at 100% and 200% text size. Also checked keyboard use, print, registration paths, reduced motion and initial JS. |

The local landing check measured 10,202 gzip bytes of HTML, 12,674 gzip bytes of CSS and 168,196 bytes of preloaded fonts. The three LCP readings were 772, 160 and 160 ms at 390 px (median **160 ms**) and 176, 176 and 192 ms at 1440 px (median **176 ms**). All six CLS readings were zero. The slowest measured keyboard interaction was 96 ms in each language. These are local, intercepted Chrome runs.

Regression coverage includes `Dashboard.test.tsx`, `QaPhase9Fixes.test.tsx`, `MobileOverflowGuards.test.tsx`, `AssetDetail.test.tsx`, `Recommendation.test.tsx`, `KronosForecastPanel.test.tsx`, `tokens.test.tsx`, `MarketOverview.test.tsx`, `Portfolio.test.tsx`, `PortfolioBlock.test.tsx` and Trader `components.test.tsx`. Reproduced failures before the fixes where a component test could model the problem. Used Chrome for pixel bounds, real focus movement, canvas rendering and touch inertia.

## Bundle measurements

Summed Node `gzipSync` bytes per file, the same method as `frontend/src/landing/check-build.mjs`. Rounded Vite output is unsuitable for a byte limit. The initial JS changed by **+448 bytes** from the first local build. The margin is **305 bytes** under the 175,550-byte limit.

| Initial JavaScript | First post-revamp build | Final build | Gzip bytes, first → final |
|---|---|---|---:|
| Entry | `index-CnF2sC7l.js` | `index-BJC3lNhB.js` | 91,896 → 92,344 |
| Runtime | `rolldown-runtime-CbXtAM7H.js` | `rolldown-runtime-CbXtAM7H.js` | 368 → 368 |
| Vendor | `vendor-Bapi1hmI.js` | `vendor-Bapi1hmI.js` | 82,533 → 82,533 |
| **Total** | | | **174,797 → 175,245** |

Largest lazy chunks by compressed size, including the dashboard for comparison:

| File in `dist/static/` | Gzip bytes |
|---|---:|
| `jspdf.es.min-D_0kTDdG.js` | 128,678 |
| `charts-BfLdQ4qD.js` | 51,929 |
| `index.es-D3RtFdce.js` | 48,544 |
| `html2canvas-ydWbLPCJ.js` | 46,563 |
| `CronPicker-BKoHDmyt.js` | 32,390 |
| `AssetDetail-DV1oQVeK.js` | 18,892 |
| `Admin-CSNlzekP.js` | 13,346 |
| `purify.es-BlKBIatO.js` | 10,484 |
| `TraderStrategies-CivLC54W.js` | 10,078 |
| `Layout-C3SGstjr.js` | 9,522 |
| `TraderSignals-DW_km42f.js` | 6,504 |
| `Dashboard-Ccgpe14Z.js` | 6,350 |

## What Was Not Determined

- TradingView's two generated attribution SVGs repeat the IDs `tv-attr-logo` and `a` on the default asset and Overview. The clip paths match; both links remained visible, keyboard reachable and 44×44 px on mobile. Left library-generated IDs alone because no functional failure was demonstrated. Recheck on chart library updates.
- The admin overview renders attention objects as JSON. A long synthetic identifier wrapped without overflow. The display format was left unchanged because changing it would be a design decision.
- Automated checks and computed-colour sampling cannot establish WCAG conformance or how a screen reader announces the pages. No physical phone, screen reader, other browser engine, production network or real backend was exercised. Long text, imported prices, historical outcomes, stale status and provider results were synthetic. No real WebSocket events, AI or Kronos output, exchange, VM, nginx configuration, production persistence or deployment was tested. No backend or exchange test suite was run.
- The [earlier browser QA](2026-12-31-aidss-browser-qa.md) and [price provenance record](2026-12-31-aidss-price-provenance.md) describe different snapshots. The 305-byte margin warrants measuring the next change to shared code or dictionaries.
