# AIDSS Frontend Revamp
## Implementation Specification for Codex

**Project:** AIDSS — AI Investment Decision Support Platform  
**Repository:** `https://github.com/zed378/stock-recommendation-be.git`  
**Frontend stack:** React 19, TypeScript, Vite 8, React Router 7, Tailwind CSS 4  
**Scope:** Landing page, login page, registration page, frontend design system  
**Priority:** Visual quality, usability, accessibility, responsive behavior, backward compatibility  
**Backend policy:** Strictly frontend-only. No backend modifications.

---

# 1. Objective

Revamp the public-facing AIDSS experience into a premium investment intelligence platform with an aesthetic direction combining:

- Institutional editorial design.
- Quiet luxury.
- Financial intelligence.
- Technical precision.
- Immersive but restrained motion.
- High-quality typography and visual hierarchy.

The resulting interface must look professional, credible, elegant, and expensive without resembling a generic AI SaaS template.

## 1.1 Primary deliverables

1. Modern landing page.
2. Dedicated login page.
3. Dedicated registration page.
4. Shared authentication layout and components.
5. Centralized design tokens.
6. Reusable UI components.
7. Responsive desktop, tablet, and mobile layouts.
8. Functional interactive product previews.
9. Complete frontend acceptance tests.

## 1.2 Non-goals

The following are explicitly outside this implementation:

- Backend API modification.
- Database schema modification.
- Authentication implementation changes.
- JWT format or session handling changes.
- New authorization roles.
- New financial calculation algorithms.
- New recommendation algorithms.
- New market data providers.
- Broker integration.
- Order execution.
- Crypto trading functionality integration into the stock-analysis landing page.
- New backend registration, email verification, password recovery, OAuth, or MFA capabilities.

The frontend must continue using existing backend functionality.

---

# 2. Existing Architecture and Constraints

The existing application uses:

| Component | Existing technology |
|---|---|
| Frontend | React 19 |
| Language | TypeScript |
| Build | Vite 8 |
| Routing | React Router 7 |
| Styling | Tailwind CSS 4 |
| Server state | TanStack Query |
| Charting | TradingView Lightweight Charts |
| Backend | FastAPI |
| Authentication | Existing JWT/authentication implementation |
| Database | PostgreSQL |
| Background jobs | Existing backend worker |

Do not migrate the frontend framework.

## 2.1 Existing public routes

| Route | Current purpose | Required state |
|---|---|---|
| `/` | Landing | Revamp |
| `/login` | Login | Revamp |
| `/login?mode=signup` | Legacy signup mode | Maintain compatibility |
| `/register` | Not currently a dedicated route | Implement |

## 2.2 Existing authentication behavior

Preserve the existing frontend authentication integration:

- `signIn(email, password)`
- `signUp(email, password, fullName)`
- `useRegistrationStatus`
- Existing authentication/session provider.
- Existing JWT/session lifecycle.
- Existing protected-route behavior.
- Existing API error handling.
- Existing redirect behavior.

Do not duplicate or reimplement these mechanisms.

Registration states must continue to be determined by the existing backend registration-status integration.

The existing behavior allowing the first account to register must not be broken.

## 2.3 Existing landing page

The existing landing page already contains:

- Hero
- SampleCard
- Confidence
- Layers
- Limits
- Features
- Closing

It also has:

- Indonesian and English language support.
- Sticky navigation.
- Section navigation.
- Scroll-based reveal behavior.
- Responsive container queries.
- Existing typography using Newsreader Display and Inter.

Retain useful existing components and refactor them where necessary. Do not replace the implementation blindly.

---

# 3. Design Direction

## 3.1 Brand positioning

**Product category:** Investment Intelligence Platform

**Primary tagline:**

> Clarity in every investment decision.

**Supporting message:**

> Better research. Clearer decisions.

The visual identity should communicate financial research, analytical discipline, evidence quality, and decision support.

Avoid presenting AIDSS as an autonomous stock-trading bot.

## 3.2 Design principles

1. High contrast and clear hierarchy.
2. Generous whitespace.
3. Editorial typography.
4. Subtle borders and restrained shadows.
5. Consistent spacing.
6. Minimal decorative elements.
7. Realistic financial information layouts.
8. Controlled animation.
9. Consistent visual language between public and authenticated pages.

Avoid:

- Excessive glassmorphism.
- Purple AI gradients.
- Random 3D shapes.
- Excessive rounded cards.
- Decorative animations without purpose.
- Fake financial performance.
- Unsupported accuracy or win-rate claims.
- Fake testimonials.
- Fake customer logos.

---

# 4. Design Tokens

Create a centralized token system.

## 4.1 Color palette

Use the following palette as the initial design baseline.

| Token | Value | Usage |
|---|---|---|
| `obsidian` | `#0B1010` | Main dark background |
| `forest` | `#14211E` | Secondary dark surface |
| `graphite` | `#202A26` | Elevated dark surface |
| `ivory` | `#F1EEE6` | Primary light background |
| `paper` | `#E7E2D7` | Secondary light background |
| `champagne` | `#C4A574` | Premium accent |
| `teal` | `#72AAA0` | Primary interactive accent |
| `positive` | `#83A58A` | Positive financial indicators |
| `negative` | `#C77F79` | Negative financial indicators |
| `text-primary` | `#E6EDE8` | Dark-theme primary text |
| `text-muted` | `#9AA7A0` | Secondary text |
| `border-dark` | `#35413B` | Dark-theme borders |
| `border-light` | `#D6D0C4` | Light-theme borders |

Use semantic tokens rather than hardcoding colors inside individual components.

## 4.2 Typography

Use three font families:

| Font | Usage |
|---|---|
| Newsreader | Display headings and editorial titles |
| Inter | Body, navigation, labels, form fields |
| IBM Plex Mono | Tickers, prices, timestamps, metrics, technical values |

Typography hierarchy:

| Token | Suggested size |
|---|---:|
| Display XL | 72–88px |
| Display LG | 56–64px |
| Heading XL | 40–48px |
| Heading LG | 32–36px |
| Heading MD | 24–28px |
| Body LG | 18px |
| Body | 16px |
| Body SM | 14px |
| Caption | 12px |
| Technical | 12–14px |

Use responsive typography with `clamp()` where appropriate.

## 4.3 Spacing

Use a consistent spacing scale:

`4, 8, 12, 16, 24, 32, 48, 64, 80, 96, 128`

Recommended layout:

- Main content max-width: 1440px.
- Editorial content max-width: 760px.
- Form width: 380–420px.
- Desktop page padding: 64–96px.
- Tablet page padding: 32–48px.
- Mobile page padding: 20–24px.

## 4.4 Radius

| Token | Value |
|---|---:|
| `radius-sm` | 4px |
| `radius-md` | 8px |
| `radius-lg` | 12px |
| `radius-xl` | 18px |
| `radius-pill` | 999px |

Use restrained radii. Avoid making every element pill-shaped.

## 4.5 Motion

Animation must be subtle and purposeful.

| Interaction | Duration |
|---|---:|
| Hover | 150–200ms |
| Button interaction | 150ms |
| Section reveal | 450–650ms |
| Hero entrance | 700–1000ms |
| Chart transition | 300–450ms |

Requirements:

- Respect `prefers-reduced-motion`.
- Avoid continuous unnecessary animation.
- Avoid scroll-jacking.
- Avoid blocking initial content rendering.
- Keep mobile animation lightweight.

---

# 5. Proposed Frontend File Structure

Codex must inspect the actual repository before creating or moving files. Preserve existing conventions where they are already suitable.

Target structure:

```text
frontend/
├── src/
│   ├── app/
│   │   ├── App.tsx
│   │   └── routes.tsx
│   │
│   ├── components/
│   │   ├── ui/
│   │   │   ├── Button.tsx
│   │   │   ├── Input.tsx
│   │   │   ├── PasswordInput.tsx
│   │   │   ├── Logo.tsx
│   │   │   ├── LanguageSwitcher.tsx
│   │   │   └── Container.tsx
│   │   │
│   │   └── layout/
│   │       ├── AuthShell.tsx
│   │       ├── AuthBrandPanel.tsx
│   │       └── AuthFormPanel.tsx
│   │
│   ├── design-system/
│   │   ├── tokens.css
│   │   ├── typography.css
│   │   ├── theme.css
│   │   └── motion.css
│   │
│   ├── landing/
│   │   ├── components/
│   │   │   ├── LandingHeader.tsx
│   │   │   ├── Hero.tsx
│   │   │   ├── ProductPreview.tsx
│   │   │   ├── ResearchSection.tsx
│   │   │   ├── WorkflowSection.tsx
│   │   │   ├── IntelligenceSection.tsx
│   │   │   ├── PortfolioSection.tsx
│   │   │   ├── EvidenceSection.tsx
│   │   │   ├── LimitsSection.tsx
│   │   │   ├── ClosingSection.tsx
│   │   │   └── LandingFooter.tsx
│   │   │
│   │   ├── demo/
│   │   │   ├── DemoRecommendation.tsx
│   │   │   ├── ConfidenceBreakdown.tsx
│   │   │   ├── EvidenceToggle.tsx
│   │   │   └── DemoChart.tsx
│   │   │
│   │   ├── data/
│   │   │   └── demoData.ts
│   │   │
│   │   └── landing.css
│   │
│   ├── pages/
│   │   ├── Landing.tsx
│   │   ├── Login.tsx
│   │   └── Register.tsx
│   │
│   └── ...
│
└── ...
```

This is a target organization, not an instruction to move every existing file. Codex should avoid unnecessary file churn.

---

# 6. Route Specification

## 6.1 `/`

Component: `Landing`

Purpose:

- Explain the AIDSS product.
- Establish brand identity.
- Show the research workflow.
- Demonstrate product capabilities.
- Explain confidence and evidence.
- Clarify product boundaries.
- Direct visitors to login or registration.

Expected sections:

1. Header.
2. Hero.
3. Product preview.
4. Research capabilities.
5. Research workflow.
6. Recommendation intelligence.
7. AI-assisted analysis.
8. Portfolio intelligence.
9. Evidence and confidence.
10. Product limitations.
11. Closing CTA.
12. Footer.

## 6.2 `/login`

Component: `Login`

Purpose: authenticate an existing user.

Required fields:

- Email.
- Password.

Required behavior:

- Existing `signIn()` integration.
- Password visibility toggle.
- Loading state.
- Disabled submission while processing.
- Backend error display.
- Session-expired notification compatibility.
- Password-manager autocomplete.
- Registration CTA.
- Language switcher.
- Existing authenticated-user redirect behavior.

Do not add unsupported authentication features.

## 6.3 `/register`

Component: `Register`

Purpose: dedicated registration experience.

Required fields:

- Full name, optional if existing API allows it.
- Email.
- Password.

Required behavior:

- Existing `signUp()` integration.
- Existing `useRegistrationStatus()` integration.
- Registration open state.
- Registration pending state.
- Registration closed state.
- Form validation.
- Password visibility toggle.
- Loading state.
- Backend error display.
- Link to `/login`.

Preserve the existing registration policy. Do not invent email verification or account activation behavior.

## 6.4 Legacy compatibility

Existing URL:

`/login?mode=signup`

Expected behavior:

Redirect to:

`/register`

Preserve query parameters if required by the existing implementation. Do not break external bookmarks or existing links.

## 6.5 Protected routes

All authenticated routes must remain unchanged.

Do not alter:

- Protected route guards.
- User roles.
- Redirect destinations.
- Session validation.
- Existing dashboard routes.

---

# 7. Component Implementation Specification

## 7.1 LandingHeader

File: `landing/components/LandingHeader.tsx`

Requirements:

- Brand logo.
- Desktop navigation.
- Mobile navigation.
- Language switcher.
- Primary CTA.
- Login CTA.
- Sticky behavior.
- Active section indication.
- Keyboard accessibility.

Navigation anchors should map to actual section IDs.

## 7.2 Hero

File: `landing/components/Hero.tsx`

Content:

Eyebrow:

`INVESTMENT INTELLIGENCE PLATFORM`

Headline:

`Better research. Clearer decisions.`

Supporting copy:

`AIDSS brings market intelligence, technical analysis, financial evidence, and AI-assisted research into one structured investment decision platform.`

CTA:

- Explore the platform.
- Sign in.

Design:

- Editorial headline.
- Large typography.
- Dark forest background.
- Subtle champagne accent.
- Strong negative space.
- Product visualization on the right.
- Responsive stacked layout on mobile.

Avoid unsupported claims about investment returns.

## 7.3 ProductPreview

File: `landing/components/ProductPreview.tsx`

Display an illustrative research interface.

Elements:

- Ticker symbol.
- Recommendation label.
- Confidence indicator.
- Supporting factors.
- Conflicting factors.
- Price chart.
- Data timestamp.
- Data source status.

All demonstration data must have a visible:

`ILLUSTRATIVE DATA`

label.

Do not represent synthetic data as live market information.

## 7.4 ResearchSection

File: `landing/components/ResearchSection.tsx`

Explain the platform's analytical capabilities:

- Market overview.
- Stock screening.
- Technical analysis.
- Fundamental analysis.
- News and research context.
- Watchlists.
- Monitoring.

Do not invent capabilities that do not exist in the current frontend/backend.

## 7.5 WorkflowSection

File: `landing/components/WorkflowSection.tsx`

Show the research process:

1. Discover market opportunities.
2. Screen relevant securities.
3. Analyze technical and fundamental evidence.
4. Review AI-assisted interpretation.
5. Evaluate supporting and conflicting factors.
6. Record and monitor investment decisions.

## 7.6 IntelligenceSection

File: `landing/components/IntelligenceSection.tsx`

Explain:

- Standard analysis.
- TradingAgents analysis.
- Multi-agent research context.
- Evidence agreement and disagreement.
- Skipped or failed analysis components.

Make clear that AI commentary interprets evidence while deterministic engines calculate financial figures.

## 7.7 PortfolioSection

File: `landing/components/PortfolioSection.tsx`

Present:

- Holdings.
- Sector exposure.
- Concentration.
- Diversification.
- Correlation.
- Volatility.
- Drawdown.
- VaR and expected shortfall.

Do not present portfolio metrics as guaranteed forecasts.

## 7.8 EvidenceSection

File: `landing/components/EvidenceSection.tsx`

Explain the confidence methodology.

Required messaging:

- Confidence is an evidence-quality and consistency measure.
- Confidence is not the probability of profit.
- Confidence is not a guaranteed prediction of future returns.
- Missing data can reduce available evidence.
- Conflicting factors must remain visible.

## 7.9 LimitsSection

File: `landing/components/LimitsSection.tsx`

Explicitly communicate:

- AIDSS is a decision-support platform.
- AIDSS does not execute stock orders.
- Market data may be delayed.
- Data coverage varies by issuer and date.
- Analysis results depend on available data.
- AI-generated commentary must be reviewed critically.

## 7.10 ClosingSection

File: `landing/components/ClosingSection.tsx`

Use a simple final CTA.

Buttons:

- Access AIDSS.
- Create account, only when registration is available.

## 7.11 Authentication components

### AuthShell

File: `components/layout/AuthShell.tsx`

Responsibilities:

- Shared desktop split layout.
- Responsive layout.
- Background and visual treatment.
- Shared spacing.
- Brand panel.
- Form panel.

### AuthBrandPanel

File: `components/layout/AuthBrandPanel.tsx`

Responsibilities:

- Logo.
- Brand headline.
- Product statement.
- Decorative visual elements.
- Small illustrative research preview.

### AuthFormPanel

File: `components/layout/AuthFormPanel.tsx`

Responsibilities:

- Form container.
- Page title.
- Description.
- Form children.
- Secondary navigation.
- Language selector.

### PasswordInput

File: `components/ui/PasswordInput.tsx`

Requirements:

- Controlled input.
- Show/hide password.
- Accessible button label.
- Password-manager compatibility.
- No unnecessary password-strength claims.

---

# 8. Landing Page Visual Specification

## 8.1 Desktop layout

Recommended composition:

- Header: 80px high.
- Hero: two-column layout.
- Left: 45–50% width.
- Right: 50–55% width.
- Hero height: approximately 700–850px depending on viewport.
- Product preview should have visual priority without overwhelming the headline.

## 8.2 Mobile layout

- Single-column layout.
- Headline first.
- CTA immediately visible.
- Product preview below headline.
- Navigation converted to an accessible mobile menu.
- No horizontal overflow.
- Avoid excessive animation.
- Maintain readable chart labels.

## 8.3 Product preview visual hierarchy

Use a restrained dashboard preview:

- Recommendation label.
- Confidence.
- Evidence list.
- Chart.
- Data freshness.
- Source metadata.

Avoid showing too many unrelated widgets.

---

# 9. Authentication Page Visual Specification

## 9.1 Desktop

Use a split layout:

- Left panel: approximately 52–55%.
- Right panel: approximately 45–48%.

Left panel:

- Forest/obsidian background.
- Brand identity.
- Editorial copy.
- Subtle product preview.
- Minimal visual decoration.

Right panel:

- Ivory background.
- Form width 380–420px.
- Compact logo.
- Clear form heading.
- Consistent field spacing.
- Primary action button.
- Secondary navigation.

## 9.2 Mobile

- Hide or collapse the brand panel.
- Show compact brand identity.
- Keep form above the fold where practical.
- Avoid oversized logo.
- Ensure form controls are touch-friendly.
- Maintain sufficient contrast.

## 9.3 Login states

Implement:

1. Idle.
2. Submitting.
3. Success/redirect.
4. Invalid credentials.
5. Network error.
6. Session expired.
7. Unexpected backend error.

Use existing backend messages where appropriate. Do not expose internal stack traces.

## 9.4 Registration states

Implement:

1. Registration status loading.
2. Registration open.
3. Registration pending.
4. Registration closed.
5. Form validation error.
6. Submitting.
7. Backend error.
8. Success according to existing API behavior.

Do not assume successful registration automatically authenticates the user unless the current API contract confirms that behavior.

---

# 10. Demo Data and Interactions

Create:

`landing/data/demoData.ts`

Use static, deterministic demonstration data.

Required demos:

### Demo A — Recommendation

Show a sample recommendation with:

- Symbol.
- Recommendation label.
- Confidence.
- Supporting factors.
- Conflicting factors.
- Data timestamp.

### Demo B — Confidence breakdown

Show the existing methodology:

- Coverage: 40%.
- Agreement: 40%.
- Balance: 20%.

Do not change the actual backend calculation or imply that the demo is a live calculation.

### Demo C — Evidence toggle

Allow users to switch between:

- Supporting evidence.
- Conflicting evidence.

### Demo D — Analysis mode

Allow switching between:

- Standard analysis.
- TradingAgents.

Use prebuilt static content. Do not invoke live LLM APIs for landing page interactions.

### Demo E — Historical versus projected values

Use clearly differentiated chart styling and labels.

Historical observations and projected estimates must never be visually conflated.

All demo content must be identified as illustrative.

---

# 11. File-by-File Task Breakdown

## Phase 0 — Repository inspection

**Task ID:** AIDSS-REVAMP-000

Files to inspect:

- `frontend/src/App.tsx`
- `frontend/src/pages/Landing.tsx`
- `frontend/src/pages/Login.tsx`
- `frontend/src/landing/landing.css`
- `frontend/src/main.tsx`
- Existing auth provider/hooks.
- Existing translation/i18n implementation.
- Existing shared UI components.
- Frontend package configuration.
- Existing test configuration.

Actions:

1. Inspect the actual source tree.
2. Identify existing reusable components.
3. Identify authentication integration points.
4. Identify current CSS conventions.
5. Identify current test tools.
6. Record current baseline build/test results.

Deliverable:

`docs/frontend-revamp-baseline.md`

Acceptance:

- No source changes in this phase.
- Existing build status recorded.
- Authentication integration points documented.

## Phase 1 — Design system

**Task ID:** AIDSS-REVAMP-001

Files:

- `src/design-system/tokens.css`
- `src/design-system/typography.css`
- `src/design-system/theme.css`
- `src/design-system/motion.css`

Actions:

1. Define semantic color variables.
2. Define typography tokens.
3. Define spacing and radius tokens.
4. Define shadow and border tokens.
5. Define motion variables.
6. Add reduced-motion support.
7. Integrate tokens into the existing Tailwind/CSS configuration.

Acceptance:

- No duplicated primary palette definitions.
- Existing application styles continue working.
- No global CSS regression.
- Dark and light surfaces are readable.
- Reduced-motion behavior works.

## Phase 2 — Shared UI components

**Task ID:** AIDSS-REVAMP-002

Files:

- `src/components/ui/Button.tsx`
- `src/components/ui/Input.tsx`
- `src/components/ui/PasswordInput.tsx`
- `src/components/ui/Logo.tsx`
- `src/components/ui/LanguageSwitcher.tsx`
- `src/components/ui/Container.tsx`

Actions:

1. Implement reusable button variants.
2. Implement consistent input states.
3. Implement accessible password visibility.
4. Implement responsive logo sizing.
5. Reuse existing language switching behavior.
6. Implement a reusable content container.

Acceptance:

- Consistent design tokens.
- Keyboard accessible.
- Proper focus indicators.
- No duplicate auth logic.
- No regression in language switching.

## Phase 3 — Authentication layout

**Task ID:** AIDSS-REVAMP-003

Files:

- `src/components/layout/AuthShell.tsx`
- `src/components/layout/AuthBrandPanel.tsx`
- `src/components/layout/AuthFormPanel.tsx`

Actions:

1. Implement responsive split layout.
2. Create shared brand panel.
3. Create shared form panel.
4. Add compact mobile layout.
5. Ensure consistent form dimensions.

Acceptance:

- Desktop split layout.
- Mobile single-column layout.
- No horizontal overflow.
- Logo and form proportions remain balanced.
- Both login and registration can reuse the same layout.

## Phase 4 — Landing page

**Task ID:** AIDSS-REVAMP-004

Files:

- `src/pages/Landing.tsx`
- `src/landing/landing.css`
- `src/landing/components/LandingHeader.tsx`
- `src/landing/components/Hero.tsx`
- `src/landing/components/ProductPreview.tsx`
- `src/landing/components/ResearchSection.tsx`
- `src/landing/components/WorkflowSection.tsx`
- `src/landing/components/IntelligenceSection.tsx`
- `src/landing/components/PortfolioSection.tsx`
- `src/landing/components/EvidenceSection.tsx`
- `src/landing/components/LimitsSection.tsx`
- `src/landing/components/ClosingSection.tsx`
- `src/landing/components/LandingFooter.tsx`

Actions:

1. Refactor the landing page using reusable sections.
2. Preserve existing language support.
3. Implement responsive navigation.
4. Build new hero layout.
5. Build product preview.
6. Implement research workflow.
7. Explain recommendation intelligence.
8. Explain portfolio analytics.
9. Explain confidence methodology.
10. Explain product limitations.
11. Add final CTA.
12. Preserve footer and legal disclaimers.

Acceptance:

- All required sections render.
- Navigation anchors work.
- CTA links work.
- Indonesian and English work.
- No unsupported financial claims.
- No fake live metrics.
- Existing authenticated redirect remains functional.

## Phase 5 — Interactive landing demos

**Task ID:** AIDSS-REVAMP-005

Files:

- `src/landing/demo/DemoRecommendation.tsx`
- `src/landing/demo/ConfidenceBreakdown.tsx`
- `src/landing/demo/EvidenceToggle.tsx`
- `src/landing/demo/DemoChart.tsx`
- `src/landing/data/demoData.ts`

Actions:

1. Define static demo data.
2. Implement recommendation display.
3. Implement confidence visualization.
4. Implement evidence toggle.
5. Implement analysis-mode toggle.
6. Distinguish historical and projected chart data.
7. Add illustrative-data labels.

Acceptance:

- Interactions work without backend calls.
- Demo data is deterministic.
- No fabricated live-data claims.
- Historical and projected values are clearly separated.
- Components work on mobile.

## Phase 6 — Login page

**Task ID:** AIDSS-REVAMP-006

File:

- `src/pages/Login.tsx`

Actions:

1. Refactor visual structure.
2. Reuse AuthShell.
3. Reuse PasswordInput.
4. Preserve existing signIn call.
5. Preserve existing error handling.
6. Preserve session-expired handling.
7. Preserve authenticated redirect.
8. Preserve password autocomplete.
9. Add registration navigation.
10. Preserve language switching.

Acceptance:

- Existing login API contract unchanged.
- Valid credentials use existing login flow.
- Invalid credentials display appropriate error.
- Loading state works.
- Existing session handling works.
- Protected route redirect remains unchanged.

## Phase 7 — Register page

**Task ID:** AIDSS-REVAMP-007

File:

- `src/pages/Register.tsx`

Actions:

1. Create dedicated registration page.
2. Reuse AuthShell.
3. Reuse existing registration hook.
4. Reuse existing signUp function.
5. Preserve optional full-name behavior.
6. Add registration status UI.
7. Add form validation.
8. Add login navigation.
9. Implement loading/error/success states.

Acceptance:

- Registration status comes from existing backend integration.
- Registration open state allows submission.
- Registration closed state prevents submission.
- Registration pending state is displayed correctly.
- Existing signUp API contract unchanged.
- No new backend assumptions.

## Phase 8 — Routing

**Task ID:** AIDSS-REVAMP-008

File:

- `src/App.tsx`

Actions:

1. Add `/register`.
2. Preserve `/`.
3. Preserve `/login`.
4. Redirect `/login?mode=signup` to `/register`.
5. Preserve existing protected routes.
6. Preserve authenticated-user redirects.

Acceptance:

- All existing routes remain functional.
- New registration route works.
- Legacy signup URL works.
- Protected routes do not become public.
- Unknown route behavior remains unchanged.

## Phase 9 — Quality assurance

**Task ID:** AIDSS-REVAMP-009

Files:

- Existing frontend test files.
- New landing tests.
- New auth tests.
- New component tests.
- Existing build configuration.

Actions:

1. Add unit tests.
2. Add component tests.
3. Add route tests.
4. Add responsive checks.
5. Run existing regression tests.
6. Run production build.
7. Review accessibility.
8. Review performance.
9. Verify no backend changes.

Acceptance:

- All required tests pass.
- Production build succeeds.
- No protected-route regression.
- No API contract changes.
- No critical accessibility issue.
- No horizontal overflow at supported viewport sizes.

---

# 12. Backend Protection Rules

These rules are mandatory.

Codex must treat the backend as read-only.

## 12.1 Prohibited changes

Do not modify:

- Backend Python files.
- FastAPI routers.
- Pydantic schemas.
- Database models.
- Database migrations.
- SQL schema.
- Authentication endpoints.
- Registration endpoints.
- JWT configuration.
- Password hashing.
- Role/permission logic.
- Worker processes.
- Market data integrations.
- Recommendation calculations.
- Portfolio calculations.
- Environment variables used by backend services.
- Docker configurations for backend services unless strictly necessary for an existing frontend build, and only after explicit approval.

## 12.2 API contract preservation

Existing frontend API calls must retain:

- Endpoint path.
- HTTP method.
- Request payload structure.
- Response interpretation.
- Authentication headers.
- Error handling.
- Session lifecycle.

If a required UI state cannot be supported by the existing API, do not invent an endpoint.

Document the limitation and preserve the current behavior.

## 12.3 Scope validation

Before finalizing:

```bash
git diff --name-only
git diff --stat
```

Verify that changes are confined to the frontend and approved documentation/test files.

Any backend change is a failed acceptance condition.

---

# 13. Acceptance Test Specification

## 13.1 Route tests

| Test | Expected result |
|---|---|
| Open `/` | Landing renders |
| Open `/login` | Login renders |
| Open `/register` | Register renders |
| Open `/login?mode=signup` | Redirects to `/register` |
| Authenticated user opens `/login` | Existing redirect behavior preserved |
| Unauthenticated user opens protected route | Existing protection preserved |

## 13.2 Login tests

| Test | Expected result |
|---|---|
| Submit empty form | Required validation |
| Invalid email | Email validation |
| Valid email/password | Existing signIn called |
| Backend rejects credentials | Error shown |
| Network error | Appropriate error shown |
| Submit while loading | Duplicate submission prevented |
| Toggle password | Input visibility changes |
| Password manager | Correct autocomplete attributes |

## 13.3 Registration tests

| Test | Expected result |
|---|---|
| Registration status loading | Loading state |
| Registration open | Form available |
| Registration closed | Submission disabled |
| Registration pending | Pending state |
| Submit valid form | Existing signUp called |
| Backend error | Error shown |
| Submit while loading | Duplicate submission prevented |
| Navigate to login | `/login` opens |

## 13.4 Landing tests

| Test | Expected result |
|---|---|
| Header navigation | Correct section scroll |
| Login CTA | `/login` |
| Registration CTA | `/register` when allowed |
| Language switch | Correct language |
| Evidence toggle | Content changes |
| Analysis toggle | Correct demo content |
| Confidence visualization | Correct static methodology |
| Demo labels | Visible illustrative-data indicator |
| Footer links | Correct destinations |

## 13.5 Responsive tests

Test at:

| Viewport | Width |
|---|---:|
| Mobile small | 360px |
| Mobile standard | 390px |
| Mobile large | 430px |
| Tablet | 768px |
| Laptop | 1366px |
| Desktop | 1440px |
| Wide desktop | 1920px |

Acceptance:

- No horizontal overflow.
- No clipped buttons.
- No overlapping text.
- No broken navigation.
- No unreadable charts.
- Authentication forms remain usable.
- Mobile navigation works with keyboard and touch.

## 13.6 Accessibility tests

Requirements:

- Semantic HTML.
- Logical heading hierarchy.
- Accessible labels.
- Keyboard navigation.
- Visible focus states.
- Accessible password toggle.
- Sufficient text contrast.
- Reduced-motion support.
- Appropriate ARIA only where necessary.
- No interactive element implemented as an inaccessible decorative element.

## 13.7 Performance tests

Evaluate:

- Initial page load.
- JavaScript bundle size.
- Font loading.
- Image loading.
- Layout shifts.
- Animation performance.
- Mobile rendering.

Targets:

| Metric | Target |
|---|---:|
| Lighthouse Performance | ≥ 90 |
| Accessibility | ≥ 95 |
| Best Practices | ≥ 95 |
| SEO | ≥ 90 |
| CLS | ≤ 0.1 |

Targets are evaluation goals, not guarantees. Record actual results and explain any environment-dependent limitations.

---

# 14. SEO and Metadata

Review:

- `frontend/index.html`
- `frontend/src/main.tsx`
- Existing metadata implementation.

Requirements:

- Page title.
- Meta description.
- Open Graph title.
- Open Graph description.
- Open Graph image.
- Canonical URL.
- Favicon.
- Language metadata.

Ensure Indonesian and English content are not incorrectly represented as the same language.

Do not introduce SSR or a new framework as part of this task.

Document any limitations of the current Vite client-rendered SEO approach.

---

# 15. Implementation Order

Codex must implement in this order:

| Order | Task | Dependency |
|---:|---|---|
| 1 | Repository inspection | None |
| 2 | Design tokens | 1 |
| 3 | Shared UI components | 2 |
| 4 | Authentication shell | 3 |
| 5 | Landing page structure | 2, 3 |
| 6 | Landing interactive demos | 5 |
| 7 | Login page | 4 |
| 8 | Register page | 4 |
| 9 | Routing | 7, 8 |
| 10 | Tests and regression checks | 5–9 |
| 11 | Production build and final review | 10 |

Implement incrementally. Do not replace the entire frontend in a single large commit.

---

# 16. Git and Delivery Requirements

Use separate commits for logical implementation phases.

Suggested commit messages:

```text
feat(frontend): introduce AIDSS premium design tokens
feat(frontend): add reusable authentication components
feat(landing): redesign AIDSS landing experience
feat(landing): add interactive research demonstrations
feat(auth): redesign login experience
feat(auth): introduce dedicated registration page
feat(routing): add register route and legacy signup redirect
test(frontend): add revamp acceptance coverage
```

Before each commit:

```bash
git diff --check
npm run build
```

Run the actual test command defined in the existing package configuration. Do not assume a test script exists without inspecting `package.json`.

Final delivery report must contain:

1. Summary of implemented changes.
2. List of modified files.
3. List of newly created files.
4. Routes changed.
5. Authentication behavior preserved.
6. Tests executed.
7. Build result.
8. Accessibility/performance results.
9. Known limitations.
10. Confirmation that backend files and contracts were not modified.

---

# 17. Definition of Done

The revamp is complete only when all conditions below are satisfied.

- [ ] Landing page redesigned.
- [ ] Dedicated login page implemented.
- [ ] Dedicated register page implemented.
- [ ] `/register` route operational.
- [ ] Legacy signup URL compatible.
- [ ] Shared authentication layout implemented.
- [ ] Design tokens centralized.
- [ ] Indonesian and English supported.
- [ ] Responsive layouts verified.
- [ ] Interactive demo uses deterministic static data.
- [ ] Synthetic information clearly labeled.
- [ ] No unsupported investment claims.
- [ ] Existing login integration preserved.
- [ ] Existing registration integration preserved.
- [ ] Existing registration gating preserved.
- [ ] Protected routes preserved.
- [ ] No backend modifications.
- [ ] Existing regression tests pass.
- [ ] Production build succeeds.
- [ ] No critical accessibility issues.
- [ ] Final implementation report delivered.

---

# 18. Master Instruction for Codex

Execute this specification as a frontend-only implementation project.

Before writing code:

1. Inspect the current repository and working tree.
2. Read the actual implementation of all referenced files.
3. Confirm the current auth hooks and API contracts.
4. Confirm the current i18n implementation.
5. Confirm the existing testing framework.
6. Identify reusable components before creating duplicates.

Implementation rules:

- Do not modify backend code.
- Do not change API contracts.
- Do not replace existing authentication mechanisms.
- Do not remove existing functionality.
- Do not migrate the frontend framework.
- Do not introduce unnecessary dependencies.
- Do not invent backend capabilities.
- Do not use synthetic data as real market information.
- Do not introduce unsupported investment performance claims.
- Do not rewrite unrelated application pages.
- Preserve existing authenticated application behavior.

Work phase by phase.

After each phase:

1. Run relevant tests.
2. Run the frontend build when appropriate.
3. Inspect the Git diff.
4. Resolve regressions before proceeding.
5. Report completed tasks and remaining issues.

If the repository differs from this specification, adapt to the actual codebase while preserving the architectural constraints and product requirements.

**Primary success criterion:** AIDSS must gain a premium, immersive, credible public-facing experience while the existing backend, authentication contract, financial logic, and authenticated application continue operating without regression.