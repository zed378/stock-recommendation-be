# Custom dashboard (design)

Decisions by the owner, 2026-12-31:

- A new page `/dashboard`. The landing page after sign-in does not change.
- The user chooses which widgets show and orders them with up/down buttons. No drag-and-drop, no new libraries.
- The layout is stored on the server, per account (additive migration and endpoint).
- First version widgets, all from data that already exists: watchlist (last price and change), portfolio and risk
  (value, concentration, drawdown, VaR), market overview (advancers/decliners, top movers, sectors),
  alerts and latest stock picks.

Choices left to the builder (not owner decisions):

- A user with no stored layout sees all widgets in the order above.
- The stored layout is an ordered list of known widget ids. The server rejects unknown ids and duplicates;
  an id that no longer exists in a stored row is ignored on read.
- Each widget has its own loading, empty and error state, shows source and data time with the shared `Freshness`
  component where it shows prices, links to its full page, and never shows a missing figure as zero.
- A hidden widget makes no request.

Not in this version: resizing, several dashboards, issuer comparison, sharing.
