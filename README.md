# AIDSS: AI Investment Decision Support Platform

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="design/branding/logo-horizontal-reverse.svg" />
  <img src="design/branding/logo-horizontal.svg" alt="AIDSS" width="224" height="64" />
</picture>

AIDSS helps investors research shares listed on the Indonesia Stock Exchange (IDX) and review the risk in portfolios they maintain themselves. It brings together market sessions, price history, financial statements and news. You can trace a stock from a market screen to its chart, inspect the evidence for and against a recommendation, then see how a hypothetical change would affect your holdings.

**The analysis platform cannot place orders.** It has no broker connection, order endpoint or execution engine. Its calculations, model commentary and simulations leave the investment decision with the reader.

This repository also contains two separately operated crypto components. [AIDSS Trader](#aidss-trader) implements rule-based strategies and risk controls for Indodax spot markets. The [signal worker](#crypto-signal-worker) screens USDT pairs and can send candidates to CryptoSpike. Neither receives orders from the stock analysis platform.

[Research workflow](#research-workflow) · [Confidence](#how-confidence-is-calculated) · [Data sources](#data-sources-and-coverage) · [Architecture](#architecture-and-repository-layout) · [Configuration](#configuration) · [Run locally](#run-locally) · [Tests](#tests-and-checks) · [Deployment](#deployment-and-operations)

## Research workflow

### Find a company to investigate

**Market Overview** summarizes a stored IDX session: advancing and declining shares, trading totals, movers and sector performance. Check the session date, issuer counts and exclusions. A session with unusually low coverage can look like a quiet market.

**Stock Picks** ranks issuers from the latest market scan. It uses stored exchange summaries and requires at least 60 usable daily bars per issuer. A watchlist filter narrows that same scan.

- Choose `1d`, `7d`, `14d` or `30d` to change the set of screening rules. The horizon gives no deadline for a price move.
- The score adds the weights of the conditions met. The maximum excludes conditions the scan could not evaluate. For example, a share can have enough history to appear in the scan but too few bars for a 200-day moving average. Check which conditions were measurable before comparing scores.
- Proximity to the IDX upper price limit measures how much of the upward band the latest close has used relative to the previous close. Neither this measure nor the score predicts a return.

Use **Screen Builder** to preview, save and schedule your own rules over supported fields. Add interesting companies to named watchlists with notes. **Monitoring** checks watched assets and reports observations such as unusual volume, a level crossing or a change in trend. An alert can link back to a stance and its evidence. Receiving an alert does not refresh the underlying analysis.

The **Dashboard** collects short views of the watchlist, portfolio risk, market overview, alerts and the latest stock picks. Each account chooses which of them appear and in what order, and the choice follows the account to other devices.

### Inspect one asset

1. Search by ticker or company. A company in the issuer directory may still need registration for per-asset analysis. Registration can reuse stored daily exchange sessions.
2. Choose a timeframe and load price history. The collector validates open, high, low, close and volume (OHLCV) bars. The indicator engine computes moving averages, RSI, MACD, Bollinger bands, average true range (ATR), trend strength, volume measures, support, resistance and breakouts.
3. Check company fundamentals separately. Read the fiscal period and reporting basis alongside each figure. Review recent news, its source and publication date. A missing statement or an empty news window limits the conclusions available.
4. Run **standard analysis** or choose **TradingAgents** for a debate. The dashboard queues the work so a long model call can finish after the initial request returns. Review the result, including any skipped or failed parts, before relying on the summary.
5. Compare the supporting and conflicting factors with the levels on the evidence chart. The strategy view explains the same stance for someone who already holds the asset and someone who does not. Each reading includes conditions that would invalidate it. Check the date: if the latest run produced no recommendation, these views can still refer to an earlier one.

### Check the portfolio impact

Enter quantities and average costs for long holdings. AIDSS calculates weights by holding and sector, concentration, diversification, correlations, volatility, drawdowns, historical value at risk (VaR) and expected shortfall. To compare allocations, enter hypothetical **final quantities** for existing holdings. You can resize or remove positions as long as at least one remains. The simulation leaves your saved portfolio unchanged.

Check coverage before interpreting a total. A position without a stored price contributes its recorded cost to the valuation. Its last price stays missing, and the platform withholds aggregate unrealised profit and loss if any holding is unpriced. Risk calculations use the holdings with usable histories and report exclusions. Correlations need 30 overlapping return observations. Historical 95% VaR and expected shortfall need 120. These statistics describe the observed sample.

### Keep and revisit the evidence

- Ask about a company in learning, research or knowledge-base chat, or use market chat for questions across issuers. Search indexed news and documents for relevant passages.
- Set investment preferences and a risk profile, record decisions in the journal and request a reflection. Check the agenda and notifications for events to revisit.
- Read asset and portfolio reports as JSON or Markdown. Share a watchlist or analysis with a named account and revoke access when needed.
- The dashboard supports Indonesian and English. A translation renders the stored analysis in the other language. Its stance and measured figures stay attached to the original run.

## How an analysis becomes a recommendation

The [analysis engine](src/aidss/agents/engine.py) builds a snapshot from stored candles, calculated features, fundamentals, recent articles and relevant investor context. It uses measured market activity to help select the model tier. The indicator, recommendation and portfolio engines calculate the financial figures. Language models interpret the supplied evidence and propose a stance.

In `standard` mode, market, technical, fundamental and news analyzers work on the inputs available to each. A summary combines successful readings. A missing input results in a **skip** with a reason. A provider or validation error can produce a **failure** while other parts finish. If no analyzer produces output, the background job fails. A run can also finish without a recommendation.

`trading_agents` adds social context, a debate between bullish and bearish interpretations, a research review, a proposal and a risk discussion from three perspectives. The decision log can compare a prior view with subsequent daily closes and carry lessons into later reviews. The proposal and debate stay in the analysis record. They have no connection to order submission in AIDSS Trader.

**Kronos** is an optional time-series model. It projects OHLCV bars from at least 20 historical candles. The forecast can be requested separately or included as technical context. If the projection is unavailable, the rest of the analysis can continue. Projected bars are estimates and must stay distinct from observations.

The [recommendation engine](src/aidss/recommendations/engine.py) validates the response structure, rejects instructions to execute trades and checks the label against the [evidence rules](src/aidss/recommendations/rules.py). The six labels are `strong_buy`, `buy`, `watchlist`, `hold`, `reduce` and `sell`. A recommendation includes its horizon, reasoning, supporting and conflicting factors, risks and bullish and bearish scenarios. A directional label cannot oppose unanimous directional evidence. `strong_buy` and `sell` require calibrated confidence of at least 70. If correction fails, the engine withholds the recommendation.

| Stance | Reference target | Suggested stop |
| --- | --- | --- |
| `strong_buy`, `buy` | Nearest confirmed resistance above the last close | Last close minus twice the 14-period ATR |
| `watchlist`, `hold` | No directional target | No directional stop |
| `reduce`, `sell` | Nearest confirmed support below the last close | Last close plus twice the 14-period ATR |

Each level needs its own calculation basis. For example, a chart can have a usable ATR but no confirmed resistance above the close. In that case a positive stance can have a suggested stop while its target remains unavailable.

### How confidence is calculated

**Confidence measures evidence quality and consistency. It is not a probability of a price rise, a successful trade or a particular return.** A high score can accompany a negative stance. The model's self-rating is stored separately and contributes nothing to the calculation.

The [calibration code](src/aidss/recommendations/calibration.py) combines three components, each on a scale from 0 to 1:

| Component | Calculation |
| --- | --- |
| Coverage | Technical evidence has weight 0.45, fundamentals 0.35 and news 0.20. Each earns its full weight for sufficient data, half for partial data and none for missing or insufficient data. Missing sources keep their place in the denominator. |
| Agreement | Among usable sources, take the fraction with the most common direction: bullish, neutral or bearish. One usable source scores 0.5; none scores 0. News sentiment from −0.2 through +0.2 counts as neutral. |
| Balance | Count nonblank supporting and conflicting factors in the proposed recommendation. With no conflicting factor, balance is 0 and validation rejects the recommendation. Otherwise balance is `0.5 + 0.5 × smaller count / larger count`. |

```text
confidence = round(min(95, 100 × (0.40 × coverage + 0.40 × agreement + 0.20 × balance)), 1)
```

**Why one source cannot support the strongest labels:** sufficient technical data alone earns 0.45 for coverage and 0.5 for agreement. Even with a balance of 1, confidence reaches only `100 × (0.18 + 0.20 + 0.20) = 58`, below the threshold of 70. Market commentary, debate turns and forecasts have no additional votes. The saved `confidence_basis` includes the component scores, source directions, sufficiency and an explanation.

## Data sources and coverage

| Input | Source and limits |
| --- | --- |
| IDX market sessions | The IDX adapter collects issuer and daily trading data for the directory, overview, market scan and foreign-flow history. A session summary represents a trading day. Coverage can vary by date and issuer. |
| Price history and quotes | The development Compose configuration uses Yahoo Finance for prices through `composite`. Unsuffixed IDX tickers normally receive `.JK`. The adapter treats public equity quotes as delayed, typically by about 15 minutes. The delay can vary, and polling more often cannot remove it. |
| Financial statements and ratios | The default Compose combination uses IDX statistics for fundamentals. The keyed EODHD adapter can supply fundamentals separately. Yahoo may refuse fundamentals even when prices work. Year-to-date and full-year figures cover different periods. |
| Other markets | Alpha Vantage and Finnhub adapters are available subject to symbols, credentials, plan limits and supported timeframes. Alpha Vantage has limited applicability to IDX fundamentals. Provider selection alone cannot create coverage. |
| News and reference material | Configured RSS and Atom feeds, issuer tags, per-asset schedules and indexed documents supply text. Search uses BM25 and, when available, vector similarity. Coverage depends on the feeds and documents actually indexed. |
| Optional context | Vendor enrichment can request StockTwits and Reddit posts, FRED macroeconomic data and SEC EDGAR company facts where applicable. TradingAgents enables this enrichment. These sources can be sparse for Indonesian issuers. |
| Fixtures | The `fixture` adapters provide synthetic development inputs and scripted model responses. Keep these in a separate development database. They provide no evidence about an issuer, forecast accuracy or strategy performance. |

Check `data_source`, `latest_data_at` and `is_delayed` where available. An unknown delay means the feed's timeliness was not recorded. A recent analysis can use old bars. **Keep unavailable figures missing and preserve the reason**: insufficient history, missing coverage and a failed request have different remedies. A measured zero has a separate meaning.

## AIDSS Trader

[AIDSS Trader](src/aidss_trader/) is a separate service for Indodax spot pairs quoted in IDR. It has its own process, operator API, database schema, roles and migrations. Its code includes a connector, deterministic strategies, backtests, paper simulation, approvals, risk checks, an order manager, an exit monitor, a ledger, reconciliation, audit records and a kill switch.

**Operating status:** a fresh installation starts `HALTED`. The documented deployment has run in `PAPER`. Indodax checks cover public data and authenticated read-only requests. Order creation and cancellation have been tested only against a mock exchange. Funded trading remains unverified and release checks remain open. Check `/trader/v1/status` and the strategy settings for the current state of a particular installation.

The service state and a strategy's mode answer different questions. `HALTED` blocks new strategy decisions. When the service is running, each registered strategy version has its own mode:

| Mode | Behaviour implemented in the service |
| --- | --- |
| `PAPER` | Simulate fills, costs, slippage, stops and exits on subsequent candles using the owner's cost settings. Paper intents stay off the exchange. Backtests replay historical candles and are recorded separately. |
| `APPROVAL` | Present an eligible entry to the operator for approval or denial. Approval still requires risk checks. Exit signals do not wait for entry approval. |
| `AUTO` | The eligible reference strategy can submit through the Risk Engine and order manager without per-entry approval. Promotion requires owner action, configured thresholds and supporting evidence. |

The reference strategy uses exponential moving averages for trend, ADX for strength and ATR for stop distance. User-defined strategies are confined to `PAPER`. The Indodax signal builder evaluates explicit entry and exit rules on four-hour or daily candles. A separate optional [review worker](src/aidss_signals/indodax_builder.py) supplies Kronos and AI reviews. Builder paper entries require fresh, passing reviews for the exact strategy version, candle and input data. Exits do not wait for models. Builder backtests evaluate the rules alone.

Every order must pass the Risk Engine. Models can provide context or veto an entry; they cannot create, size, price or submit an order. Missing required limits or an incomplete account snapshot block entries. An order whose submission outcome is uncertain enters `UNKNOWN`. The service queries the exchange to resolve it. Reconciliation treats exchange records as authoritative.

Automatic circuit breakers can halt or cancel. Halting does not liquidate holdings. The kill switch reserves `FLATTEN` for an explicit operator action with additional authentication. Stops run in the service, so an outage can interrupt protection. There is no withdrawal client.

## Crypto signal worker

The [signal worker](src/aidss_signals/) screens Binance spot USDT pairs using public market data. The daily screen requires at least 201 closed daily candles per pair and enough data to evaluate every selected Stock Picks criterion. It calculates price levels, checks the BTC trend and sends qualifying candidates for AI review up to a configured call limit. A failed review or an exhausted call budget prevents publication of that candidate.

- **Pair selection:** in environment mode the worker is disabled unless `AIDSS_SIGNALS_ENABLED` is true. By default it selects up to five eligible pairs by 24-hour quote volume. You can change that count and supply a fixed list. The minimum volume applies to both groups. The [configuration](src/aidss_signals/config.py) requires a liquidity threshold, horizons, a minimum score ratio, stop and target parameters, and AI review limits.
- **Review without publishing:** the default mode, `SHADOW`, records decisions without broadcasting. `python -m aidss_signals once` runs a single configured pass and logs the results without publishing. An enabled pass can still contact data and model providers.
- **Scheduled publication:** `python -m aidss_signals serve` runs the scheduler. Environment-based `PUBLISH` requires explicit confirmation and a client token. CryptoSpike connects to the worker's authenticated Socket.IO server, receives `new_signal` and can return `signal_ack`. The receiver controls any subsequent action. An acknowledgement alone says nothing about a fill.
- **Database mode:** with `AIDSS_SIGNALS_DATABASE_URL` set, `serve` reads operator settings and stores scans, candidates and acknowledgements in dedicated tables. This mode also supports four-hour scans and simulated outcomes. Without a configured receiver server, publication falls back to `SHADOW`.

The USDT screen places no orders. Its CryptoSpike handoff is separate from the Indodax review worker and from the analysis dashboard's stock alerts.

## Architecture and repository layout

The React and TypeScript frontend calls a FastAPI analysis service. The API and a separate Python worker share PostgreSQL through SQLAlchemy. The API enqueues long jobs in the database. A scheduler lease selects one process to enqueue recurring work, and workers claim jobs independently. PostgreSQL events can reach signed-in users through `/ws/events`. The database also stores analysis snapshots, model usage, personal records and search indexes. pgvector supports embeddings.

| Path | Responsibility |
| --- | --- |
| [src/aidss/api](src/aidss/api/), [db](src/aidss/db/), [security](src/aidss/security/) | HTTP contracts, persistence, authentication, permissions and ownership checks. |
| [collectors](src/aidss/collectors/), [plugins](src/aidss/plugins/), [indicators](src/aidss/indicators/) | Provider adapters, validation, normalization and deterministic calculations. |
| [agents](src/aidss/agents/), [llm](src/aidss/llm/), [prompts](src/aidss/prompts/), [recommendations](src/aidss/recommendations/) | Analysis context, model routing, output checks, calibration and evidence. |
| [market](src/aidss/market/), [screener](src/aidss/screener/), [monitoring](src/aidss/monitoring/), [picks](src/aidss/picks/) | Session summaries, screen criteria, alerts and historical screen evaluation. |
| [portfolio](src/aidss/portfolio/), [news](src/aidss/news/), [rag](src/aidss/rag/), [forecasting](src/aidss/forecasting/) | Portfolio calculations, news processing, retrieval and Kronos projections. |
| [jobs](src/aidss/jobs/), [realtime](src/aidss/realtime/), [reporting](src/aidss/reporting/) | Background tasks, scheduling, events, reports and notifications. |
| [frontend/src](frontend/src/) | Pages, API clients, localization and the separate Trader operator interface. |
| [src/aidss_trader](src/aidss_trader/), [src/aidss_signals](src/aidss_signals/) | Indodax service and independently launched signal and review workers. |
| [alembic](alembic/), [alembic_trader](alembic_trader/), [deploy](deploy/), [tests](tests/) | Separate schema histories, deployment files and automated checks. |

The browser uses `/api/` for analysis and `/trader/v1/` for Trader. The frontend proxy removes the `/api` prefix and preserves the Trader path. Trader verifies operator identity through the analysis API's `/auth/me` and enforces its own permissions. The [architecture tests](tests/test_architecture_constraints.py) guard the analysis package against execution code, routes and tables.

## Configuration

The [analysis settings](src/aidss/config.py) read `AIDSS_` environment variables and, by default, `.env` in the working directory. Process variables take precedence. `AIDSS_ENV_FILE` selects another file; an empty value disables dotenv loading. Compose uses `.env` for substitution and passes only settings declared in the [Compose file](docker-compose.yml). Use [.env.example](.env.example) as a list of names. Copying it unchanged would select `yahoo` directly and override the market defaults below.

| Setting | Direct Python default | Development Compose default |
| --- | --- | --- |
| `AIDSS_MARKET_DATA_PROVIDER` | `fixture` | `composite` with `yahoo` prices and `idx` fundamentals |
| `AIDSS_NEWS_PROVIDER` | `fixture` | `rss` |
| `AIDSS_AI_PROVIDER` | `openai_compatible` | `openai_compatible` |
| `AIDSS_AI_EMBEDDING_MODEL` | `text-embedding-3-small` | Empty, for lexical search only |
| `AIDSS_KRONOS_PROVIDER` | `huggingface`, CPU inference | Uses the Python default; the root file does not forward Kronos settings |

- **Database and storage:** `AIDSS_DATABASE_URL` selects the database for direct Python processes and analysis migrations. Root Compose supplies its own development connection. Keep `AIDSS_LOCAL_STORAGE_ROOT` accessible to the API and worker. Use a private `AIDSS_JWT_SECRET` shared by those processes. Keep credentials and local environment files out of version control.
- **Market and news:** `AIDSS_COMPOSITE_PRICE_PROVIDER` and `AIDSS_COMPOSITE_FUNDAMENTALS_PROVIDER` select the two parts of `composite`. Configure news feeds, issuer synchronization and scan schedules in administration. Check provider allowances before enabling backfills.
- **Models:** configure `AIDSS_AI_PROVIDER`, `AIDSS_AI_BASE_URL`, `AIDSS_AI_CHAT_MODEL` and, where required, `AIDSS_AI_API_KEY`. The gateway also supports Anthropic, Gemini and fixtures. Active, usable provider entries configured by an administrator take priority over the settings fallback. The router considers task complexity, privacy and priority. Sensitive portfolio, risk and journal calls require a provider classified as self-hosted. Set `AIDSS_AI_SELF_HOSTED` only for a service you control.
- **Costs and limits:** review `AIDSS_FUNDAMENTALS_DAILY_QUOTA`, `AIDSS_RATE_LIMIT_PER_MINUTE`, `AIDSS_AI_TIMEOUT_SECONDS` and `AIDSS_DAILY_AI_BUDGET`. Check estimated spend in `/admin/budget` and set limits at the provider as well. Estimates depend on recorded usage and configured prices.

For a **direct Python development run** with synthetic inputs, these non-sensitive settings select the fixtures and skip the optional forecast inside analysis:

```dotenv
AIDSS_MARKET_DATA_PROVIDER=fixture
AIDSS_NEWS_PROVIDER=fixture
AIDSS_AI_PROVIDER=fixture
AIDSS_AI_EMBEDDING_MODEL=
AIDSS_KRONOS_PROVIDER=fixture
AIDSS_KRONOS_IN_ANALYSIS=false
```

Use a fresh development database. These settings do not isolate the entire application from the network. The IDX session importer and optional vendor enrichment have separate data sources. Scheduled tasks, enabled providers and model downloads can make external requests. Use the default test suite for isolated verification.

The [Trader settings](src/aidss_trader/config/settings.py) and the signal worker's `AIDSS_SIGNALS_` options read the process environment directly. Pass them explicitly to the relevant service. The Trader stores operator-defined risk limits in its own database schema.

## Run locally

### Development stack with Docker Compose

Use Docker with a recent Compose v2 release. Review the configuration first, especially the external providers and published development ports. From the repository root:

```sh
docker compose up -d --build
docker compose ps
```

The root stack exposes PostgreSQL 16 with pgvector on port **5432**, the analysis API on **7153** and the dashboard on **5173**. The API runs `alembic upgrade head` before Uvicorn starts. The worker waits for the API health check and has no published port. Open the dashboard on local port 5173. Check `/api/health` through the dashboard or `/health` on the direct API; inspect both `status` and `database` in the response.

This stack omits Trader and the crypto workers. The dashboard can load while an upstream service is unavailable. Use `docker compose logs api worker` to diagnose startup and `docker compose down` to stop the stack while keeping the named volumes.

### Run the processes from source

Use Python 3.11 or newer, PostgreSQL with pgvector, and npm with a compatible Node.js release. For Node 22, use **22.22.2 or later in that series** to satisfy the [locked frontend dependencies](frontend/package-lock.json). The following commands assume a POSIX shell in the repository root. On Windows, activate the environment with `.\.venv\Scripts\Activate.ps1` in PowerShell. Use the same environment and database settings in each Python terminal.

```sh
python -m venv .venv
. .venv/bin/activate
python -m pip install -e ".[dev]"
docker compose up -d --wait postgres
alembic upgrade head
python -m uvicorn aidss.main:app --reload --port 8000
```

The database command starts only the development database. Skip it if `AIDSS_DATABASE_URL` already points to a prepared development database. The migration requests the `vector` extension; have a database administrator install it first if the migration role lacks permission.

In a second activated terminal, start the worker and scheduler:

```sh
python -m aidss.jobs
```

Use `python -m aidss.jobs --worker` to process queued jobs without scheduling recurring imports, or `python -m aidss.jobs --scheduler` to run only the scheduler. For optional model inference install `python -m pip install -e ".[kronos]"`. The first use can download model weights. The Socket.IO worker uses `python -m pip install -e ".[signals]"`.

In another terminal, start Vite:

```sh
cd frontend
npm ci
npm run dev
```

Vite defaults to port 5173 and forwards analysis calls to port 8000 and Trader calls to 8001. `VITE_API_TARGET` and `VITE_TRADER_TARGET` override the targets. When using Vite with the containerized API, account for its published port 7153 and leave port 5173 free for Vite.

### First account and first analysis

The first account can register even if general registration is closed. New accounts receive the `investor` role. To bootstrap an administrator, replace `EMAIL` with the registered address on the intended installation:

```sh
python -m aidss.cli list-users
python -m aidss.cli grant-admin EMAIL
```

In Compose, prefix each command with `docker compose exec api`. Administrators manage accounts, providers, schedules and audits. The `trader` role has viewer-level permissions in the analysis platform. When Trader is connected, both `admin` and `trader` have operator permissions there; `investor` and `viewer` have view access only.

Sign in, choose an issuer, load daily prices and run standard analysis. On an empty database you can also use the direct FastAPI documentation at `/docs` on the API port. The following paths are relative to that API. Sign in through `POST /auth/login` and use the returned bearer token for authenticated requests.

| Request | What to inspect |
| --- | --- |
| `POST /assets/{ticker}/ingest` with `{"timeframe":"1d","days":365}` | Creates or finds the asset and imports bars. Check the provider, accepted data and rejection reasons. |
| `GET /assets/{ticker}/indicators` | Check the input date, available history and indicator values. |
| `POST /assets/{ticker}/fundamentals/ingest` | Optional. Check for missing provider coverage. |
| `POST /assets/{ticker}/analysis/background` with `{"timeframe":"1d","mode":"standard"}` | Returns a job ID and poll path. `POST /assets/{ticker}/analysis` runs synchronously for callers that can wait. |
| `GET /jobs/{job_id}` | Inspect status and any failure reason. Translation can finish later in a separate job. |
| `GET /assets/{ticker}/analysis` and `GET /assets/{ticker}/recommendation` | Read the latest stored result without calling the model again. A run without a recommendation leaves the second endpoint with no result. |

For **whole-market coverage**, an administrator can queue `POST /admin/issuers/sync` for the directory, `POST /admin/market/fetch` for the current session and `POST /admin/market/backfill` for missing history. These jobs contact IDX. After the individual imports finish, `POST /admin/market/scan` recomputes the screen from stored sessions. A single ticker import will not populate Stock Picks.

## Tests and checks

With the [development dependencies](pyproject.toml) installed, run from the root:

```sh
python -m ruff check src tests
python -m pytest
```

The default pytest selection excludes `network` and `postgres`. It uses fixtures, SQLite and mock exchange responses. `python -m pytest -m postgres` requires an isolated PostgreSQL test setup with pgvector and the appropriate roles. The `network` tests contact external providers and require separate authorization and configuration. A passing mock or fixture test establishes no exchange performance.

From `frontend/`, after `npm ci`, the [package scripts](frontend/package.json) provide:

```sh
npm run lint
npm run typecheck
npm run test
npm run build
```

`npm run api:types` regenerates the analysis client types from a running direct API on port 7153. See the [development notes](docs/10-OPERATIONS/14-DEVELOPMENT-NOTES.md) for troubleshooting, adapter units, job recovery, proxy routing and focused regression tests.

## Deployment and operations

The [production Compose file](deploy/production/docker-compose.production.yml) requires image references for the API, frontend and Trader. Pin them to reviewed versions. The worker uses the API image. Set `AIDSS_ENVIRONMENT=production` explicitly because the file defaults to `development`. Only the frontend publishes a loopback port. Put TLS termination and access controls in front of it, keep the database private, restrict `/metrics` and persist PostgreSQL data and application storage. The [Trader override](deploy/trader/docker-compose.trader.yml) is a separate option for an existing Compose stack. Neither file starts the independent signal workers.

1. Prepare the database, pgvector, separate roles and private runtime configuration. Review the [role bootstrap template](deploy/trader/bootstrap.sql) and substitute the database name before use. The analysis services use `aidss_app` in `public`; production Compose maps `AIDSS_APP_DATABASE_URL` into their settings.
2. Back up the database and stored files and verify restoration. Apply each schema history with the appropriate identity. Analysis uses `alembic upgrade head` at API startup. Trader migrations require `AIDSS_TRADER_MIGRATION_DATABASE_URL` for `trader_owner` and a separate `alembic -c alembic_trader.ini upgrade head`. The running Trader uses `AIDSS_TRADER_DATABASE_URL` for `trader_rw` in `trading`.
3. Mount Trader's dedicated master key as a protected file readable by its process. `python -m aidss_trader run` starts the service; it serves the operator API only when `AIDSS_TRADER_ANALYSIS_API_URL` is configured. The exchange client requires the master key and both `AIDSS_TRADER_EXCHANGE_BASE_URL` and `AIDSS_TRADER_PUBLIC_BASE_URL`. Leave both URLs unset for an isolated installation. `HALTED` and `PAPER` do not by themselves prevent exchange reads on a configured system.
4. Check API database health, queue activity, scheduler leadership, data timestamps and provider errors. `python -m aidss_trader healthcheck` checks heartbeat age. Verify the lease, service state, strategy modes and reconciliation separately. Keep exchange access, risk limits and promotion decisions under owner control.
5. If using database-backed signals, apply the [restricted signal role grants](deploy/trader/grant_signals_role.sql) after the Trader migrations. Configure its database and model access separately. Keep publication disabled until the receiving system and its behaviour have been reviewed.

## Limitations and disclaimer

Data can be delayed, incomplete, revised or unavailable. Check provider terms before storing or redistributing it. Model commentary can misinterpret evidence, and a well-supported view can still be wrong. Forecasts, historical screens, backtests and paper fills cannot establish future returns or the price at which an order would fill.

AIDSS is for research and decision support. It does not provide personalized financial advice. Verify the underlying figures and consider your own circumstances and risk of loss before making an investment decision.
