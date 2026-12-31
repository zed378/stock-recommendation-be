# Public pages and branding

The active specification is `docs/superpowers/briefs/codex-brief.md`, with the owner decisions beside it taking precedence. It supersedes the older landing audit blueprint. The forest/ivory palette applies to public pages. The owner subsequently requested Decision Lens branding throughout the application; workspace colours and authentication contracts remain unchanged.

`npm run build` prerenders Indonesian `/` into `dist/index.html`. Its text and section links remain readable without JavaScript. React hydrates that version; other routes and English readers use client rendering. Keep `noindex`, the canonical URL and font preloads. Open Graph metadata and its supplied English brand-cover artwork are static; switching the application language does not produce separate localized social images.

## Authentication and examples

`/login` and `/register` share `AuthShell` and `AuthFormPanel`, including the visible Back to home button. `/login?mode=signup` redirects to `/register`, preserving other query parameters and the fragment. Existing providers still own sign-in, registration, session verification and protected-route redirects. A cached open registration response cannot expose the form during a fresh check.

`DEMO-A` is fictional. Every example carries an illustrative-data label. Opening the research demo lazily downloads its code and CSS; the initial page does not request market data. A local boundary handles a failed demo download. The static confidence weights are methodology, not profit probabilities. Historical and projected sample series remain separately labelled. Both languages live in `i18n/messages.ts`.

## Landing illustrations and motion

The nine SVGs in `public/illustrations/` are original artwork authored for AIDSS in this repository, with no third-party raster images or stock assets. Each main section has a contextual diagram. `SectionIllustration` keeps the smaller diagrams decorative and animates their HTML wrapper. The hero's accessible buttons select price, volume or coverage evidence and update the lens through inherited SVG properties. The charts contain no market values; the fictional issuer remains labelled.

`useLandingReveal` progressively enhances offscreen groups with a one-time fade and rise. Content is visible in the prerender and when IntersectionObserver is unavailable. Keyboard focus immediately exposes its group; changing to reduced motion exposes all remaining groups and disconnects the observer. CSS also handles reduced motion and printing. No animation library, continuous animation, market request or scroll interception is added.

Run `node src/landing/check-public.mjs --screens --scenes` after building for section screenshots at 390 and 1440px, the existing 60 layout cases, lens mouse/keyboard interactions, viewport reveal, no-JavaScript and reduced-motion checks.

## Decision Lens branding assets

`design/branding/` is the canonical selected kit. `scripts/sync-branding.mjs` copies its SVGs to `public/branding/` during dev/build and updates the older root logo URLs for compatibility. Docker builds have only the frontend context, so they use the checked-in copies. Use `BrandMark`/`BrandWordmark`, with reverse artwork on dark backgrounds and primary artwork on light backgrounds. Icons have explicit dimensions; their containing link supplies the accessible name.

The application manifest references PNG launcher icons and a separate maskable icon. The Apple touch icon is 180px. The social cover is 1200 by 630. The PDF embeds a primary wordmark and keeps report text searchable. The selected SVG masters remain unchanged; the rendered social cover replaces the template's size annotation with the application domain.

After changing a master, run the sync script, build, then `node src/landing/check-public.mjs --brand-assets`, and rebuild. The renderer uses installed Chrome, local font files and the selected SVGs to refresh production PNGs, including `src/assets/brand-report.png`. Review and commit the raster outputs with the SVG change. No image library or font service is required.

## Offline verification

From `frontend/`, run:

```text
npm run lint
npm test -- --pool=vmThreads --maxWorkers=2
npm run build
node src/landing/check-public.mjs --screens
```

Chrome uses a temporary profile and a debugging pipe. Every request is answered from `dist/` or synthetic fixtures; unexpected requests fail. Set `CHROME_PATH` for another installation. `check-build.mjs` remains a compatible entry point; its earlier `--preview` flag now renders the selected brand assets.

The browser check covers 60 layout cases: public routes and the opened demo at 360, 390, 430, 768, 1366, 1440 and 1920px in both languages, plus workspace branding at 390 and 1440px. It checks valid anchors, loaded images, named fields and controls, native validation, registration closure/failure, both route guards, the legacy redirect, Back to home navigation, Escape/focus return, focus colours, reduced motion, PNG dimensions and a real browser-generated branded PDF. No real account, exchange or market request is made.

`--screens` saves viewport evidence under `node_modules/.tmp/public-revamp/`. The first-load JavaScript limit is 175,550 gzip bytes, measured from the scripts actually requested before the demo or workspace loads. This is not a Lighthouse or field-performance measurement. See `MEMORY/records/2026-12-31-public-revamp-and-branding.md` for results and limitations.
