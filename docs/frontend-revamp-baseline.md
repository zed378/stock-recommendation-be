# Public frontend revamp baseline

Date: 2026-12-31. Source revision: `775d843`. Specification: [Codex brief](superpowers/briefs/codex-brief.md), with [owner decisions](superpowers/briefs/codex-brief-decisions.md) taking precedence.

## Existing integration

React 19, TypeScript, Vite, Tailwind 4, React Router, TanStack Query and Vitest are already installed. No dependency or backend change is required.

`AuthProvider` owns `signIn(email, password)` and `signUp(email, password, fullName)`. Login posts to `/auth/login`, stores the returned session through the existing token helper, then verifies `/auth/me`. Registration posts `full_name` (or null) to `/auth/register`, then uses the existing sign-in flow. The public route guard redirects authenticated users to `/watchlist`; the protected guard sends unauthenticated users to `/login`. These mechanisms remain in place.

`useRegistrationStatus` distinguishes pending, open, closed and unavailable. A cached open result is insufficient during revalidation. The login component originally combined sign-in and signup via `?mode=signup`. The new dedicated route must preserve this link and must not turn a failed registration check into an open form.

Indonesian and English strings live in `frontend/src/i18n/messages.ts`. Public palette tokens were already committed in `frontend/src/design-system/tokens.css`; signed-in styles live separately in `index.css`. The landing page is pre-rendered into the production HTML. `noindex`, font preloads and safe hydration must remain.

## Verification before implementation

- `npm.cmd test -- --pool=vmThreads`: 39 test files passed, one failed; 395 tests passed and one timed out. The timeout was the existing Trader test `renders all 7 Trader pages with populated tables in ID and EN, localizes ledger headers, and never uses low-contrast text-faint` at its 5-second limit. No Trader source was changed. A constrained-worker rerun is recorded in the final verification.
- `npm.cmd run build`: passed. Vite transformed 412 modules; the build reported 15.53 seconds for its Vite stage. It produced the existing landing HTML and initial `index-BJC3lNhB.js` and `vendor-Bapi1hmI.js` bundles. Shared public CSS tokens were being added during this command; this is a functional baseline, not an isolated performance comparison.
- Browser integration failed before navigation with the environment error `codex/sandbox-state-meta: missing field sandboxPolicy`. Final browser checks use the repository's isolated offline Chrome approach, with fixture responses only.

## Design audit and direction

Existing useful features include bilingual copy, sticky section navigation, registration gating, pre-rendering, local fonts and explicit decision-support limits. The old sign-in logo occupied 160px, signup shared the login page, and the landing lacked the requested interactive research demos.

Product: IDX investment research for readers comparing evidence before recording decisions. Character: editorial, calm, exact. World: financial research reports and annotated evidence. Moments: one labelled research preview and a clear confidence breakdown. Signature: source/time captions beside tabular research figures. Dials: ENERGY 2 / RHYTHM 3 / MOTION 2.

Forest and ivory separate research context from readable forms; the existing Newsreader, Inter and IBM Plex Mono serve headings, reading and figures respectively. Spacing groups related evidence rather than filling a card grid. Controls use teal only where it identifies an action or selection; ink variants preserve contrast on light surfaces. Motion explains state changes and respects reduced-motion preferences. The hero wording exceptions are already approved in the owner decisions.

The implementation applies antislop and unslop. Unslop is by Damir Sokolovsky (@heydamir), licensed CC BY 4.0; this attribution is retained for the adapted workflow. Final results, the delivery gate, route coverage and limitations belong in the implementation record.

The completed implementation and subsequent owner-requested Decision Lens integration are recorded in [the delivery record](../MEMORY/records/2026-12-31-public-revamp-and-branding.md). The owner also requested visible Back to home buttons on Sign in and Register. The final local checks passed 444 frontend tests and 60 browser layout cases; original baseline observations above remain historical.
