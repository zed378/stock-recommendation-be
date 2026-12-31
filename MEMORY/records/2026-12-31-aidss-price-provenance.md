# Decision and alert price provenance

- **Date:** 2026-12-31
- **Task:** [Analysis revamp, Phase 3](../../docs/superpowers/plans/2026-12-30-aidss-revamp.md#phase-3-data-provenance-and-freshness)
- **Author:** OpenCode
- **Status:** Verified locally. No commit or deployment.

## What changed and why

A settlement can use a later close, and a second poll can see the same price from a different feed.
Neither observation identifies the price behind the original decision or alert.

- `api/routes/analysis.py` reads entry metadata for the listed or settled decisions in one query
  against their linked analyses, scoped to the same asset. A missing link leaves the fields unknown.
- `monitoring/poller.py` and `monitoring/alerts.py` save the observed quote's metadata in the alert
  context at creation. `api/routes/market.py` returns it as top-level fields, keeping the
  public rule context unchanged. No migration or historical backfill was needed.
- `domain/types.py` distinguishes a reported timestamp, a session date and an unknown time. The Yahoo
  and Alpha Vantage adapters mark their fallback times so alerts omit them. The delay flag describes
  the feed's capability at the original poll. Actual quote latency remains unmeasured.
- `api/schemas.py` and `frontend/src/api/schema.d.ts` expose the three nullable fields. A second
  generation from a local FastAPI OpenAPI dump matched the TypeScript file byte for byte.

## Tests

New assertions failed before implementation. The final offline Python run passed 330 tests in
`test_trading_agents`, `test_monitoring`, `test_alert_batches`, `test_alert_signals`, `test_agenda`,
`test_market_alphavantage`, `test_market_yahoo`, `test_market_composite`, `test_api_analysis`,
`test_evidence` and the unchanged `test_architecture_constraints`.

Key regressions:

- `test_trading_agents_mode_runs_full_debate_and_logs_decision`
- `test_decision_provenance_follows_the_linked_analysis_through_settlement`
- `test_alert_keeps_the_original_quote_across_duplicate_polls`
- `test_legacy_alert_and_agenda_source_do_not_borrow_a_price`
- `test_alert_preserves_the_time_precision_reported_by_the_provider`
- `AssetDetail.test.tsx` and `MarketFreshness.test.tsx` check entry and alert rows alongside legacy rows.

`ruff check src tests`, frontend typecheck, lint and production build passed. The initial Vitest run
had 11 failures (nine timeouts and two asynchronous Portfolio assertions). All 356 tests in 39 files
passed with two workers and again with the default `npm run test -- --pool=vmThreads`. No test
timeouts changed. jsdom emitted its canvas warnings. `ruff format --check` flagged pre-existing
differences in seven files. Ruff found no formatting changes in the edited ranges.

## UI checks

Headless Chrome used local build files and mocked responses in English and Indonesian.

- PASS: `AssetDecisionsTab` and `Monitoring` reuse `Freshness`. The two labels in `messages.ts` identify the price next to the figures and keep the existing layout and typography.
- PASS: Entry and observed prices showed their own sources and times. The session date stayed intact in Jakarta and Los Angeles. Legacy rows showed explicit unknowns.
- PASS: Long source names wrapped at 390 and 1440 px with zero horizontal overflow in the page, row and metadata strip.
- PASS: Tab and Enter opened decision details. Tab and Space selected an alert. The static labels add no focus stops.
- PASS: Both mobile views showed loading, error, keyboard retry and empty states.
- PASS: `DesignTokens.test.ts` checked the existing text colors against a 4.5:1 minimum. Delay has a text label as well as a color cue. No motion, assets, controls or runtime dependencies were added.

## What was not determined

The tests used SQLite and fixture feeds. The decision query compiled for PostgreSQL but was not run
against it. No live provider, production data, physical phone or screen reader was checked. The first
Vitest failure did not recur; its cause remains unconfirmed. The landing page claims still apply.
Trader, permissions and exchange behavior are unchanged.

## References

- [Original gap](2026-12-31-aidss-revamp-docs.md#what-surprised-me)
- [Storage](../../docs/03-DATA-MODEL/06-DATA-RETENTION-AND-PROVENANCE.md#analysis-platform-price-provenance)
- [API](../../docs/07-API-CONTRACTS/03-ANALYSIS-PLATFORM-API.md#3-additive-price-provenance-fields)
- [User interface](../../docs/04-UX-UI/04-ANALYSIS-PLATFORM-REVAMP.md)
