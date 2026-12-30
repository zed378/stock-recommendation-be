# AIDSS — Landing Page Audit & Revamp Blueprint

**Document:** Landing page and product presentation audit  
**Project:** AIDSS (AI Investment Decision Support)  
**Live page:** https://aidss.zedth.my.id/  
**Repository:** https://github.com/zed378/stock-recommendation-be  
**Audited commit:** `8bfc916` (a local build produced the same main JS and CSS file hashes as the live site)  
**Audit date:** 30 December 2026  
**Scope:** The public landing page (`/`) only.  
**Status:** Strategic and implementation plan. No code has been changed.

---

## 1. Executive Summary

AIDSS is a decision-support tool for Indonesia Stock Exchange (IDX) stocks. Its landing page is already distinctive: an editorial serif headline, a drawn five-layer illustration, an ink-and-paper rhythm, and a section about what the product deliberately cannot do.

The page does not need a new identity. It needs correct claims, a usable path for new visitors, a clearer picture of the output, and a few layout repairs.

What already works:

- A headline that states a real difference: recommendations that include the evidence against them.
- No invented prices, performance figures, testimonials, or user counts.
- A clear "decision support, not a trading bot" position.
- Full Indonesian and English copy.
- Reduced-motion support, visible focus styles, and self-hosted fonts.

The most important problems:

| # | Problem | Priority |
|---|---|---|
| 1 | The Trader copy says it has never been connected to a real exchange. Project records say it has. | P0 |
| 2 | Registration is closed, but every main call to action is "Sign in". New visitors reach a dead end. | P0 |
| 3 | The agent debate is presented as a layer of every analysis. In code it is an optional mode. | P0 |
| 4 | Fundamentals and news carry 55% of the evidence-coverage weight but are missing from the five layers. | P0 |
| 5 | Below 1024 px, the five-layer illustration covers its own section heading. | P0 |
| 6 | The decision card, the page's main proof, is shown empty. | P1 |
| 7 | The page has no description, social preview, or sitemap. | P1 |

### Recommended direction

**Research Print × Transparent Engineering × Editorial Restraint**

This is a refinement of the current direction, not a replacement.

**The existing color palette is kept exactly as it is.** This is an owner decision, and it matches decision D1 in the existing application revamp plan. No color value is added, removed, or adjusted in this document.

Avoid:
- Neon trading-terminal styling, glowing charts, and tickers.
- Real stock codes with sample numbers. The previous version did this and it was removed.
- Claims such as "accurate", "proven", "profitable", or "AI-powered returns".
- Fabricated testimonials, user counts, partner logos, or performance figures.
- Purple or blue gradients as page styling. The logo keeps its own gradient.

### Main objectives

1. Make every sentence on the page true today and traceable to a source.
2. Give a visitor without an account something useful to do.
3. Show what a decision card reads like, without implying a real recommendation.
4. Explain the actual analysis pipeline, including fundamentals and news.
5. Fix the mobile and tablet layout defects.
6. Preserve the palette, typefaces, and tone.

---

## 2. Audit Scope and Limitations

This audit combines the live page, the source code, and the project's own records, all as observed on 30 December 2026.

Reviewed:
- The live page in English at 500, 820, 1024, 1040, 1440, and 1920 px wide.
- The live page in Indonesian at 500 px (hero and five layers) and 1440 px (hero).
- `Landing.tsx`, `landing.css`, `DecisionStack.tsx`, `useStackMotion.ts`, both sets of copy, and the landing tests.
- Backend code behind the page's claims: calibration, recommendation rules, indicators, the analysis engine, and registration.
- The public registration status, `robots.txt`, `sitemap.xml`, and the sign-in page.
- Project records, including the November landing redesign and its production measurements.

Checks run locally:
- Landing tests: 11 of 11 passed.
- Production build: passed.
- Contrast ratios: recalculated from the palette tokens.

Not performed:
- A new Lighthouse or Core Web Vitals run.
- Real phone or tablet testing, or widths below 500 px.
- Screen-reader testing or a full WCAG conformance review.
- Signed-in screens, the backend API, or a security test.
- User interviews or analytics review.
- Legal review.

Performance figures in this document come from the project's record of 16 November 2026, measured on an older build. They are marked as such.

---

## 3. Product Understanding

### 3.1 What AIDSS is

AIDSS reads IDX market data, computes indicators, runs several AI analyzers, and produces a structured recommendation. The confidence score and price levels come from deterministic code, not from the language model.

It does not place orders. Architecture tests fail the build if an order table, an execution endpoint, or a broker adapter appears in the analysis platform.

### 3.2 How an analysis works in the code today

| Stage | What happens | On the landing page? |
|---|---|---|
| Market data | OHLCV prices are collected, validated, and stored | Yes |
| Indicators | Deterministic indicators, structure, support and resistance | Yes |
| Forecast | An optional Kronos-base projection, passed to the technical analyzer | Yes |
| Fundamentals | A dedicated analyzer with 35% of the evidence-coverage weight | **No** |
| News | A dedicated analyzer with 20% of the evidence-coverage weight | **No** |
| Debate | Runs only when the user selects "TradingAgents Debate" | Shown as if always present |
| Rule check | A recommendation with no conflicting factor is rejected | Understated |
| Calibration | Coverage 40%, agreement 40%, balance 20%, capped at 95 | Partly |

The recommendation engine receives the analyzer results and their summary. The debate trace is not passed to it. The debate is therefore a separate, additional reading, not a stage that produces the card.

### 3.3 Product positioning

Keep the current headline:

> **Rekomendasi saham yang menyertakan bukti sebaliknya.**  
> Stock recommendations that include the evidence against them.

Recommended supporting statement:

> AIDSS menganalisis saham Bursa Efek Indonesia dari data harga, fundamental, dan berita. Hasilnya satu kartu keputusan yang memuat alasan mendukung, alasan menolak, dan seberapa kuat buktinya.

> AIDSS analyzes Indonesia Stock Exchange stocks using price data, fundamentals, and news. The result is one decision card with the case for, the case against, and how strong the evidence is.

The current paragraph names 13 indicators, agents, and Kronos-base before the reader knows what they receive. The replacement puts the result first.

### 3.4 Core differentiators to emphasize

1. **Counter-evidence is required** — a recommendation without a conflicting factor is rejected, not stored.
2. **Confidence is calculated** — from evidence coverage, agreement, and balance, not from the model's opinion of itself.
3. **Confidence has a ceiling** — the score never reaches 100.
4. **Price levels are measured** — support, resistance, target, and stop come from data, with the method recorded.
5. **Gaps are visible** — skipped or failed agents are shown with a reason.
6. **No order path** — the limit is enforced by automated tests.

Differentiator 1 is the strongest proof of the headline, and the landing page does not state it. It says only that a one-sided list "earns no balance points". The sign-in page states the rejection rule correctly.

### 3.5 Audience

| Visitor | Main question | What the page should do |
|---|---|---|
| Individual IDX investor | "What will I get, and can I trust it?" | Show a readable card and explain the confidence score |
| Existing user | "Where do I sign in?" | Keep sign-in visible at every width |
| Technical reviewer | "Is this real engineering?" | Link claims to tests and source code |

---

## 4. Current Landing Page Audit

### 4.1 What is already working

| Area | Existing strength | Recommendation |
|---|---|---|
| Headline | Specific, memorable, and different from typical stock tools | Keep |
| Color | Restrained ink, paper, and one teal accent | Keep every value |
| Typography | Newsreader for headings and Inter for interface text | Keep |
| Illustration | Drawn in code, with no fake market data | Keep; repair placement and add the missing layers |
| Limits section | Unusually candid, with strong typography | Keep; clarify one line and correct the Trader text |
| Honesty | Tests block sample prices, percentages, and three real stock codes | Extend to cover new content |
| Bilingual copy | Complete in both languages | Keep in sync |
| Motion | Follows scroll and pointer, never loops | Keep |

### 4.2 Issues and opportunities

#### A. Claims that no longer match the project

These come first because a page built on honesty is damaged most by an inaccurate sentence.

| Current claim | What the repository shows | Action |
|---|---|---|
| Trader "has never been connected to a real" exchange | Public Indodax endpoints have been read since 18 November. Read-only signed calls ran on 17 December. | Correct |
| Trader cockpit: "The service is not connected to an exchange" | Same as above | Correct |
| Trader "has traded nothing" | On 17 December two open exchange orders unknown to the local ledger were found. Their origin was not determined. | Remove until the owner confirms |
| Trader "starts in a HALT state" | True for a new installation. The deployed service ran in PAPER mode for part of November and December, then halted. | Describe the current state with a date |
| "13 technical indicators" | The default set contains 12 indicator types in 15 configurations. The engine supports 21 types. | Remove the number, or define and test it |
| Debate is layer 4 of every analysis | Optional mode. The default is `standard`. | Label as optional |
| One-sided lists "earn no balance points" | True, but they are also rejected outright | State the stronger rule |

An existing test requires the outdated Trader sentence in both languages. The copy and that test must change in the same commit.

#### B. Calls to action lead to a closed door

The live registration status returns `registration_open: false`. The page still offers new visitors three "Sign in" buttons, five workspace links, and four footer links. Every one leads to the sign-in page for someone without an account.

The page never says that registration is closed or how to obtain access.

Recommended behavior:

| State | Primary action | Secondary action | Note |
|---|---|---|---|
| Registration closed | `Lihat contoh kartu` / `See a sample card` | `Masuk` / `Sign in` | `Pendaftaran sedang ditutup.` / `Registration is currently closed.` |
| Registration open | `Buat akun` / `Create an account` | `Lihat contoh kartu` / `See a sample card` | None |
| Signed in | `Buka ruang kerja` / `Open your workspace` | `Lihat contoh kartu` / `See a sample card` | None |

Until the status is known, show the closed version. If the status request fails, keep that version. Reserve the button space so the layout does not move.

"Create an account" must open the sign-up form directly. The sign-in page currently has no link that does this. It also shows "Sign up" briefly before the closed status loads, which should be fixed with the same change.

#### C. Hero section

Strengths: the headline is strong, and the main action is visible on the first screen at every tested width.

Issues:
- The paragraph leads with technology instead of the result.
- On narrow screens, the illustration touches the note "No orders and no broker".
- The illustration is attractive but does not say what each layer is.
- The caption explains what the shapes are not, which uses attention without adding meaning.

Recommendations:
- Use the supporting statement in section 3.3.
- Add clear space between the note and the illustration below 1024 px.
- Shorten the caption to `Ilustrasi, bukan data pasar.` / `Illustration, not market data.`

#### D. The decision card is empty

This section should prove the headline. Instead it shows boxes with headings and no content, so visitors must imagine the output.

There are also interaction problems:
- The copy says to point at a part "to read its rule", but every rule is already visible.
- On narrow screens the card sits far below the list, so the highlight usually happens off-screen.
- The six list items are buttons, but the card is hidden from screen readers. For those users, the buttons do nothing.
- The numbered markers are ovals in the list and circles on the card.

Recommendation: replace the empty card with a **qualitative sample card**.

- Use an invented issuer: `Emiten Contoh` / `Sample Issuer`. Use no stock code.
- Show no price, percentage, or confidence number.
- Use written evidence labels: coverage, agreement, and balance.
- Give the case against as much space as the case for.
- Put a permanent label on the card itself: `CONTOH, BUKAN REKOMENDASI` / `SAMPLE, NOT A RECOMMENDATION`.

Sample content, for owner review:

| Part | Indonesian | English |
|---|---|---|
| Stance | Pantau | Watch |
| For | Harga bertahan di atas rata-rata jangka panjangnya. | The price is holding above its long-term average. |
| Against | Volume melemah saat harga naik. | Volume is weakening as the price rises. |
| Risk | Laporan keuangan terbaru belum tersedia. | The latest financial report is not available yet. |
| Evidence | Cakupan sebagian. Arah sinyal belum sepakat. | Partial coverage. The signals do not yet agree. |
| Rising case | Volume kembali menguat dan harga menembus resistance. | Volume recovers and the price breaks resistance. |
| Falling case | Harga turun menembus support. | The price falls through support. |

This sample shows why a stance can be "Watch", which explains the product better than a perfect "Buy" example.

#### E. The five layers

**Layout defect.** Between 500 and 820 px, the top of the illustration covers the section heading and slides under the header. "Five layers under one card" and its Indonesian version become hard to read. At 1024 px and wider, the heading is clear.

The cause is visible in `landing.css`: the rule that lowers the illustration applies only when a layer is active. The version used below 1024 px has no active layer.

**Content defect.** The layers omit fundamentals and news, and present the debate as standard.

Recommended layers:

| # | Indonesian | English | Content |
|---|---|---|---|
| 1 | Data | Data | Prices, fundamentals, and news, with visible gaps |
| 2 | Pengukuran | Measurement | Indicators, support, resistance, and market structure |
| 3 | Analisis | Analysis | Technical, fundamental, and news analyzers |
| 4 | Uji bantahan | Counter-evidence check | One-sided recommendations are rejected |
| 5 | Kalibrasi | Calibration | Coverage, agreement, balance, and a ceiling |

Below the list, add a short "Optional" block for the Kronos-base forecast and the agent debate.

This keeps the five-layer illustration and the section name. The drawings on layers 3 and 4 need to be replaced.

**Spacing.** On desktop, each step reserves 44% of the screen height for about two lines of text. Reduce this so the section reads faster while the highlighted layer can still follow.

#### F. Limits section

This is one of the page's best sections. Two changes are needed.

**The wording can look contradictory.** The list says there are no "order verbs in the stance vocabulary", while the card above shows "Buy" and "Sell". The code's distinction is that these are opinions, not commands. A visitor cannot know that.

Replace the line with:

- Indonesian: `Tombol untuk membeli atau menjual`
- English: `A button to buy or sell`

Then add one sentence near the stances: `Sikap adalah pendapat, bukan perintah transaksi.` / `A stance is an opinion, not a transaction order.`

**The proof is not inspectable.** The heading says the limits are guarded by tests but provides no link. Link to `tests/test_architecture_constraints.py` in the public repository.

#### G. AIDSS Trader

The Trader is a separate crypto service. It appears twice on a page about Indonesian stocks, and it complicates the "no orders" message.

Recommendations:
- Keep one short disclosure in the limits section. Removing it entirely would hide a relevant fact.
- Remove "Trader cockpit" from the public workspace list. Its menu is offered only to trader and admin roles.
- Do not publish credential, order, or infrastructure details.

Proposed copy, **only after the owner confirms the current state**:

> **AIDSS Trader adalah layanan terpisah.** Layanan kripto ini terhubung ke Indodax, tetapi perdagangannya sedang dihentikan. Status per [tanggal].

> **AIDSS Trader is a separate service.** This crypto service is connected to Indodax, but its trading is currently halted. Status as of [date].

#### H. Workspaces section

The list is clear, but all five entries are links that lead a signed-out visitor to sign-in without warning.

Recommendations:
- For signed-out visitors, show the entries as descriptions, not links.
- For signed-in users, keep them as links.
- Rename the section to `Yang bisa Anda kerjakan` / `What you can do`.
- Describe tasks before features: follow stocks, find candidates, record decisions, and monitor changes.

#### I. Header and navigation

- Between 768 and 1023 px, the header shows neither a sign-in button nor a menu that contains one. After scrolling past the hero, tablet users lose the action.
- The header does not show which section is being read.
- "Kartu keputusan" and "Lima lapis" are product terms that a new visitor does not know yet.

Recommended navigation:

| Current | Indonesian | English | Anchor |
|---|---|---|---|
| Decision card | Contoh hasil | Sample result | `#kartu` |
| Five layers | Cara kerja | How it works | `#lapisan` |
| Limits | Batasan | Limits | `#batas` |
| Workspaces | Fitur | Features | `#ruang` |

Keep the existing anchors so saved links continue to work.

#### J. Data freshness and sources

The sign-in page says free sources run about 15 minutes behind. The landing page does not mention delays at all.

Add to the first layer:

> Data harga dapat tertunda. AIDSS bukan sumber harga real-time.

> Price data may be delayed. AIDSS is not a real-time price source.

Do not describe the data as official, licensed, or real-time. The README identifies the default price source as unofficial and says legal review is needed before use beyond personal use.

#### K. Metadata and discovery

| Item | Current state | Action |
|---|---|---|
| Title | `AIDSS` only | Add a descriptive title |
| Description | Missing | Add |
| Social preview | Missing | Add Open Graph data and an image |
| Canonical URL | Missing | Add |
| `sitemap.xml` | Redirects to the sign-in page | Add a file or return a real 404 |
| `robots.txt` | Cloudflare rules followed by the application's HTML | Serve a real text file |
| Page language | Always `en` in the initial HTML, corrected by script | Set the initial value to `id` |
| Content without JavaScript | Empty page | Pre-render the landing page |

Nothing on the page or in `robots.txt` was found that asks search engines not to index the site. Response headers were not checked. Whether it *should* be indexed is an owner decision (section 11).

---

## 5. Visual Direction

### 5.1 Art direction

**Concept name: The Annotated Research Note**

Visual references:
- Printed equity research.
- Editorial long-form layouts.
- Margin notes and proof marks.
- Technical cross-section drawings.

The page should feel like a careful analyst's document, not a trading terminal.

### 5.2 Color system — unchanged

These are the existing tokens in `landing.css`. **Do not change their names or values.**

| Token | Value | Usage |
|---|---|---|
| `--lp-ink` | `#0b0f14` | Dark page background |
| `--lp-ink-raised` | `#121821` | Raised dark surface |
| `--lp-line` | `rgb(230 237 243 / 0.16)` | Dividers on dark |
| `--lp-text` | `#e6edf3` | Main text on dark |
| `--lp-muted` | `#9aa7b8` | Supporting text on dark |
| `--lp-faint` | `#7a8594` | Captions on dark |
| `--lp-accent` | `#4cc2b6` | Emphasis and active state |
| `--lp-accent-fill` | `#26a69a` | Primary button |
| `--lp-down` | `#e57373` | Falling or opposing mark |
| `--lp-paper` | `#eee9df` | Reading sections |
| `--lp-paper-raised` | `#f6f2ea` | Card on paper |
| `--lp-paper-line` | `rgb(21 26 33 / 0.18)` | Dividers on paper |
| `--lp-paper-text` | `#151a21` | Main text on paper |
| `--lp-paper-muted` | `#4d5663` | Supporting text on paper |
| `--lp-paper-accent` | `#0f6d66` | Accent on paper |

Recalculated contrast:

| Pair | Ratio | WCAG AA for normal text (4.5:1) |
|---|---|---|
| Main text on ink | 16.27:1 | Pass |
| Muted text on ink | 7.86:1 | Pass |
| Faint text on ink | 5.13:1 | Pass |
| Accent on ink | 8.88:1 | Pass |
| Ink on primary button | 6.41:1 | Pass |
| Main text on paper | 14.44:1 | Pass |
| Muted text on paper | 6.14:1 | Pass |
| Accent on paper | 5.11:1 | Pass |

No accessibility reason was found to change the palette. The visible contrast problem comes from the illustration covering text, which is a layout defect.

Usage rules:
- Teal marks the main action, the active layer, and the emphasized words in the headline.
- Do not use teal and red as a buy-to-sell scale. Stances stay neutral.
- Never show meaning through color alone.
- Do not introduce new grays, tints, or gradients. The existing gradient on the illustration may stay.

### 5.3 Typography

| Role | Typeface | Status |
|---|---|---|
| Headings | Newsreader Display | Keep |
| Body and interface | Inter | Keep |

Rules:
- Do not add a third font to the landing page. The IBM Plex Mono decision applies to the application, not this page.
- Tune the fallback serif so its dimensions are close to Newsreader. A plain serif was visible during one page load, before the font arrived.
- Keep captions and notes at 12 px or larger. Use at least 14 px for anything a visitor must read.

### 5.4 Layout and spacing

- Keep the existing maximum width and 12-column desktop grid.
- Keep the alternating ink and paper sections.
- Never let the illustration cross text.
- Reduce the empty space in the five-layer section.
- On mobile, place each explanation next to the thing it explains.

### 5.5 Shape language

Use:
- Corners of 3–6 px, as today.
- Thin rules and numbered annotations.
- Perfectly circular number markers.
- Flat drawings with no scale or figures.

Avoid:
- Pill-shaped controls and large shadows.
- Glass effects and glowing edges.
- Identical feature-card grids.
- Stock photography of traders or charts.

---

## 6. Proposed Landing Page Experience

### Section 01 — Hero

**Purpose:** Explain the product and its difference on the first screen.

Content:
- Headline: unchanged.
- Supporting statement: section 3.3.
- Actions: based on registration state, section 4.2 B.
- Note: `Alat bantu keputusan. Tidak ada pesanan dan tidak ada broker.` / `A decision-support tool. No orders and no broker.`

Visual:
- The existing five-layer illustration.
- Clear separation from the text at every width.

### Section 02 — Sample decision card

**Headline:** `Baca alasannya, termasuk yang menolak.` / `Read the reasoning, including the case against.`

Content:
- The qualitative sample card from section 4.2 D.
- Six short annotations: stance, confidence, factors, scenarios, levels, and trace.
- The permanent sample label.

On desktop, annotations sit beside the card. On mobile, each annotation appears directly below its part of the card.

### Section 03 — How confidence is calculated

**Headline:** `Keyakinan dihitung, bukan diklaim.` / `Confidence is calculated, not claimed.`

This is a new, compact section.

| Component | Indonesian explanation | English explanation |
|---|---|---|
| Coverage | Seberapa lengkap buktinya | How complete the evidence is |
| Agreement | Apakah sinyalnya searah | Whether the signals point the same way |
| Balance | Apakah kedua sisi ditimbang | Whether both sides were weighed |

Add this sentence:

> Keyakinan mengukur kekuatan bukti, bukan peluang harga akan naik.

> Confidence measures the strength of the evidence, not the chance that a price will rise.

This is the most important explanation missing from the page. A visitor can easily read "confidence" as a probability of profit.

### Section 04 — Five layers

**Headline:** `Lima lapis di bawah satu kartu` / `Five layers under one card`

Content:
- The corrected layers from section 4.2 E.
- The optional forecast and debate block.
- The data-delay statement.

### Section 05 — Limits

**Headline:** unchanged, `Yang tidak ada di AIDSS dijaga oleh tes.` / `What AIDSS does not have is guarded by tests.`

Content:
- The corrected list from section 4.2 F.
- A link to the architecture tests.
- The short Trader disclosure, once confirmed.

### Section 06 — What you can do

**Headline:** `Yang bisa Anda kerjakan` / `What you can do`

| Task | Workspace |
|---|---|
| Follow stocks and read their analysis | Watchlist and issuer pages |
| Find candidates by your own criteria | Stock picks |
| Record positions and the reasons behind them | Portfolio and journal |
| Receive alerts when something changes | Monitoring |

### Section 07 — Closing

**Headline:** `Mulai dari alasannya.` / `Start with the reasoning.`

Repeat the primary action for the current registration state. If registration is closed, repeat that fact plainly.

### Footer

Include:
- The existing full disclaimer.
- Section links.
- Sign in.
- Source repository.
- Build version or commit.
- Copyright.

Remove Watchlist, Market scan, and Monitoring links for signed-out visitors. All three lead to the same sign-in page.

Do not add a license label. No license file was found at the root of the repository.

---

## 7. Motion and Interaction Specification

Motion should explain how the parts relate. It should never suggest live market activity.

### Recommended interactions

| Interaction | Behavior | Priority |
|---|---|---|
| Five layers | The current step highlights its matching layer | High, exists |
| Sample card | Selecting an annotation highlights its card part and keeps it selected | High |
| Hero illustration | Layers separate slightly with scrolling | Medium, exists |
| Navigation | The current section is marked | Medium |
| Section reveal | A short fade | Low, exists |

### Motion constraints

- Respect `prefers-reduced-motion`, as the page does today.
- Do not animate numbers, prices, or confidence.
- Do not use loops, tickers, or automatic carousels.
- Do not hide content permanently if a script fails.
- Show all sections when the page is printed.

### Interaction quality

Every interactive element must have:
- Keyboard access and visible focus.
- A result that a screen reader can perceive.
- A selected state that remains after a tap.
- A target at least 44 px high.

If an annotation has no useful action, make it text instead of a button.

---

## 8. Asset Recommendations

The page needs almost no new assets.

| Asset | Recommendation | Source |
|---|---|---|
| Fonts | Keep the three existing files | Self-hosted, SIL Open Font License 1.1 according to the project's font notes |
| Five-layer illustration | Update two of the five drawings | Original, drawn in code |
| Sample card | Build with HTML and CSS | Original |
| Social preview image | Create at 1200 × 630 px using the existing palette and headline | Original |
| Logo | Keep | Existing project asset |
| Icons | Not needed; add none by default | — |

### Asset policy

1. Use no stock photography and no generic AI illustrations.
2. Use no IDX, Indodax, broker, or issuer logos.
3. Host every asset locally.
4. Record the source and license of anything added from outside the project.
5. Put no price, performance figure, or real stock code in the social preview.

---

## 9. Technical Implementation Plan

### 9.1 Preserve the existing architecture

The landing page is part of the React and Vite application in `frontend/`. Keep it there. A separate site or framework is not justified for one page.

Relevant files:

| File | Change |
|---|---|
| `frontend/src/pages/Landing.tsx` | Split into sections and update structure |
| `frontend/src/landing/landing.css` | Fix layout; leave color tokens unchanged |
| `frontend/src/landing/DecisionStack.tsx` | Update the drawings for layers 3 and 4 |
| `frontend/src/i18n/messages.ts` | Update both languages together |
| `frontend/src/pages/Login.tsx` | Support direct sign-up and avoid the brief "Sign up" display |
| `frontend/index.html` | Add metadata and the initial language |
| `frontend/nginx.conf` | Serve crawler files correctly and cache fonts |
| `frontend/src/pages/__tests__/Landing.test.tsx` | Replace the outdated Trader assertion and cover new behavior |

### 9.2 Suggested structure

```text
frontend/src/landing/
├── landing.css
├── DecisionStack.tsx
├── useStackMotion.ts
├── useRegistrationStatus.ts
├── content/
│   └── status.ts
└── sections/
    ├── Hero.tsx
    ├── SampleCard.tsx
    ├── Confidence.tsx
    ├── Layers.tsx
    ├── Limits.tsx
    ├── Features.tsx
    └── Closing.tsx
```

Split the file first with no visible change. Make content and layout changes in later commits.

### 9.3 Fix the illustration overlap

The lowered position currently depends on an active layer. Give the illustration an explicit placement option instead, so the version without an active layer is lowered too.

```css
/* Applies beside or below a heading, with or without an active layer. */
.lp-stack[data-placement="below-heading"] .lp-stack-scene {
  margin-top: 16%;
}
```

Treat `16%` as a starting value. Below 1024 px the layers are spread farther relative to the illustration's width, so check it at 320, 375, 500, 768, and 1023 px in both languages. Reduce the layer spread if the overlap remains.

### 9.4 Public status should have one source of truth

The Trader copy became outdated because its status was written into prose in several places. Keep public status in one reviewed file.

```ts
type PublicStatus = {
  id: "registration" | "trader" | "market-data";
  summary: { id: string; en: string };
  lastChecked: string; // YYYY-MM-DD
  source: string;      // repository record supporting the statement
};
```

Registration uses the live endpoint. Trader status is reviewed by hand and always shows its date. Do not connect the landing page to the Trader service.

### 9.5 Metadata

Suggested starting copy:

| Field | Indonesian | English |
|---|---|---|
| Title | AIDSS: rekomendasi saham dengan bukti sebaliknya | AIDSS: stock recommendations with the evidence against them |
| Description | Analisis saham Bursa Efek Indonesia yang memuat alasan mendukung, alasan menolak, dan kekuatan buktinya. Bukan nasihat investasi. | Analysis of Indonesia Stock Exchange stocks with the case for, the case against, and the strength of the evidence. Not investment advice. |

Use Indonesian in the initial HTML, because it is the default for most visitors.

The notification component stores the page title when it loads and restores it later. Check that it does not overwrite the new title.

### 9.6 Rendering and delivery

- Pre-render `/` at build time so its text exists before JavaScript runs.
- Check that signed-in users and English readers do not see a visible content switch.
- Add long-term caching for `/fonts/`. The current server configuration sets no cache rule for it. Use versioned file names.
- Return a real 404 for missing files such as `/sitemap.xml`.
- Check the live security headers on the HTML response. In nginx, a location that sets its own header does not inherit those set at the server level, and `/index.html` does this.

---

## 10. Accessibility, Performance, SEO, and Quality Gates

### Accessibility

Target WCAG 2.2 AA.

- [ ] The illustration does not cover text at any supported width.
- [ ] Sample-card content is available to screen readers.
- [ ] Buttons have an effect that assistive technology can perceive.
- [ ] Sign-in is reachable from the header at every width.
- [ ] Headings remain in the correct order.
- [ ] The page language matches the visible language.
- [ ] Text can be enlarged to 200% without loss.
- [ ] Keyboard and screen-reader checks are completed in both languages.

### Performance

| Metric | Target | Last recorded value |
|---|---|---|
| LCP | ≤ 2.5 s | 2.83 s desktop, 2.88 s mobile (median) |
| CLS | ≤ 0.1 | 0.137 desktop, 0.027 mobile (median) |
| INP | ≤ 200 ms | Not measured |

The recorded values are from 16 November 2026, using an emulated slow device and network with three runs each. The desktop layout shift was reduced later that day: ten local runs each measured 0.025. No newer production measurement was found.

Current first-load size, from the local build:

| Resource | Size |
|---|---|
| JavaScript | About 173 kB compressed |
| CSS | About 10 kB compressed |
| Fonts | About 168 kB |

Implementation:
- Measure again before making changes.
- Pre-render the page, since the headline is the largest visible element.
- Check whether all landing visitors must download the full application copy in both languages.
- Add no animation or 3D library.
- Keep first-load JavaScript at or below today's size.

### SEO and metadata

- [ ] Title and description exist in the initial HTML.
- [ ] Canonical URL is set.
- [ ] Social preview is checked in a real sharing tool.
- [ ] `robots.txt` contains no HTML.
- [ ] `sitemap.xml` is valid, or returns 404 if indexing is not wanted.
- [ ] The indexing decision is recorded.
- [ ] Metadata contains no accuracy or performance claim.

### Quality gates

- [ ] Type check, lint, tests, and production build pass.
- [ ] Palette values are unchanged, enforced by a test.
- [ ] Both languages contain the same claims.
- [ ] The sample card contains no digits, currency, or real stock code.
- [ ] All three action states are tested, including a failed status request.
- [ ] Layout is checked at 320, 375, 500, 768, 820, 1023, 1024, 1440, and 1920 px.
- [ ] Each factual claim has a source in the repository.
- [ ] Before-and-after performance is recorded.

---

## 11. Prioritized Delivery Roadmap

### Owner decisions needed

| # | Decision | Recommendation |
|---|---|---|
| L1 | What is the Trader's current state, and what may be published? | Publish only a short, dated statement |
| L2 | How should someone without an account request access? | Name one contact channel, or say only that registration is closed |
| L3 | May the page include a qualitative sample card? | Yes, with an invented issuer and no figures |
| L4 | Should search engines index the page? | Not until the claims are fixed and the legal question is reviewed |
| L5 | Keep, define, or remove "13 indicators"? | Remove the number |

**Legal note:** The README leaves open whether graded Buy and Sell labels fit OJK rules for investment research providers. That question needs a qualified lawyer. Resolve it before promoting the page or opening registration to the public.

### Phase 0 — Correct the claims

**Goal:** Stop publishing statements that conflict with project records.

- [ ] Obtain decisions L1 and L5.
- [ ] Correct the Trader copy in both languages.
- [ ] Mark the debate as optional.
- [ ] State the counter-evidence rejection rule.
- [ ] Update the test that requires the old Trader sentence.

Deliverable: a small copy-only release that can ship before the redesign.

### Phase 1 — Repair layout and access

**Goal:** Make the current page readable and usable.

- [ ] Fix the illustration overlap below 1024 px.
- [ ] Add spacing below the hero note.
- [ ] Restore sign-in to the tablet header.
- [ ] Add registration-aware actions.
- [ ] Turn signed-out workspace links into descriptions.
- [ ] Make number markers circular.

Deliverable: the current design without its known defects.

### Phase 2 — Rebuild the story

**Goal:** Show the result and explain the method.

- [ ] Split the page into section components.
- [ ] Update the hero paragraph.
- [ ] Build the sample card.
- [ ] Add the confidence section.
- [ ] Correct the five layers and their drawings.
- [ ] Update navigation, limits, features, closing, and footer.

Deliverable: the complete revised landing page.

### Phase 3 — Metadata and delivery

**Goal:** Make the page fast to load and correct when shared.

- [ ] Obtain decision L4.
- [ ] Add metadata and the social preview.
- [ ] Pre-render the landing page.
- [ ] Correct crawler files, 404 responses, and font caching.

Deliverable: a page that can be read and shared without running the application first.

### Phase 4 — QA and launch

**Goal:** Ship with evidence, not assumptions.

- [ ] Complete the section 10 checks.
- [ ] Test on at least one real Android phone and one iPhone.
- [ ] Compare performance with the baseline.
- [ ] Review all claims once more on release day.
- [ ] Prepare rollback and run a post-release check.
- [ ] Add a record under `MEMORY/records/`, following project rules.

Deliverable: approved production release.

### Priority matrix

| Priority | Work item | Reason |
|---|---|---|
| P0 | Trader, debate, and evidence-source accuracy | Protects the page's credibility |
| P0 | Registration-aware actions | New visitors currently have no way forward |
| P0 | Illustration overlap | A section heading is hard to read on phones and tablets |
| P1 | Sample decision card | Shows the product's actual value |
| P1 | Confidence explanation | Prevents a serious misunderstanding |
| P1 | Tablet sign-in, metadata, and pre-rendering | Access, sharing, and speed |
| P2 | Active navigation state and spacing | Useful polish |
| P2 | Print layout | Small audience |

### Relationship to the existing revamp plan

`docs/superpowers/plans/2026-12-30-aidss-revamp.md` covers the signed-in application. This document covers only the landing page. The two can proceed separately, and both keep the current palette.

---

## 12. Acceptance Criteria

The landing page revamp is complete when:

1. A first-time visitor can explain what AIDSS produces after viewing the hero and sample card.
2. No statement conflicts with the code or the latest project record.
3. The Trader statement is confirmed by the owner and carries a date.
4. A visitor without an account is told plainly whether they can register.
5. Fundamentals and news appear in the explanation of the analysis.
6. The forecast and the debate are clearly marked as optional.
7. The page explains that confidence is not a probability of profit.
8. The sample cannot be mistaken for a real recommendation.
9. The illustration never covers text, from 320 to 1920 px.
10. Sign-in is available from the header at every width.
11. **Every color value matches the palette in section 5.2.**
12. Indonesian and English make the same claims.
13. Performance is measured before and after, with no regression.
14. The page has a correct title, description, and social preview.

---

## 13. Final Recommendation

Do not redesign AIDSS as a generic AI trading page, and do not replace its visual identity.

The strongest brand position is:

> **A research tool that shows the case against its own recommendation.**

The page already looks like that product. The work is to make its content equally rigorous:
- Accurate, dated claims.
- A readable sample of the result.
- A plain explanation of confidence.
- An honest path for people without an account.
- A layout that holds on every screen.

The most valuable investment is the sample decision card. It turns the headline from a promise into something a visitor can read.

**Recommended execution order:** correct claims → layout and access → sample card and confidence → corrected layers → metadata and pre-rendering → QA.

---

## 14. Source References

### Live sources

- Landing page: https://aidss.zedth.my.id/
- Sign-in page: https://aidss.zedth.my.id/login
- Registration status: https://aidss.zedth.my.id/api/auth/registration-status
- Crawler rules: https://aidss.zedth.my.id/robots.txt

### Repository sources

| Finding | Source |
|---|---|
| Page structure and header behavior | `frontend/src/pages/Landing.tsx` |
| Palette and illustration placement | `frontend/src/landing/landing.css` |
| Copy in both languages | `frontend/src/i18n/messages.ts` |
| Outdated Trader assertion | `frontend/src/pages/__tests__/Landing.test.tsx` |
| Default indicator set | `src/aidss/indicators/engine.py` |
| Confidence weights and ceiling | `src/aidss/recommendations/calibration.py` |
| Counter-evidence rule | `src/aidss/recommendations/rules.py` |
| Optional debate mode | `src/aidss/agents/engine.py` |
| Registration gate | `src/aidss/api/routes/auth.py` |
| No-order guarantee | `tests/test_architecture_constraints.py` |
| Trader connection and halted state | `CLAUDE.md`, `MEMORY/records/2026-12-17-master-key-permission.md` |
| Trader PAPER operation | `MEMORY/records/2026-11-23-atlas-spot.md`, `MEMORY/records/2026-12-17-release-3d409a6.md` |
| Previous landing redesign | `MEMORY/records/2026-11-16-landing-redesign.md` |
| Recorded performance | `MEMORY/records/2026-11-16-u-production-landing-measure.md` |
| Data-source and legal limits | `README.md` |
| Application revamp decisions | `docs/superpowers/plans/2026-12-30-aidss-revamp.md` |

**Status note:** The Trader's state is taken from records dated up to 17 December 2026 and was not checked on the server. Confirm it with the owner before publishing any replacement copy.
