# AIDSS analysis web app: browser QA (2026-12-31)

**Task:** Phase 9 of `docs/superpowers/plans/2026-12-30-aidss-revamp.md`. Done by two agents on separate screens, then merged.

## Method

Headless Chrome against the built app and a mock `/api` server, at 390x844 and 1440x900, Indonesian and English, mouse-free keyboard paths, and injected API errors.

## Screens

- Login, navigation, ticker search, market overview, watchlist, portfolio, journal, Trader pages (layout only).
- Asset tabs, stock picks, monitoring, notifications, settings, landing page.

## Fixed

Among others: the profile page stayed on loading after an API error; saved cron schedules showed as not scheduled; the notification panel ran off the screen on phones; closing a dialog dropped keyboard focus; many controls were under 44 px. Full list in the two fix commits.

## Checked on the merged result

Typecheck, lint, 354 frontend tests, build and `check-build.mjs` in both languages. Initial JavaScript 173,978 bytes gzipped.

## Not checked

Real backend data, live WebSocket messages, real AI agent or Kronos output, physical phones, screen readers, nginx. Nothing is deployed.
