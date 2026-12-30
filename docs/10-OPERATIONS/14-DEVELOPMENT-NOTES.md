# AIDSS development notes

Use the [README](../../README.md) for setup and a tour of the application. These notes explain how to trace a result from its inputs, diagnose missing data and check changes to the analysis platform.

## An issuer appears in Stock Picks but has no chart

The issuer directory, exchange session summaries and registered assets serve different purposes. A scan can rank an issuer from `daily_trading_summaries` before anyone creates an `Asset` for it. Per-asset analysis reads `historical_prices` for the registered asset and requested timeframe.

1. Check the exchange and normalized ticker. `GET /assets/search` distinguishes directory entries from registered assets.
2. `POST /assets/{ticker}/register` can register a known issuer and copy missing daily bars from stored sessions. Inspect `created` and `seeded_bars` separately. A successful registration can have no bars.
3. `POST /assets/{ticker}/ingest` asks the selected price provider for a date range. On a provider error it can seed from stored sessions. Look for `idx_trading_summary` and the explanation in `rejection_reasons`. Daily summaries cannot supply intraday history. If there is nothing to seed, the route returns 502 with provider details.
4. Check `fetched`, `inserted`, `updated`, `rejected` and the rejection reasons. The collector upserts by asset, timeframe and timestamp, so an overlapping refresh can update existing bars. It rejects nonpositive prices, inconsistent highs and lows, negative volume and extreme jumps. The jump comparison uses the last **accepted** close so one bad bar does not invalidate its neighbours.

For an empty *market scan*, check the session dates and the `market.trading_summary`, `market.scan` and `market.scan_chunk` jobs. An empty session response is recorded as closed. Importing the newest session queues a scan. Backfilling older dates alone may require a separate scan. A per-ticker price import cannot populate a whole-market screen.

The `market.summary_backfill` job only schedules imports. Its `sessions` argument sets the number of calendar days to look back, including the end date. The [handler](../../src/aidss/jobs/handlers.py) skips weekends and dates already present, then spaces the remaining jobs out using `available_at`. Check these jobs before assuming the scan has enough history. A scan date can also be later than the last trade in an illiquid share. Check `signals.as_of` for that issuer.

See [registration](../../src/aidss/collectors/registration.py), [validation](../../src/aidss/collectors/validation.py) and the [scan](../../src/aidss/monitoring/scan.py).

## Prices work but fundamentals are missing

Prices and financial statements have separate collection schedules and endpoints. The [composite adapter](../../src/aidss/plugins/adapters/market_composite.py) delegates each request to one configured provider. It does no automatic search across vendors. Fundamental rows record the underlying provider. Check `AIDSS_COMPOSITE_FUNDAMENTALS_PROVIDER` in both the API and worker.

- **Yahoo:** an unsuffixed IDX symbol normally gets `.JK`. Check the configured suffix before diagnosing a missing symbol. A chart response says nothing about access to `quoteSummary`, which can return 401. The adapter treats 401, 403 and unknown symbols as non-retryable; rate limits, transport errors and server errors can be retried.
- **IDX:** the statistics adapter supplies fundamentals and separate exchange datasets. It has no per-ticker quote or candle implementation. A refusal or changed payload is a provider failure. Check the response classification, pause repeated requests and use a permitted source with suitable coverage. The EODHD adapter is a keyed alternative for the fundamentals side.
- **Alpha Vantage:** inspect the body even on HTTP 200. `Error Message`, `Note` and `Information` can describe a bad request, quota exhaustion or an unavailable plan. Only retry transient conditions. A missing numeric field such as the string `"None"` is omitted. Analyst targets and ratings do not belong in reported company metrics.

`unsupported: true` on a successful fundamentals import means no coverage was returned. A provider failure instead carries an error and a `retryable` flag. Neither case warrants a placeholder financial value.

### IDX units and reporting periods

The [IDX mapping](../../src/aidss/plugins/adapters/market_idx.py) converts fields individually. Applying a single scale to a row corrupts per-share figures and ratios.

| Source fields | Stored meaning |
| --- | --- |
| `assets`, `liabilities`, `equity`, `sales`, `ebt`, `profitAttrOwner` | Billions of rupiah converted to rupiah by multiplying by 1,000,000,000. Net income uses profit attributable to owners. |
| `roa`, `roe` | Percentage points divided by 100 to obtain fractions. |
| `eps`, `bookValue` | Per-share amounts, kept at their original scale. |
| `per`, `priceBV`, `deRatio` | Ratios, kept at their original scale. |

`profitPeriod` includes minority interests. `npm` can use a different denominator from the margin implied by `profitAttrOwner / sales`. The mapping excludes both. Check the source definition and units before adding a provider field.

`fsDate` can describe a reporting date or a filing date. The adapter keys the period to the fiscal year end, using December if it cannot identify the month. A usable `fsDate` before that end gives `period_type=ytd`; on or after it gives `annual`. An unusable date is an error. Compare periods **and** bases: two year-to-date figures can cover different numbers of months, and a trailing twelve-month figure (`ttm`) uses a different window.

## An analysis is partial or has no recommendation

Inspect the stored result before starting another paid run. The [context builder](../../src/aidss/agents/context.py) loads up to 400 bars for the requested timeframe by default, up to 60 fundamental metric rows and up to 40 articles published in the last 30 days. Articles qualify through a direct asset link or an issuer tag. Check the data timestamp separately from the analysis generation time.

- **Skipped:** the analyzer lacked applicable inputs. Check the price timeframe, fundamental coverage, article dates and issuer tags. A long moving average can still be unavailable even if the chart has candles.
- **Failed:** check the recorded validation or provider error. Other analyzers can finish. A missing optional Kronos projection also leaves the other evidence usable. The explicit forecast endpoint distinguishes insufficient history (409) from unavailable model support (503).
- **No recommendation:** inspect `include_recommendation`, the successful analyzers and the recommendation failure reason. `GET /assets/{ticker}/recommendation` reads the newest analysis snapshot. It can return 404 even when an older run had a recommendation. Check the timeframe and mode on `GET /assets/{ticker}/analysis` before comparing runs.

**The chart still shows levels after a run without a recommendation.** `GET /assets/{ticker}/evidence` and `GET /assets/{ticker}/strategy` select the latest saved *recommendation* for the asset. That row can predate the latest *analysis*. Compare `analysis_result_id` on the strategy and analysis responses, plus `generated_at` on the [evidence chart](../../src/aidss/recommendations/evidence.py). The chart's timeframe selects the price bars. It does not restrict the recommendation lookup to that timeframe.

The [validator](../../src/aidss/prompts/validator.py) checks structured output and scans nested text for execution instructions. The [recommendation engine](../../src/aidss/recommendations/engine.py) supplies an initial calibration to the model, then recomputes balance from the nonblank factors in the response. The [rules](../../src/aidss/recommendations/rules.py) require counter-evidence and risks, check direction and enforce the confidence threshold. A correction can be retried. A persistently invalid recommendation is withheld.

To explain a score, inspect `confidence_basis.signals`, `components` and `explanation`. The [README calculation](../../README.md#how-confidence-is-calculated) uses only the eligible evidence sources. Changing `model_self_reported_confidence` cannot change that score. Inspect `target_price_method` and `suggested_stop_method` for the calculation behind a level. The two position readings and their invalidation conditions come from the [same stored stance](../../src/aidss/recommendations/strategy.py).

## A portfolio figure is missing or changed

Check `priced_positions` against `position_count` before comparing totals. For a holding without a last price, valuation uses its recorded cost and keeps its price and unrealised gain or loss unavailable. The portfolio withholds aggregate unrealised profit and loss when pricing is incomplete. Missing sector metadata goes into `unclassified` so the holding still contributes to the allocation.

The [metrics](../../src/aidss/portfolio/metrics.py) align daily log returns on shared timestamps. Correlation needs at least two series and 30 overlapping return observations. The [risk calculation](../../src/aidss/portfolio/risk.py) weights the return series before measuring volatility and drawdown. It renormalizes the weights of holdings with usable histories and reports exclusions in `unavailable`. Check the observation count after alignment. Historical 95% value at risk takes the fifth percentile; expected shortfall averages the observations at or below it. Both need at least 120 observations.

`GET /portfolio/analysis` recomputes figures and may return the last stored narrative. `POST /portfolio/analysis` requests a new interpretation. A [simulation](../../src/aidss/portfolio/simulation.py) takes absolute quantities for existing positions. An explicit quantity of zero removes a position in that scenario. The API returns 422 if the new allocation is empty or includes an unheld ticker. The simulation has no reference price for a new position. The saved holdings stay unchanged.

## News and knowledge search

For missing news, check which feeds are active, their scope, last error and failure count. Scheduled collection advances `last_fetched_at` on success. The [collector](../../src/aidss/news/collector.py) hashes the URL without its query string together with the trimmed, lowercased headline. Distinct URLs can still produce separate records. Sentiment is scored in batches. The collector discards individual scores that reference articles outside the batch and records a warning.

The [retrieval engine](../../src/aidss/rag/engine.py) splits text into chunks. BM25 ranks exact terms such as tickers. Vector similarity can find paraphrases within the same embedding model. Reciprocal rank fusion combines their positions because raw lexical and cosine scores use different scales. Inspect each rank separately when a result looks surprising.

- For a chat-only provider, leave `AIDSS_AI_EMBEDDING_MODEL` empty. BM25 still works. An embedding outage can leave text indexed without vectors; check the indexing report before re-fetching articles.
- Match `AIDSS_EMBEDDING_DIMENSIONS` to the model and the PostgreSQL vector columns. The default width is 1536. The [column type](../../src/aidss/db/base.py) also validates width on SQLite. A width change needs a schema migration and re-indexing. Even a same-width model change requires rebuilding the affected vectors to compare them in the same space.
- Fixture embeddings exercise storage and shape. Use judged queries with the intended model to evaluate paraphrase relevance.

## Jobs are waiting, duplicated or failing

Start with `GET /jobs/{job_id}`. Inspect `status`, `available_at`, `retry_count`, `last_error` and `result`. Administrators can inspect `/admin/queue` and `/jobs`. In development, `docker compose ps` and `docker compose logs api worker` distinguish a failed migration from a worker that never claimed a job. Keep logs private and redact sensitive values before sharing excerpts.

| Symptom | What to check |
| --- | --- |
| A second request returns the same job | Background analysis deduplicates by asset, timeframe, mode and UTC minute. The key omits other request options. Check `deduplicated` and the returned job ID. |
| Scheduled work never appears | Run a scheduler as well as a worker. Only the [lease holder](../../src/aidss/jobs/leader.py) schedules work. Check the lease, the schedule's next run and whether the schedule is enabled. A replacement can take over after expiry. |
| A job stays pending | Inspect `available_at`. A provider quota can defer work until reset. Failed attempts use capped exponential backoff. Permanent failures and exhausted retries move to `dead`. |
| A job stays running | Check the worker and scheduler. The scheduler reclaims abandoned claims after the lock timeout. Check for a slow provider call before submitting another job. |
| A completed analysis lacks a translation | `analysis.translate` is a separate job. Inspect its result and language. Translation changes prose only; incomplete output or prohibited instructions invalidate it. |

The [queue](../../src/aidss/jobs/queue.py) stores work in the same database transaction as the data that requires it. PostgreSQL workers claim rows with `FOR UPDATE SKIP LOCKED`. SQLite uses a conditional update and recheck. A SQLite run cannot verify PostgreSQL contention. If a handler invalidates its session, the worker can record failure in a fresh transaction.

The [fundamentals scheduler](../../src/aidss/jobs/handlers.py) prioritizes missing and stale data. The refresh handler [reserves quota](../../src/aidss/jobs/quota.py) atomically per source and UTC day in a separate transaction: rolling back a failed job cannot undo an outbound request. Deferral leaves the retry count intact. `AIDSS_FUNDAMENTALS_DAILY_QUOTA=0` removes the ceiling. The provider's own reset time may differ. This quota applies to scheduled refresh jobs; account for manual imports separately.

## Authentication, privacy and provider errors

Registration creates an investor. Use the [operator CLI](../../src/aidss/cli.py) for the first administrator. A repeated grant of the same role is a no-op; changes are audited. The [admin API](../../src/aidss/api/routes/admin.py) also lets an existing administrator change roles and checks for the last administrator before demotion. Keep an administrator available when using the CLI. Registration passwords need at least ten characters and must fit in 72 UTF-8 bytes.

Watchlist categories are named lists scoped to a user. An asset can appear once per list and in several lists. Scope moves and deletes through the owner's list, including non-default lists. [Search](../../src/aidss/api/routes/watchlist.py) uses case-insensitive matching on ticker, name, sector, category and note. Test with two owners and with the same ticker in multiple lists.

Administrators can use `GET /providers` to check registered adapters and settings-level selections. To trace an actual model call, check the stored provider and model plus the active rows in `ai_providers`. [Provisioning](../../src/aidss/llm/provisioning.py) builds bindings in priority order, skipping missing adapters and undecryptable credentials. With no usable bindings it falls back to settings. Review that fallback before changing providers. Rotating the analysis signing secret also affects decryption of stored provider credentials; plan to reconfigure them securely.

The router filters by task complexity and sensitivity. Portfolio and risk interpretation and journal reflection require a binding classified as self-hosted. High privacy also restricts other analysis calls. Check the binding in use: `AIDSS_AI_SELF_HOSTED` applies to the fallback provider. A provider saved in the database has its own `self_hosted` field. Only assert self-hosting for infrastructure under the operator's control.

For startup errors, distinguish a blank setting from a numeric zero. The [settings validator](../../src/aidss/config.py) treats blank `AIDSS_DAILY_AI_BUDGET` and selected optional API keys as unset. A blank embedding model explicitly disables embeddings. Other numeric fields can reject blank strings. Check which variables Compose actually forwards to both processes without printing their values.

| Direct API response | Diagnosis |
| --- | --- |
| 429 | Check the response detail for request throttling or a gateway budget refusal. `/admin/budget` reports daily estimates from recorded messages. Missing cost rates can understate spend. |
| 503 | No eligible provider, an open circuit or an unavailable dependency. An open circuit includes `Retry-After`. Check privacy and model eligibility before retrying. |
| 502 | All eligible model providers failed, or a data provider returned an error. Inspect the route and the upstream error classification. |

These [gateway mappings](../../src/aidss/main.py) apply to errors that escape the handler. An analysis can record a failure inside a successful response. Rate limiters and model circuit breakers have local state; adding replicas does not enforce a shared ceiling.

## Browser, proxy and API contracts

- **The page loads but requests fail.** [nginx](../../frontend/nginx.conf) resolves upstream services at request time. It strips `/api` for FastAPI and preserves `/trader/v1/` for the separate Trader. Both proxy paths translate upstream 502, 503 and 504 responses into service-specific JSON 503 responses. Compare the API logs with the proxied response. The development stack omits Trader, so its routes can report `trader_unreachable` while analysis works.
- **An asset page fails on refresh.** Keep [Vite](../../frontend/vite.config.ts) build assets under `/static/`. `/assets/:ticker` belongs to the browser router and needs the application fallback on direct navigation. Missing static files and unknown API paths should retain their own errors. Check `/api/ws/` separately for the WebSocket upgrade and idle timeout.
- **The TypeScript client is out of date.** Run `npm run api:types` in `frontend/` against the direct analysis API on port 7153. nginx blocks the proxied schema and documentation paths. Review `frontend/src/api/schema.d.ts`, then type-check. This script targets the analysis schema only. The default direct Uvicorn port for Vite development is 8000.
- **Clearing notifications hits the request limit.** Use `POST /notifications/read-all` to mark the current user's delivered notifications as read in [one database update](../../src/aidss/reporting/notifications.py). `GET /notifications` excludes read items by default. Set `include_read=true` to inspect the history.
- **The response type checks but a value is unreadable.** Inspect `bars`, `as_of`, `last_close` and the nested `indicators`, `levels` and `breakout` objects. MACD, Bollinger bands and Ichimoku have multiple components. Preserve the meaning of each field: prices, ratios and percentages require different formatting. Keep decimal money strings intact across JSON boundaries. Apply Indonesian or English number and date conventions only when displaying them.
- **A screen matches missing data.** Test missingness before comparing thresholds. A missing oscillator must not qualify as oversold. A screen score measures matched conditions. An alert describes an observed event and carries any related stance in `context`. Deduplicate by occurrence so a persistent condition does not trigger on every poll.

## Focused regression checks

From the repository root, pass the relevant paths to `python -m pytest`. The default marker selection excludes external endpoints and PostgreSQL. Use an isolated PostgreSQL test database for locking, vector and privilege checks.

| Concern | Tests under `tests/` |
| --- | --- |
| Service boundaries | `test_architecture_constraints.py`, `trader/test_guards.py` |
| Collection and units | `test_collector.py`, `test_registration.py`, `test_market_idx.py`, `test_market_composite.py`, `test_market_alphavantage.py` |
| Indicators and screens | `test_indicators_reference.py`, `test_indicators_properties.py`, `test_screener.py`, `test_market_scan.py`, `test_alert_signals.py` |
| Evidence and language | `test_recommendation_calibration.py`, `test_recommendation_engine.py`, `test_strategy.py`, `test_evidence.py`, `test_stored_translations.py` |
| Personal data and risk | `test_security.py`, `test_sharing.py`, `test_portfolio_metrics.py`, `test_api_portfolio_intelligence.py` |
| Retrieval and providers | `test_news_ingestion.py`, `test_rag.py`, `test_retrieval_quality.py`, `test_gateway_errors_surface.py` |
| Scheduling and routing | `test_jobs.py`, `test_quota.py`, `test_postgres_integration.py`, `test_frontend_routing.py` |
