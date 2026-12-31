# Custom dashboard (2026-12-31)

**Spec:** `docs/superpowers/specs/2026-12-31-custom-dashboard-design.md` (owner decisions recorded there).

## Built

- `/dashboard` with five widgets: watchlist, portfolio and risk, market overview, alerts, stock picks. Show, hide and
  reorder with buttons. A hidden widget makes no request.
- `GET`/`PUT /me/dashboard`, table `dashboard_layouts`, additive migration `d4f8a1c6e290`.
- Listed on the landing page and in the README.
- Unused translation strings removed, to keep first-load JavaScript under the 175,550-byte check.

## Checked

Typecheck, lint, frontend tests, build, `check-build.mjs`, Python dashboard, frontend-source and architecture tests.

## Not checked

The page in a browser at 390 and 1440 px (Phase 9), the migration on PostgreSQL. Not deployed.
