# Public landing page

`npm run build` renders the Indonesian home page into `dist/index.html`. Its text and section links work without JavaScript. React hydrates that version at `/`. Other routes and English readers start with client rendering. The footer identifies the build by the entry chunk hash. Vite adds content hashes to font URLs so nginx can cache each version for a year.

The owner chose `noindex`. Keep `robots.txt` crawlable so crawlers can read the directive in the HTML. There is no sitemap. The exact nginx location for `/sitemap.xml` returns 404 before the application fallback.

## Reading and interaction

The landing page follows the annotated research note in sections 5–7 of `docs/superpowers/plans/2026-12-30-landing-revamp.md`. Newsreader Display sets the headings, and Inter sets the evidence and controls. The sample and limits use paper for close reading. The ink sections carry the diagram, explanation and actions. Keep the 15 palette tokens and the logo unchanged.

The issuer is fictional. The example puts the missing financial report under risk and explains why it has no price levels or analysis trace. Each of the six notes is a button. Its short label names the button, its rule provides the accessible description, and a status message announces the selected field. The highlight stays until the reader clears it or selects another note. On narrow screens each note sits below its field.

The skip link appears at full contrast on focus. The logo returns focus to the start of the main content. The menu button keeps the same width when it opens, and Escape returns focus to it. Container queries account for enlarged text when deciding whether there is room for columns or the expanded navigation.

The five drawings follow the analysis in order. The current step has a heavier number and `aria-current="step"`. Only the limits heading fades in. The hero responds to scrolling and fine pointers while motion is allowed. Changing the preference cancels pending motion and restores the resting diagram without a reload.

## Reviewing the copy

Change Indonesian and English together in `../i18n/messages.ts`. The sample issuer and all its observations are fictional. Use the following sources when reviewing claims. Paths start at the repository root.

| Claim | Source |
| --- | --- |
| Registration and direct signup | `src/aidss/api/routes/auth.py`, `frontend/src/pages/Login.tsx`. Only an explicit `registration_open: true` enables signup. |
| Counter-evidence, calibration, ceiling and price levels | `src/aidss/recommendations/rules.py`, `calibration.py` and `engine.py` in the same directory. |
| Evidence sources, optional forecast and debate, skipped or failed agents | `src/aidss/agents/{analyzers,context,engine}.py`, `frontend/src/components/asset/AssetAnalysisTab.tsx` |
| Card contents and provenance | `frontend/src/components/Recommendation.tsx` |
| Delayed prices, indicators and market structure | `src/aidss/plugins/adapters/market_yahoo.py`, `src/aidss/indicators/engine.py` |
| Stock analysis has no order path | `tests/test_architecture_constraints.py` |
| Workspace destinations and tasks | `frontend/src/App.tsx` and `frontend/src/pages/{Watchlist,StockPicks,Portfolio,Journal,Monitoring}.tsx` |

`content/status.ts` identifies the owner-reviewed Trader disclosure, date and supporting record. Update them together on the next review. The public page never requests Trader data.

## Checking a build offline

From `frontend/`, run `npm run build`, then `node src/landing/check-build.mjs`. Set `CHROME_PATH` if Chrome or Chromium is installed elsewhere. The check uses a temporary profile and a debugging pipe. It answers page requests from `dist/` and local fixtures. Unexpected requests fail the check.

The check covers the generated HTML, fonts and image, startup, keyboard navigation, the browser accessibility tree, print and changes to the motion preference. It checks layout, anchor clearance, diagram bounds and 44 × 44 px control targets at 320, 375, 390, 500, 768, 820, 1023, 1024, 1440 and 1920 px with normal and double text size in both languages.

At 390 px, Chrome emulates taps to select, switch and clear notes. The check also verifies that the actions fit on one line with registration open, registration closed and a signed-in user. It follows section links, switches languages and opens the sign-in and signup forms. External links are checked by destination only.

`--screens` saves selected views in `node_modules/.tmp`. `--preview` regenerates `public/landing-preview.png` from the page's Indonesian headline, original drawing, logo and self-hosted fonts. Rebuild after regenerating it.

The script measures three loads per viewport with the browser cache disabled. It checks median LCP and CLS, then reports the slowest keyboard event observed per language at 390 px. The keyboard check fails above 200 ms, including time waiting for the next paint. Machine load affects these timings. They cannot establish field INP, screen-reader usability, deployed response headers or how an external service crops the preview. The shared application bundle still includes both complete language dictionaries.

### Local comparison

The original page and the first revamp build ran in the same offline Chrome session, alternating three measured loads per build after one warm-up. Median LCP rose from 252 to 360 ms at 390 px and from 268 to 368 ms at 1440 px. Both remained under 2.5 s, but the no-regression goal was missed. Median CLS fell from 0.037 and 0.003 respectively to zero. Initial JavaScript fell from 175.5 to 164.7 kB gzip, CSS grew from 10.7 to 11.6 kB gzip, and the three fonts stayed at 168.2 kB. The prerendered HTML grew from 0.4 to 10.5 kB gzip.

### Polish checks

Both runs of the polished build passed all 40 layout combinations. These unthrottled measurements include the first load of each session.

| Run | Median LCP at 390 px | Median LCP at 1440 px | Median CLS at both widths | Slowest keyboard event, ID / EN |
| --- | ---: | ---: | ---: | ---: |
| With screenshots | 220 ms | 204 ms | 0 | 104 / 104 ms |
| Without screenshots | 208 ms | 204 ms | 0 | 104 / 104 ms |

A separate comparison used the same alternating procedure as the first revamp measurement. The baseline came from the current worktree's Git index. At 390 px median LCP went from 168 to 156 ms and median CLS from 0.0184 to 0. At 1440 px median LCP went from 184 to 168 ms and median CLS from 0.0028 to 0. Compare timings within each session only.

Gzipping the final build files yielded 10,123 bytes of HTML, 11,542 bytes of CSS and 164,361 bytes of initial JavaScript. The three WOFF2 fonts totaled 168,196 bytes.

An earlier run during polish recorded keyboard events of 240 ms in Indonesian and 344 ms in English. Both spent less than 4 ms in input delay and event processing combined. Delays also appeared with the drawing hidden or transitions disabled. The traces did not isolate a single cause. Keep the 200 ms check and verify responsiveness on physical devices before release.
