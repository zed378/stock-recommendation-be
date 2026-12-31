# Public revamp and Decision Lens integration

**Date:** 2026-12-31. **Branch:** `feat/public-revamp`, continued from `775d843` and its existing working changes. **Status:** implemented and verified; integrated into `main`; not deployed.

## Scope and decisions

Completed the public frontend brief in `docs/superpowers/briefs/codex-brief.md`, subject to its owner decisions. The owner then requested integration of the selected `design/branding` assets throughout the project and a visible Back to home button on Sign in and Register. These requests are recorded in the brief decisions. No Trader task dependency or owner-set trading number was required.

The older landing audit blueprint is superseded by the explicit public frontend brief. Its old qualitative-only demo restrictions and old palette assertions therefore no longer apply. `DEMO-A` is a fictional issuer, every example is labelled, and the confidence explanation distinguishes evidence quality from profit probability. The demo uses static data and loads only after activation. Shared authentication components retain the existing providers and backend contracts.

Decision Lens is used in public headers/authentication, authenticated desktop/mobile navigation, browser icons, app launcher icons, the social preview, PDF report output and the README. Primary artwork is used on light surfaces; reverse artwork is used on dark surfaces. The existing application palette is unchanged. The canonical SVG kit is copied into frontend-served assets by a dependency-free sync script. Frontend-only Docker build contexts use the checked-in copies. Six PNGs were rendered locally from SVG masters and self-hosted fonts. The social template's size annotation became the site domain; the SVG masters were preserved.

## Routes and authentication preserved

- `/`: new research, workflow, analysis, portfolio, evidence, limitations and closing sections, with accessible mobile navigation and an optional research demo.
- `/login`: existing `signIn`, expired-session notice, API errors, busy guard, password visibility and password-manager fields.
- `/register`: dedicated route using existing `signUp` and registration-status policy. Closed, pending, failed and malformed responses do not expose the form. Optional full name and the existing password requirement remain.
- `/login?mode=signup`: redirects with replacement to `/register`, retaining other parameters and the fragment.
- Both auth pages have a visible bilingual Back to home navigation button in their shared form panel.
- Authenticated visitors to either auth route still reach `/watchlist`. An unauthenticated protected visit still reaches `/login`. No role or session logic changed.

## Verification

| Check | Result |
|---|---|
| `npm.cmd run lint` | Passed without warnings |
| `npm.cmd test -- --pool=vmThreads --maxWorkers=2 --reporter=dot` | 44 files, 444 tests passed |
| `npm.cmd run build` | TypeScript and production build passed; Indonesian HTML prerender retained |
| `node src/landing/check-public.mjs --brand-assets` | Rendered social cover, Apple touch icon, two launcher sizes, maskable icon and PDF logo |
| `node src/landing/check-public.mjs --screens` | 60 layout cases passed; no browser exceptions, console errors or unexpected network requests |
| `.venv/Scripts/python -m pytest tests/test_architecture_constraints.py -q` | 35 passed; file unmodified. An additional 10 frontend export/shell contract tests passed. |
| `.venv/Scripts/python -m ruff check src tests` | Passed |
| `git diff --check` | Passed |

The browser matrix covers `/`, `/login`, `/register` and the opened demo at 360, 390, 430, 768, 1366, 1440 and 1920px in Indonesian and English, plus the workspace at 390 and 1440px in both languages. It checks local fixture registration states, both auth guards, legacy URLs, Back to home clicks, native validation, password visibility, Escape/focus return, actual focus colours on light/dark surfaces, reduced motion, loaded artwork and manifest PNG dimensions. The generated PDF was 15,812 bytes and contained the embedded logo, product metadata and text fonts. The report-layout tests verify preserved text/disclaimer output. PDF fixture text is synthetic and is not a financial result. A concurrent report-layout pass and its AnalysisPdf tests were preserved and included in the final frontend regression; body text/disclaimer checks run there, while the browser checks embedded logo, text fonts and product metadata.

Initial JavaScript was **174,547 gzip bytes**, below the owner's **175,550-byte** limit. The measured scripts were `index-BlNwmICJ.js`, `rolldown-runtime-CbXtAM7H.js` and `vendor-Bapi1hmI.js`. Optional demo, auth, workspace and PDF code were not counted as initial load. Removing nine unreferenced landing modules and 140 obsolete translation entries across both dictionaries brought the build back below the limit.

Key behavioral suites are `Landing.test.tsx`, `LandingDemos.test.tsx`, `LandingDemoFailure.test.tsx`, `Login.test.tsx`, `Layout.test.tsx`, `PublicDesign.test.ts` and `DesignTokens.test.ts`. The full frontend suite includes the existing Trader and workspace suites. The new demo-failure test first reproduced a blank React root, then passed with the local boundary. Four Back to home tests first failed for the missing control, then passed in both languages and routes. An existing drawer focus test caught the added logo link changing initial focus; the drawer logo is now noninteractive, retaining the original focus behavior.

An independent read-only review identified two important defects: a failed demo chunk had no boundary, and focus outlines used the wrong surface colours. Both were fixed and verified by the failure regression plus browser computed-style checks. The review's password-toggle browser check gap was also closed while expanding required acceptance coverage. The later branding/button additions were reviewed by the implementer and checked by the full suite and browser matrix.

## Browser evidence

Browser-plugin initialization failed before navigation with `codex/sandbox-state-meta: missing field sandboxPolicy`. Used the repository's explicit offline Chrome verification approach. The sandbox blocked Chrome's crash handler; the owner approved the headless local command, which then completed using only dist files and synthetic fixtures. No real account was used.

Viewport captures are in `frontend/node_modules/.tmp/public-revamp/`: `landing-id-390.png`, `landing-id-1440.png`, `login-id-390.png`, `login-id-1440.png`, `register-id-390.png`, `register-id-1440.png`, `demo-id-390.png`, `demo-id-1440.png`, `workspace-id-1440.png` and `workspace-drawer-id-390.png`. These are local QA artifacts, outside version control. The social cover and launcher output were also visually inspected.

## Git integration verification

The owner requested commit, merge to `main` and push, then stopped the other task
sharing this checkout so one thread could finish Git integration. Implementation
commit `1a41684` was merged without conflicts. The merged tree passed all 444
frontend tests, 45 frontend/export/architecture guard tests, the production build,
frontend lint and Python lint before the merge commit was created.

The artwork delivery was also checked: 86 gallery asset/download/colour references
resolve, 65 SVGs parse as XML, and both ZIPs pass integrity validation. The original
selected kit remains in `design/aidss-icon-options/03-decision-lens/` as an archive;
gallery links and application assets use the canonical `design/branding/` masters.

## What Was Not Determined

- No deployment, live account login/registration, exchange call, database access or funded action occurred.
- No backend, API contract, financial algorithm, dependency, role or trading-control change. Full backend runs were interrupted before completion during integration; no full-backend result is claimed. The 45 architecture/frontend contract tests and Python lint passed. No backend runtime file changed.
- No new Lighthouse scores, field LCP/CLS/INP, screen-reader audit, Safari/Firefox testing, physical phone installation or printing review. Contrast checks and browser layout evidence do not constitute a complete WCAG audit.
- `nginx.conf` static-file rules were inspected but not executed in nginx. App metadata/assets exist; installation and offline app operation are not claimed. There is no added service worker.
- Open Graph artwork is a static English brand cover. Public copy and form behavior support both application languages; social crawlers receive the static metadata.
- After updating SVG masters, the documented local renderer must refresh the checked-in PNGs before rebuilding. Docker requires no browser.

## Source inventory

The lists below describe this delivery's frontend files. Canonical artwork lives in `design/branding/`; archived alternative brand directions were not integrated.
<!-- delivered-file-inventory -->

### Modified or removed frontend files

- `frontend/index.html` (M)
- `frontend/nginx.conf` (M)
- `frontend/package.json` (M)
- `frontend/public/favicon.svg` (M)
- `frontend/public/landing-preview.png` (M)
- `frontend/public/logo-icon.svg` (M)
- `frontend/public/logo-symbol.svg` (M)
- `frontend/public/logo.svg` (M)
- `frontend/src/App.tsx` (M)
- `frontend/src/components/Layout.tsx` (M)
- `frontend/src/components/Sidebar.tsx` (M)
- `frontend/src/components/__tests__/DesignTokens.test.ts` (M)
- `frontend/src/design-system/tokens.css` (M)
- `frontend/src/export/analysisPdf.ts` (M)
- `frontend/src/i18n/messages.ts` (M)
- `frontend/src/index.css` (M)
- `frontend/src/landing/DecisionStack.tsx` (D)
- `frontend/src/landing/EntryActions.tsx` (M)
- `frontend/src/landing/README.md` (M)
- `frontend/src/landing/check-build.mjs` (M)
- `frontend/src/landing/content/status.ts` (M)
- `frontend/src/landing/landing.css` (M)
- `frontend/src/landing/sections/Closing.tsx` (D)
- `frontend/src/landing/sections/Confidence.tsx` (D)
- `frontend/src/landing/sections/Features.tsx` (D)
- `frontend/src/landing/sections/Hero.tsx` (D)
- `frontend/src/landing/sections/Layers.tsx` (D)
- `frontend/src/landing/sections/Limits.tsx` (D)
- `frontend/src/landing/sections/SampleCard.tsx` (D)
- `frontend/src/landing/useStackMotion.ts` (D)
- `frontend/src/pages/Landing.tsx` (M)
- `frontend/src/pages/Login.tsx` (M)
- `frontend/src/pages/__tests__/Landing.test.tsx` (M)
- `frontend/src/pages/__tests__/Login.test.tsx` (M)

### New frontend files

- `frontend/public/branding/app-icon-192.png`
- `frontend/public/branding/app-icon-512.png`
- `frontend/public/branding/app-icon.svg`
- `frontend/public/branding/app-maskable-512.png`
- `frontend/public/branding/app-maskable.svg`
- `frontend/public/branding/apple-touch-icon.png`
- `frontend/public/branding/avatar.svg`
- `frontend/public/branding/brandboard.svg`
- `frontend/public/branding/favicon.svg`
- `frontend/public/branding/icon-black.svg`
- `frontend/public/branding/icon-primary.svg`
- `frontend/public/branding/icon-reverse.svg`
- `frontend/public/branding/icon-white.svg`
- `frontend/public/branding/logo-horizontal-reverse.svg`
- `frontend/public/branding/logo-horizontal.svg`
- `frontend/public/branding/logo-stacked-reverse.svg`
- `frontend/public/branding/logo-stacked.svg`
- `frontend/public/branding/report-cover.svg`
- `frontend/public/branding/social-cover.svg`
- `frontend/public/branding/wordmark.svg`
- `frontend/public/manifest.webmanifest`
- `frontend/scripts/sync-branding.mjs`
- `frontend/src/assets/brand-report.png`
- `frontend/src/components/Brand.tsx`
- `frontend/src/components/__tests__/AnalysisPdf.test.ts`
- `frontend/src/components/__tests__/PublicDesign.test.ts`
- `frontend/src/components/layout/AuthBrandPanel.tsx`
- `frontend/src/components/layout/AuthFormPanel.tsx`
- `frontend/src/components/layout/AuthShell.tsx`
- `frontend/src/components/layout/auth.css`
- `frontend/src/components/ui/Button.tsx`
- `frontend/src/components/ui/Container.tsx`
- `frontend/src/components/ui/Input.tsx`
- `frontend/src/components/ui/LanguageSwitcher.tsx`
- `frontend/src/components/ui/Logo.tsx`
- `frontend/src/components/ui/PasswordInput.tsx`
- `frontend/src/components/ui/public-ui.css`
- `frontend/src/design-system/motion.css`
- `frontend/src/design-system/theme.css`
- `frontend/src/design-system/typography.css`
- `frontend/src/landing/check-public.mjs`
- `frontend/src/landing/components/ClosingSection.tsx`
- `frontend/src/landing/components/EvidenceSection.tsx`
- `frontend/src/landing/components/Hero.tsx`
- `frontend/src/landing/components/IntelligenceSection.tsx`
- `frontend/src/landing/components/LandingFooter.tsx`
- `frontend/src/landing/components/LandingHeader.tsx`
- `frontend/src/landing/components/LimitsSection.tsx`
- `frontend/src/landing/components/PortfolioSection.tsx`
- `frontend/src/landing/components/ProductPreview.tsx`
- `frontend/src/landing/components/ResearchSection.tsx`
- `frontend/src/landing/components/WorkflowSection.tsx`
- `frontend/src/landing/data/demoData.ts`
- `frontend/src/landing/data/navigation.ts`
- `frontend/src/landing/demo/ConfidenceBreakdown.tsx`
- `frontend/src/landing/demo/DemoChart.tsx`
- `frontend/src/landing/demo/DemoRecommendation.tsx`
- `frontend/src/landing/demo/EvidenceToggle.tsx`
- `frontend/src/landing/demo/demo.css`
- `frontend/src/pages/Register.tsx`
- `frontend/src/pages/__tests__/LandingDemoFailure.test.tsx`
- `frontend/src/pages/__tests__/LandingDemos.test.tsx`

Final browser-harness adjustment: scroll to controls instantly and wait for layout frames before collecting click coordinates. After Back to home navigation, smooth scrolling could otherwise make the harness click the old coordinates. The final 60-case run passed with no application errors.
