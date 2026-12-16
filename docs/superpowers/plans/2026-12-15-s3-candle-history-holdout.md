# S3 Candle history and held-out window Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Let backtests use about 18 months of stored candles without changing what live strategies see, and keep a held-out window that the promotion `backtest` gate reads.

**Architecture:** Four tasks in two parallel waves. Wave 1: a one-off backfill tool (Task 1) and the backtest engine's history cap, trade window and contiguity plus an additive migration (Task 2); they touch different files. Wave 2: the holdout setting, API and promotion gate (Task 3) and the operator screen (Task 4), against the fixed API contract below.

**Tech Stack:** Python 3.14, SQLAlchemy, Alembic (`alembic_trader`), FastAPI, pytest (SQLite, mock exchange), React/Vite/vitest (`--pool=vmThreads`).

**Spec:** `MEMORY/specs/S3-candle-history-and-holdout.md` (owner decisions of 2026-11-19 are in its "Decisions" section: holdout = most recent 25 percent of the common history, gate reads the holdout, latest contiguous segment on gaps, backfill as far as the exchange serves). The spec names the migration `0011`; the real one is **`0014_backtest_window`** (head is `0013_builder_review`).

## Global Constraints

- Money is `Decimal`; candles keep their stored decimals. No `float` in prices, quantities or PnL (ADR-025).
- **No signed or live exchange request, ever, from an agent or a test.** The backfill uses only the public `get_ohlc`; tests use a fake client or the mock server. The backfill tool is never run against the real exchange by an agent.
- Never overwrite or invent a candle: a stored candle that differs from a fetched one is a *conflict*, reported, and the run exits non-zero.
- Migrations are additive and nullable; never reset or drop a database; do not edit `tests/test_architecture_constraints.py`.
- A backtest figure is always labelled BACKTEST; nothing here sizes or sends an order; live and paper decisions are unchanged.
- Ruff line length 100. **Run `ruff format` only on files you created or edited, never on a directory.** Edit existing files with `io.open(..., newline="")` preserving CRLF or LF.
- Frontend: `npx vitest run --pool=vmThreads`; copy hygiene forbids `ADR-` and `OQ-` in interface copy; `id` messages are the source and `en` must have every key.
- Run tests from a worktree with `export PYTHONPATH="$PWD/src"` and the shared virtualenv's python, so the worktree's code is imported, not the main tree's.
- Do not commit, push or create branches; leave changes in the working tree for review.

## Review Focus

1. A stored candle that differs from the fetched one, and running the backfill twice: conflict listed and nothing overwritten; the second run inserts nothing. Task 1.
2. A pair with a gap in the middle of its history: the latest contiguous segment is used and the dropped bar count reported; a segment shorter than the strategy's minimum history skips the pair without a crash. Task 2.
3. `trade_from` equal to the first candle must give exactly the result of a run without a window; `trade_from` after the last candle or `trade_to < trade_from` must not crash or open a position. Task 2.
4. Moving `holdout_start` later without the password is refused; a naive or future timestamp is rejected. Task 3.
5. A strategy with no holdout run while a holdout exists: the gate says "no evidence", never falling back to the all-data run. Task 3.

---

## Wave 1 (parallel)

### Task 1: Backfill tool

**Files:**
- Create: `src/aidss_trader/market_data/backfill.py`, `deploy/trader/backfill_candles.py`
- Test: `tests/trader/test_backfill_candles.py`

**Interfaces:**
- Consumes: `ingest_candles(session, pair, timeframe, candles, *, now, check_alignment=False) -> IngestResult` and `find_gaps(session, pair, timeframe) -> list[datetime]` from `aidss_trader.market_data.candles`; `ExchangeClient.get_ohlc(symbol, timeframe, start_s, end_s) -> list[Candle]`; `AuditLogger.record(...)`. Follow `deploy/trader/run_backtest.py` for how deploy scripts build the public connector and the database session.
- Produces: `@dataclass(frozen=True, slots=True) class PairBackfill: pair: str; inserted: int; duplicates: int; conflicts: list[datetime]; rejected: list[tuple[datetime, str]]; first: datetime | None; last: datetime | None; count: int; gaps: list[datetime]` and `def backfill_pair(session, client, pair: str, start: datetime, end: datetime, *, now: datetime, chunk_days: int = 365, pause_s: float = 1.0, sleep: Callable[[float], None] = time.sleep) -> PairBackfill`. The script: dry run by default (fetches and reports, writes nothing), `--apply` writes and then records one audit entry `candles.backfill` (pairs, counts, conflicts, gaps), `--pairs` defaults to the allowlist, `--start` defaults to `2025-05-16`, exit code non-zero when any conflict exists.

- [ ] **Step 1: Write the failing tests** with a fake client that serves a long synthetic 4H series from `get_ohlc` and records every call: chunks never span more than `chunk_days` and respect `pause_s` through the injected `sleep`; a second run inserts 0 and reports the same totals; a stored candle that differs is listed in `conflicts`, left unchanged in the database, and the script's exit code is non-zero; an unaligned or unfinished candle is in `rejected`/ignored and never stored; a deliberately missing slot appears in `gaps`; dry run writes nothing; the audit entry exists after `--apply` and not after a dry run.
- [ ] **Step 2: Run to verify failure.** **Step 3: Implement.** **Step 4: Run the tests and `ruff check`.** **Step 5: Commit** (`feat(candles): idempotent backfill tool`), only if the owner has asked.

### Task 2: History cap, trade window, contiguity, migration

**Files:**
- Modify: `src/aidss_trader/backtest/engine.py` (`run_backtest`, near line 111 and 161), `src/aidss_trader/backtest/runner.py` (`run_strategy`, near line 100), `src/aidss_trader/db/models.py` (`BacktestRunRow`, near line 497), the function that stores a run (`record_backtest`)
- Create: `alembic_trader/versions/0014_backtest_window.py`
- Test: `tests/trader/test_backtest_window.py`; update the head expectation in `tests/trader/test_migration.py`

**Interfaces:**
- Produces: `MAX_HISTORY_BARS = 300` importable by the engine without an import cycle (move the existing constant to a low-level module such as `aidss_trader/strategy/base.py` and re-export it from `runtime/settings_store.py` if needed); `run_backtest(candles, config, *, on_decision=None, trade_from: datetime | None = None, trade_to: datetime | None = None) -> BacktestResult`; `def latest_contiguous(candles: Sequence[Candle], step: timedelta) -> tuple[list[Candle], int]` (the newest unbroken run and the number of earlier bars dropped); `run_strategy(..., window: str = "all", trade_from: datetime | None = None, trade_to: datetime | None = None)` which stores `window`, `period_start`, `period_end` on every recorded run; `BacktestRunRow` gains nullable `window: str | None` (String 12), `period_start`, `period_end` (DateTime tz). A legacy row has `window IS NULL`, read as `"all"`.
- Semantics: a strategy is handed at most the newest `MAX_HISTORY_BARS` candles up to the decision (`candles[max(0, i + 1 - MAX_HISTORY_BARS): i + 1]`); decisions before `trade_from` warm indicators and never open a position; the equity curve and metrics start at `trade_from`; no decision after `trade_to`; with both `None` the result is identical to today's for series up to 300 bars.

- [ ] **Step 1: Write the failing tests:** a strategy never receives more than 300 bars (use `on_decision` and a recording strategy); `trade_from` equal to the first candle gives a result equal (trades, equity curve, fingerprint-independent metrics) to a run without it on a 250-bar series; no entry or position before `trade_from`; `trade_from` after the last candle gives no trades and no crash; `trade_to < trade_from` raises `ValueError`; `latest_contiguous` on a series with one missing slot returns the later segment and the dropped count, and on a gap-free series drops 0; `run_strategy` skips a pair whose segment is shorter than the strategy's minimum history; a recorded run carries `window`, `period_start`, `period_end`; migration `0014` upgrades and the model matches it (the existing migration test).
- [ ] **Step 2: Run to verify failure.** **Step 3: Implement** the signatures above; the migration only adds the three nullable columns, guarded so it is a no-op if they exist (follow `0010_backtest_extra_metrics.py`). **Step 4: Run** `tests/trader/test_backtest_window.py`, all `tests/trader/*backtest*`, `test_migration.py`, then `tests/trader` in full once. **Step 5: Commit** (`feat(backtest): history cap, trade window, contiguity and window columns`), only if asked.

---

## Wave 2 (parallel, after Wave 1 is reviewed and merged)

### Task 3: Holdout setting, API and promotion gate

**Files:**
- Modify: `src/aidss_trader/runtime/settings_store.py`, `src/aidss_trader/api/app.py`, `src/aidss_trader/backtest/evidence.py`, `src/aidss_trader/promotion/gates.py` (only if the gate's evidence text needs it)
- Test: `tests/trader/test_holdout.py`

**Interfaces:**
- Consumes: Task 2's `window`, `period_start`, `period_end` and `run_strategy(window=..., trade_from=..., trade_to=...)`.
- Produces: `def get_holdout_start(session) -> datetime | None` and `def set_holdout_start(session, value: datetime | None, *, by: str) -> None` (`trader_setting` key `backtest_holdout`, audited; the value must be timezone-aware UTC and not in the future); `def holdout_loosens(old, new) -> bool` (true when the new start is **later** than the old one, or a holdout is cleared; setting one where none existed is tighter). Routes, exactly:
  - `GET /trader/v1/backtest-holdout` (VIEW) returns `{"holdout_start": str | null, "history_start": str | null, "history_end": str | null, "suggested_start": str | null, "strategies_tested": int, "runs": int}`; `suggested_start` is the start of the most recent 25 percent of the common history (computed, never stored); `strategies_tested` and `runs` count holdout-window runs.
  - `PUT /trader/v1/backtest-holdout` (CONFIGURE_STRATEGY, idempotency key, audit) body `{"holdout_start": str | null}`; a loosening change needs the `RAISE_LIMIT` step-up exactly like the promotion thresholds; invalid input answers 400 `bad_value`.
  - `POST /trader/v1/backtests` gains optional `"window": "development" | "holdout" | "all"` (default `"all"`); `development` trades `[history_start, holdout_start)`, `holdout` trades `[holdout_start, end]` with full warm-up before it; `development` or `holdout` with no holdout set answers 409 `no_holdout`.
  - `GET /trader/v1/strategy-defs/{id}/backtests` rows gain `window`, `period_start`, `period_end`, and the response gains `"by_window": {"development": {...}, "holdout": {...}, "all": {...}}` with the ADR-063 summary figures per window.
- Gate: when a holdout is set, `backtest_evidence` reads the registered version's **holdout** runs only; none means the gate reports `no evidence`; with no holdout set it behaves exactly as today and its text says the evidence is not held out.

- [ ] **Step 1: Write the failing tests:** each route above (permissions: a viewer cannot PUT or POST); moving the start later without a grant is refused and with one accepted; earlier is accepted without; naive and future timestamps rejected; the counter rises with each holdout run; `development` run excludes holdout bars and `holdout` run starts at `holdout_start`; the gate reads only holdout runs once set and says `no evidence` when there are none (Review Focus 5); unchanged behaviour with no holdout.
- [ ] **Step 2: Run to verify failure.** **Step 3: Implement.** **Step 4: Run** the new tests, `tests/trader` in full, `tests/test_architecture_constraints.py`. **Step 5: Commit** only if asked.

### Task 4: Operator screen

**Files:**
- Modify: `frontend/src/pages/TraderStrategies.tsx` (or the backtest panel component it renders), `frontend/src/trader/mutations.ts`, `frontend/src/trader/types.ts`, `frontend/src/i18n/messages.ts`; regenerate `frontend/src/api/trader-schema.d.ts` after Task 3 (the integrator does this)
- Test: `frontend/src/trader/__tests__/`

**Interfaces:**
- Consumes: the Task 3 contract above, verbatim.
- Produces: a holdout panel (start, suggested start with a button to use it, counters "tested by N strategies, M runs", password step-up when loosening, copy that a holdout run is a one-way spend of unseen data); a window selector on the backtest runner; development and holdout results side by side per strategy with the period; always labelled as backtest, never as paper or live.

- [ ] **Step 1: Write failing tests** for the holdout form validation, the loosening direction, and that the side-by-side view shows both windows and the counter. **Step 2:** run to verify failure. **Step 3:** implement. **Step 4:** `npm run typecheck`, `npx oxlint src`, `npx vitest run --pool=vmThreads`, `npm run build`. **Step 5:** commit only if asked.

---

## Self-review

- **Spec coverage:** A (Task 1), B (Task 2: cap, trade window, contiguity, migration), C (Tasks 3 and 4: setting, routes, counter, gate, screen). The spec's performance step is measured at the end of Task 2's full run and recorded; the open question of walk-forward windows stays out of scope.
- **Consistency:** `window`, `period_start`, `period_end`, `trade_from`, `trade_to`, `holdout_start`, `latest_contiguous`, `MAX_HISTORY_BARS` are spelled identically across tasks.
- **Parallelism:** Task 1 and Task 2 share no file; Tasks 3 and 4 share only the API contract above.
