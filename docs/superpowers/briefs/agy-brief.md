# Brief for agy (Antigravity) agents on AIDSS

Standing brief plus the catalogue of work not yet implemented. Read sections 1 to 3 on every task.
Section 4 says which tasks you may start and which you must not. Section 5 holds the prompts.

---

## 1. What this repository is, and what you must never do

Two systems live here.

- **The analysis platform** (`src/aidss`, `frontend/`, `tests/`): FastAPI, PostgreSQL, React. Decision support
  for IDX stocks. It has no order, no broker, no execution; `tests/test_architecture_constraints.py` enforces it.
- **The AIDSS Trader** (`src/aidss_trader`, `src/aidss_signals`, `frontend/src/trader/`): Indodax IDR spot
  trading service (PAPER only today, deployed on a VM) and a crypto signal worker (SHADOW only).

Non-negotiables (full text in `CLAUDE.md`, read it):

- **No live exchange call, ever.** Never send a signed request. Never run a tool against the real Indodax or
  Binance. Tests use fixtures, fake clients and the mock server.
- **No secret is literal.** No key, token, password or signature in code, tests, docs, logs or commit messages.
- **Money is `Decimal`.** No `float` in prices, quantities, balances, fees or PnL (statistics may use floats
  inside the statistic only).
- **Fail closed.** Uncertainty, missing data or any error must block, never pass. Never weaken a gate or a
  test to make something pass.
- **Every order passes the Risk Engine.** No new path to the exchange. Model output never reaches an order.
- **Migrations are additive and nullable.** Never reset, drop or rewrite a database or the audit log.
- **Do not edit `tests/test_architecture_constraints.py`.** Trading code lives outside `src/aidss`.
- **No fabricated data.** Backtest and paper figures are labelled as such wherever they appear.

## 2. Environment (Windows, Git Bash)

You work in **your own git worktree**, created for you. Other agents work in other worktrees at the same time.
Touch only the files your task names, plus the tests for them.

```bash
export PYTHONPATH="$PWD/src"      # makes the shared virtualenv import THIS worktree, not the main tree
PY=/c/Users/Zed/Documents/Project/stock-recommendation/.venv/Scripts/python
RUFF=/c/Users/Zed/Documents/Project/stock-recommendation/.venv/Scripts/ruff.exe
$PY -m pytest <tests> -q -p no:cacheprovider
$RUFF check src tests deploy alembic_trader
$RUFF format <only the files you created or edited>      # NEVER a directory: it rewrites unrelated files
```

Frontend (from `frontend/`; `node_modules` is a shared link, never edit inside it):
`npm run typecheck`, `npx oxlint src`, `npx vitest run --pool=vmThreads`, `npm run build`.

- Many files use CRLF. Read and write with `newline=""` and keep each file's line endings.
- The shell sometimes shortens or hides output. If a result looks empty or contradicts its exit code, re-run it
  another way (for example through Python) before concluding anything.
- **Known artefact:** `tests/trader/test_host_firewall_drafts.py::test_drafts_are_lf_and_explicitly_unapplied`
  fails in a worktree on Windows because git converts one file to CRLF. It passes in the main tree. Ignore it and
  mention it; do not "fix" it in code.
- No network, no package installs.

## 3. How to work (read the failure modes)

1. **Test first.** Write the failing test, run it, implement, run it again.
2. **Use the exact names and signatures** the task gives. Other work depends on them.
3. **Do not commit, push, create branches, or run any git command that changes anything.** Leave changes in the
   working tree. A reviewer commits after checking.
4. **Run commands only inside your worktree**, and only the ones listed here or in your task. Permissions may be
   auto-approved for you; that is not permission to do more.
5. **Never end a turn with a plan.** In non-interactive mode a text-only message such as "Next I will run the
   tests" ends your run, and the work stops half done. Always make the next tool call. Stop only when the task
   is finished or you are truly blocked, and then print the final report.
6. **Never claim what you did not run.** Every "passes" in your report needs the real output you saw.
7. **If you are blocked, say so plainly** and say what you need. Do not invent a workaround that changes the
   design, weakens a check, or touches files outside the task.

Past runs went wrong in exactly these ways: a run stopped after a plan message with no report; a run hid a real
bug by editing a test fixture instead of the code; a run left lint errors and failing tests while saying it was
done. The reviewer re-runs everything, so an unverified claim is found.

**Final report (always the last message):** files created or modified; the test names you added and whether each
passes; the real output tail of every verification command; anything you did differently from the task and why.

## 4. Catalogue of work not yet implemented

Owner decisions of 2026-12-16 are recorded in the "Decision" column. Run at most **three agents at once**, each in
its own worktree, and only tasks whose files do not overlap (the "Touches" column).

| ID | Work | State | Decision | Touches | May you start it? |
|---|---|---|---|---|---|
| A | S3 holdout backend | Done, reviewed and merged to `main` | | | No, finished |
| B | S3 frontend integration cleanup (regenerate API types, drop the hand-typed holdout client) | A is merged | | `frontend/` | **Yes**, prompt 5.1 |
| C | `.gitattributes` keeps `*.nft` LF | Already written in the main tree, uncommitted, awaiting review | | | No, do not redo |
| D1 | Stock-pick shadow tracking: **design document** | Not written | Judge whether stock picks deserve trust; replay about 190 sessions point-in-time, then track forward; show only, never change scores | `MEMORY/specs/` | **Yes**, prompt 5.2 (document only) |
| D2 | Stock-pick shadow tracking: **pure forward-outcome functions** | Not written | same | new `src/aidss/picks/` module and its tests | **Yes**, prompt 5.3 |
| D3 | Stock-pick tracking: storage, job, API, screen | Not designed | same | analysis DB, API, frontend | **No.** Only after the owner approves the D1 document |
| E | Model reviews for pairs chosen through the "ALL" group | Not written | Build, capped at **10 pairs** per scan | `aidss_trader/runtime/builder_reviews.py` and its tests | **Yes**, prompt 5.4 |
| F | Session-reference drawdown halt (Math Atlas slide 09) | Not specified | **Write the specification only**, no code | `MEMORY/specs/` | **Yes**, prompt 5.5 (document only) |
| G | Release runbook and Compose override files for the next deploy | Not written | agy prepares the **documents and files only**; the reviewer runs them | `docs/10-OPERATIONS/`, `deploy/trader/release/` | **Yes**, prompt 5.6 (no VM access) |

Not part of any task, and never to be done by an agent: anything that connects to the VM, runs a migration, runs the
backfill against the real exchange, or changes a running service.

Do not pick up a task that is not marked "Yes", even if it looks easy.

## 5. Task prompts (copy one into a run)

Every prompt below assumes sections 1 to 3. Start each run with:
"You are implementing task <ID> in this git worktree. Read `docs/superpowers/briefs/agy-brief.md` sections 1 to 3
first, then do only the task below."

### 5.1 Task B: S3 frontend integration cleanup

Context: the holdout screen (`frontend/src/trader/HoldoutCard.tsx`, `holdout.ts`) was written before the backend
existed, so `holdout.ts` types the two routes `/trader/v1/backtest-holdout` by hand (`HoldoutClient`, a cast of
`traderApi`) and `frontend/src/api/trader-schema.d.ts` carries three small hand edits (`BacktestStartBody.window`,
`BacktestPairModel.window/period_start/period_end`, `StrategyBacktestData.by_window`). The backend is merged now.

Do:
1. Regenerate the API types, never by hand: from the repo root run
   `$PY -m aidss_trader.api.openapi frontend/.trader-openapi.json`, then from `frontend/` run
   `npx openapi-typescript .trader-openapi.json -o src/api/trader-schema.d.ts`, then delete the JSON.
2. Check that the generated schema contains the holdout routes, `window` on the backtest start body, and
   `window`, `period_start`, `period_end`, `by_window` on the strategy backtest models. If a name or shape differs
   from what `holdout.ts`, `HoldoutCard.tsx` and `mutations.ts` use, **adapt the frontend code to the generated
   types**. Do not edit the generated file by hand. If the backend and the contract genuinely disagree, stop and
   report the difference.
3. In `holdout.ts` remove the hand-typed `HoldoutClient` cast and call `traderApi` with the generated path types;
   keep the exported names `HoldoutInfo`, `BacktestWindow`, `useHoldout`, `holdoutBody`, `holdoutLoosens`,
   `holdoutProblem`, `holdoutText`, `parseHoldoutText`. Make `HoldoutInfo` an alias of the generated response type
   if it is structurally the same.
4. Keep every existing behaviour: a wrongly shaped answer must still show "no holdout" and never take the page
   down (`normalise` in `HoldoutCard.tsx`); no `text-faint` class anywhere (a test enforces it; `Field` `hint`
   uses it, so write hints as plain `text-muted` paragraphs).

Acceptance (from `frontend/`, real output): `npm run typecheck` clean; `npx oxlint src` with no new warning (two in
`components/primitives.tsx` are old); `npx vitest run --pool=vmThreads` all pass (173 or more); `npm run build`
succeeds.

### 5.2 Task D1: stock-pick shadow tracking, design document only

Goal: write the feature specification `MEMORY/specs/D-stock-pick-shadow-tracking.md` from
`MEMORY/templates/FEATURE-SPEC-TEMPLATE.md`. **Write no code.** The owner reads and approves the document before any
code (D3) is written.

The owner's decision: the results exist to judge whether the screener's stock picks deserve trust. They are shown
next to the picks and never change a score, a criterion or a weight. Tune nothing on this data.

Facts you must use (verify each in the code before relying on it):
- Picks come from `aidss.screener` (`CRITERIA_BY_HORIZON`, `horizon_scores(candles)`, `screen_stored`). The stored
  scan is `MarketScanResult` (`src/aidss/db/models/asset.py`): per ticker and `session_date`, with `close`, `matched`,
  `horizon_scores` (met and unevaluable criteria per horizon `1d`, `7d`, `14d`, `30d`) and `limit_proximity`.
- **The stored scan is stale:** only 4 days exist, the last on 2026-08-24, while `daily_trading_summaries` holds 248
  sessions (2025-09-23 to 2026-12-14) for about 962 issuers (open, high, low, close, previous close, volume, value).
  So the design must be able to **recompute** each past session's picks from the bars up to that session only
  (`aidss.monitoring.scan`, `collectors.trading_summary.candles_from_summaries`), with no look-ahead, and must not
  depend on the stalled scan. State why the scan stopped as an open question (you cannot check the host).
- **There is no index series (IHSG) in the repository.** Propose a benchmark computed from data we have (for
  example the equal-weighted return of all issuers that traded) and list adding a true index as an owner decision.
  Never present the proxy as IHSG.
- IDX rules: lot of 100 shares, price ticks, the auto-rejection bands in `aidss/market/idx_rules.py` (an entry at
  the next open is impossible when the open is locked at the upper limit), a sale carries brokerage and the final
  tax. Entry at the next session's open. Costs are **owner numbers with no default** in the document.
- `tests/test_architecture_constraints.py` forbids table names such as `orders`, `executions`, `brokers`, `trades`,
  `positions_live` and route fragments such as `/order`, `/execute`, `/trade`. Name things `stock_pick_*` and avoid
  those fragments. The platform stays decision support: no order, no broker.

The document must cover, in the template's order: problem; what `docs/` already decides; open numbers (costs,
horizons in sessions, minimum sample before a figure is shown); data model (additive tables, `Decimal` money);
API; the exact outcome definitions (entry rule, the four horizons in trading sessions, net return after costs,
excess over the benchmark, what happens to a halted or delisted issuer, corporate actions in unadjusted bars);
how a result is judged (counts with their uncertainty, per criterion and per horizon, never a bare average; a
minimum sample; say that one eight-month period is one regime); safety and honesty (every figure labelled as a
simulation from public records, never a recommendation); tests; rollout in phases; open questions for the owner.
Mark every choice you make yourself as your own call.

### 5.3 Task D2: pure forward-outcome functions (no database, no network)

Goal: a new module `src/aidss/picks/outcomes.py` with its tests `tests/test_stock_pick_outcomes.py`, no database and
no I/O, usable later by the tracking job. It must not import anything from `aidss_trader` or `aidss_signals`, and it
creates no table or route.

Interfaces (exact):
- `@dataclass(frozen=True, slots=True) class SessionBar: session_date: date; open: Decimal; high: Decimal; low: Decimal; close: Decimal; previous_close: Decimal | None; volume: Decimal`
- `@dataclass(frozen=True, slots=True) class IdxCosts: buy_fee_pct: Decimal; sell_fee_pct: Decimal` (percent of traded value, **no defaults**; tests use their own numbers)
- `@dataclass(frozen=True, slots=True) class PickOutcome: horizon_sessions: int; entered: bool; reason: str; entry_price: Decimal | None; exit_price: Decimal | None; net_return_pct: Decimal | None; benchmark_return_pct: Decimal | None; excess_return_pct: Decimal | None`
- `def forward_outcome(bars: Sequence[SessionBar], pick_index: int, horizon_sessions: int, costs: IdxCosts, benchmark_return_pct: Decimal | None) -> PickOutcome` where `bars[pick_index]` is the session the pick was made on.
- `def equal_weight_benchmark(returns_pct: Sequence[Decimal]) -> Decimal | None` (the mean of the issuers' returns over the same window; `None` when empty).

Rules: the entry is the **next session's open** (`bars[pick_index + 1].open`); the exit is the **close of session
`pick_index + horizon_sessions`**; if the entry session does not exist yet or the exit session is not yet available,
`entered` stays as computed but the outcome is incomplete: return `net_return_pct=None` with `reason` naming it (never
a guess). `entered` is **False** with `reason="locked_at_ara"` when the next open equals the upper auto-rejection
limit implied by `previous_close` using `aidss.market.idx_rules.auto_reject_band` and the session never trades below
it (high == low == open); an issuer whose entry or exit bar has zero volume is `entered=False, reason="no_volume"`.
Net return = `(exit * (1 - sell_fee) / (entry * (1 + buy_fee)) - 1) * 100` with fees as fractions of value. All
arithmetic is `Decimal`; no `float`. Excess = net minus benchmark, `None` if either is `None`.

Tests (write them first): a hand-computed example with exact expected decimals; each horizon index arithmetic; the
entry is the next open and not the pick-day close (a series where they differ); an incomplete window gives `None`,
not a partial figure; ARA-locked entry; zero volume; costs reduce the return by exactly the stated amount; the
benchmark mean; `forward_outcome` never reads a bar after `pick_index + horizon_sessions` (use a series whose later
bars are absurd and assert they change nothing).

### 5.4 Task E: model reviews for pairs chosen through "ALL", capped at 10

Context: `aidss_trader/runtime/builder_reviews.py` builds review work only for `allow.pairs` (pairs the owner named).
The allowlist also has `all_pairs` and `max_pairs`: ALL means every IDR market that passes the liquidity filter, best
24h volume first, at most `max_pairs` (`aidss_trader/runtime/pair_selection.py`, `resolve_all`, and
`Allowlist.all_active`). Today a strategy running on an ALL-chosen pair never gets a review, so it can never enter.
The owner decided: cover ALL-chosen pairs, **capped at 10 pairs per scan**.

Do: find where the runtime resolves ALL into live pairs (search for `resolve_all` and `all_active`) and reuse that
result. Make `pending_work` and `build_work` accept a pair that is in the resolved ALL set as well as a named pair,
but never more than `MAX_REVIEW_PAIRS = 10` ALL-chosen pairs in one scan (take them in the resolver's order, named
pairs always first and always included). Define the constant once, in `builder_reviews.py`, with a comment that the
owner chose 10 on 2026-12-16. Rules that must hold: when ALL is not active (`all_active` false), behaviour is exactly
as today; an ALL pair that drops out of the resolved set stops being reviewable (its old reviews stay, no longer
current); review identity, the exact-candle and fresh-data checks, and the append-only storage are unchanged; exits
never wait for reviews; nothing here touches the exchange or an order.

Tests first (`tests/trader/test_builder_all_pairs.py`, follow `tests/trader/test_indodax_builder.py`): ALL inactive
gives today's work list; ALL active with 15 eligible pairs gives work for at most 10 ALL pairs plus the named ones;
named pairs are never displaced by the cap; a pair outside the resolved set gets no work and `entry_review` fails
closed for it; the cap is a module constant of 10. Run `tests/trader` in full once at the end.

### 5.5 Task F: specification of the session-reference drawdown halt (document only)

Goal: write `MEMORY/specs/F-session-reference-drawdown.md` from `MEMORY/templates/FEATURE-SPEC-TEMPLATE.md`.
**Write no code and change no setting.** The owner reads it before deciding anything about the Risk Engine.

What to specify, from the owner's slide "KORO / Math Atlas 09/09" (read `MEMORY/specs/KORO-atlas-spot.md`, section
"Slide 09 against what the Trader already has", and the Risk Engine in `src/aidss_trader/risk/engine.py`,
`runtime/accounting.py`, `config/limits.py`): a balance reference `R` that is ratcheted at session changes
(`R_new = max(R_old, W)`) where `W` is the wallet balance without open profit and loss; a halt when `W <= 0.93 R`
(the 7 percent comes from the owner's profile, it is an owner number); explicit restart and lock rules (a halt stays
locked, a restart is not a bypass, the reference is never lowered before a halt is closed out, resume only when flat
with nothing pending and `W` above the stop level); the session labels and hours as the slide shows them. Compare
it against what exists today (`max_drawdown_pct` measures from the highest stored equity, includes open profit and
loss, and cancels open orders), say precisely where the two behave differently and which is stricter in which
situation (give a small worked example with numbers), and state the cost of each option.

Cover: the decision the owner must make (keep the current breaker, replace it, or add this one beside it) with your
recommendation and why; every new number as an owner number with no default; data model (what must be stored: the
reference, the session ledger, the lock); the interaction with the kill switch, reconciliation and `HALTED`; how it
fails closed; the tests that would prove it; rollout. Do not recommend implementing anything the owner has not
chosen.

### 5.6 Task G: release runbook and Compose override files (documents only, no VM)

Goal: prepare everything needed for the next deployment as files, so the reviewer can run it step by step. You run
**nothing** on the VM, open no SSH session and hold no credential. Output:
1. `docs/10-OPERATIONS/10-RELEASE-RUNBOOK-2026-12.md`
2. `deploy/trader/release/README.md` and `deploy/trader/release/override.example.json` (a Compose override with
   placeholders such as `<TRADER_TAG>`; no password, token, key or real host name inside).

Sources to read first (do not invent steps): `docs/10-OPERATIONS/06-RUNBOOKS.md` and `09-MIGRATION-RUNBOOK.md`;
`CLAUDE.md` section "The Traps" (the row about `docker compose ... up -d --no-build <service>`);
`deploy/trader/docker-compose.trader.yml`; and the deployment sections of the records
`MEMORY/records/2026-11-20-signal-builder-deploy.md`, `2026-11-23-audit-append-race.md`,
`2026-11-23-atlas-spot.md`, `2026-12-15-edge-evidence-gate.md`.

The release contains: the edge-evidence gate and the new `min_edge_probability` threshold (promotion to APPROVAL
stays blocked until the owner sets it); S3 (backfill tool, history cap and trade window in the backtest, migration
`0014_backtest_window`, the holdout setting and routes, the holdout screen); ATLAS and the 4-hour episode
statistics; the owner-profile importer fix. Images to build: trader and frontend (and signals if its code changed;
check the diff since the last deployed tag `5b90ab8`). The analysis API image is only needed for the new stock
indicators; say that it can wait.

The runbook must give, as numbered commands with the expected output of each step: preflight (running containers,
trading state, no LIVE positions, current image tags, enough disk); backup of the `trading` schema with
`pg_dump --schema=trading -Fc` and its check with `pg_restore -l`; build and push of each image from a clean
`git archive` export; a **separate** `docker pull` command, then `docker compose ... up -d --no-build --no-deps`
for one service at a time with the override as a file (never `pull` and `up` in one command that reads the override
from stdin); the migration as `trader_owner` through a one-off container (`alembic -c alembic_trader.ini upgrade
head`, expecting head `0014_backtest_window`); verification (container health, the new routes answer 401 without a
token, the hourly anchor wrapper returns rc 0, the trading state is unchanged, no new audit-chain break); rollback
(previous image tags, the additive migration needs no downgrade); and a section "what this release does not do"
(no resume, no promotion, no strategy or risk change). Add a separate, clearly marked **owner-only** section for
running the candle backfill: a dry run first, then `--apply`, noting that it sends public unsigned read requests to
the real exchange and therefore needs the owner's explicit word.

Acceptance: every command in the runbook exists (check each script name, flag and path against the repository);
no secret, no real address; the override example is valid JSON.

## 6. How the owner or the reviewer launches a run

```bash
cd <the worktree>
agy --model gemini-4-neon-high --dangerously-skip-permissions --sandbox --print="$(cat prompt.txt)"
# continue the same conversation if it stops early:
agy --conversation <id> --model gemini-4-neon-high --dangerously-skip-permissions --sandbox --print="<what to fix>"
```

`--dangerously-skip-permissions` approves every command, so run it only in a worktree that holds tracked files
only (no `.env`, no keys) and only with the owner's agreement. Without it, headless mode denies any command that
needs a permission and the run ends with no output.
