# Owner decisions on codex-brief.md (2026-12-31)

These override the brief where they differ.

1. **Palette:** the brief's palette applies to public pages only (landing, login, register). The signed-in app is
   unchanged. Tokens: `frontend/src/design-system/tokens.css`. Do not use `champagne`, `teal`, `text-muted` or
   `negative` as text on `ivory` or `paper`; use the `-ink` and `-light` variants.
2. **Hero wording:** follow the brief exactly, including the uppercase eyebrow `INVESTMENT INTELLIGENCE PLATFORM`
   and the `Explore the platform` button. The owner accepts this as an exception to antislop R-09 and R-15. No other
   uppercase labels or generic buttons.
3. **Demo data:** a fictional issuer with a code that cannot be a real IDX ticker (`DEMO-A`, never four letters),
   sample figures, and a visible `ILLUSTRATIVE DATA` / `DATA ILUSTRASI` label on every demo.
4. **AIDSS Trader:** removed from the landing page. No Trader or crypto wording on it.
5. **Branding follow-up:** the owner requested project-wide integration of the selected Decision Lens kit in `design/branding`. Use its primary artwork on light surfaces and reverse artwork on dark surfaces, including authenticated navigation, browser/app icons and output branding. This expands the icon scope; authenticated page colours and behavior remain unchanged.

Also in force from the project: `noindex` stays; first-load JavaScript of `/` stays at or below 175,550 bytes
gzipped (today 175,245), so load demos lazily; no new dependencies; all text in Indonesian and English through
`i18n/messages.ts`; no backend changes; no em dash in UI text.
