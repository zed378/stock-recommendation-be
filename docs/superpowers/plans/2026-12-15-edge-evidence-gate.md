# Edge-evidence promotion gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a `edge_evidence` gate to the PAPER to APPROVAL promotion that passes only when the Deflated Sharpe probability of a strategy's own forward paper round trips reaches an owner-set threshold.

**Architecture:** One pure statistics module (`promotion/edge.py`, standard library only) plus a round-trip extractor on the paper ledger replay (`runtime/ownership.py`), one new owner threshold wired through the existing threshold storage, API and operator UI, and one new entry in `Promotion.gates`. No table, no migration, no scipy, no order path.

**Tech Stack:** Python 3.14, `statistics.NormalDist`, SQLAlchemy, FastAPI, pytest (SQLite), React/Vite/vitest (`--pool=vmThreads`).

**Spec:** `MEMORY/specs/S4-edge-evidence-gate.md` (read it first; this plan only records what the spec leaves to an implementer).

## Global Constraints

- Money and costs stay `Decimal` until the statistic converts to `float` once; nothing stored is a float (ADR-025).
- Standard library only for the maths: `statistics.NormalDist`; no numpy, scipy or new dependency in `aidss_trader` (the Trader image is hash-locked, ADR-050/053).
- The Trader must not import `aidss` (ADR-001); `tests/test_architecture_constraints.py` is not edited.
- An unset threshold, no evidence, an unattributable ledger (`OwnershipError`) and any computation error make the gate fail; never pass (fail closed).
- The gate only ever blocks; no override, no change to existing gates, no order behaviour change.
- No default for `min_edge_probability`; the mechanism is built, the owner sets the number.
- Ruff line length 100. **Run `ruff format` only on files you created or edited, never on a directory**: a directory format rewrote four unrelated files once.
- Edit existing files with Python using `io.open(..., newline="")` and preserve the file's CRLF or LF; `.gitattributes` keeps shell and cron files LF.
- Frontend: `npx vitest run --pool=vmThreads`; copy hygiene test forbids `ADR-` and `OQ-` ids in interface copy; `id` messages are the source and `en` must have every key.
- Commit only when the owner asks; never push unasked. Steps say "commit" where the executor may, once the owner has said so.

## Review Focus

1. A strategy whose round trips all have the same return (zero variance), or only one round trip: "no evidence", never a division by zero and never a pass. Owned by Task 1.
2. A position sold in two pieces, then re-entered; and a position still open at evaluation time: only closed episodes count, once each. Owned by Task 2.
3. A strategy deleted and created again with the same id, and a new version of one: the trial count never decreases and the same pair is not counted twice. Owned by Task 3.
4. Threshold strings `"0"`, `"1"`, `"95"`, `"95%"`, `" 0.95 "`, and a stored threshold row that predates the key: the first four rejected, the padded one accepted, the old row reads as unset. Owned by Task 4.
5. A sale whose cost basis is zero or whose attribution fails (`OwnershipError`): no evidence, no crash. Owned by Tasks 2 and 5.

---

## File Structure

- Create `src/aidss_trader/promotion/edge.py`: statistics, `EdgeResult`, `edge_evidence`, `trades_needed`, `trial_count`. One responsibility: turn returns and a trial count into a verdict.
- Modify `src/aidss_trader/runtime/ownership.py`: `Trade` gains `cost` and `closed`; new `round_trip_returns`.
- Modify `src/aidss_trader/promotion/gates.py`: `Thresholds.min_edge_probability`; the new gate.
- Modify `src/aidss_trader/promotion/__init__.py`: export what the API needs.
- Modify `src/aidss_trader/runtime/settings_store.py`: threshold name, validation, read, write, loosening.
- Modify `src/aidss_trader/api/app.py`: `PromotionThresholdsBody` field and parsing.
- Modify `frontend/src/trader/validators.ts`, `mutations.ts`, `StrategyCard.tsx`, `frontend/src/pages/TraderStrategies.tsx`, `frontend/src/i18n/messages.ts`, regenerate `frontend/src/api/trader-schema.d.ts`.
- Tests: create `tests/trader/test_edge_evidence.py`; extend `tests/trader/test_audit.py`-style fixtures from `tests/trader/test_t5_operator_surface.py` (`Api`, `Clock`, `paper_sells`, `THRESHOLDS`, `GOOD`) and `tests/trader/test_backtest_gate.py`; frontend `validators.test.ts` and `components.test.tsx`.
- Docs: ADR in `MEMORY/DECISIONS.md`, record in `MEMORY/records/`, index line, `TASKS/BACKLOG.md` OQ-12 note.

---

### Task 1: The statistics

**Files:**
- Create: `src/aidss_trader/promotion/edge.py`
- Test: `tests/trader/test_edge_evidence.py`

**Interfaces:**
- Produces (used by Tasks 3 and 5):
  - `def expected_max_sharpe(trials: int, sr_std: float) -> float`
  - `def probabilistic_sharpe(sr: float, benchmark: float, n: int, skew: float = 0.0, kurtosis: float = 3.0) -> float`
  - `def deflated_probability(sr: float, trials: int, n: int, skew: float = 0.0, kurtosis: float = 3.0) -> float`
  - `def trades_needed(sr: float, trials: int, n: int, skew: float, kurtosis: float, threshold: float, limit: int = 5000) -> int | None` (additional trades; `0` if already met; `None` if `sr <= 0` or not reached by `limit`)
  - `@dataclass(frozen=True, slots=True) class EdgeResult: probability: float | None; trades: int; trials: int; sharpe: float | None; benchmark: float | None; trades_needed: int | None; why: str`
  - `def edge_evidence(returns: Sequence[Decimal], trials: int, threshold: Decimal | None) -> EdgeResult`

- [ ] **Step 1: Write the failing tests** in `tests/trader/test_edge_evidence.py`. Assertions (values from the spec and a hand check of the formulas):
  - `round(expected_max_sharpe(50, 0.5), 2) == 1.14`; `expected_max_sharpe(1, 0.5) == 0.0`; raises `ValueError` for `trials < 1` or `sr_std < 0`.
  - `round(probabilistic_sharpe(0.1, 0.0, 100), 2) == 0.84`; raises `ValueError` if `n < 2` or the variance term `1 - skew*sr + (kurtosis-1)/4*sr**2` is `<= 0`.
  - `deflated_probability(0.5, 1, 100) > 0.99`; with `trials=15` and the same `sr`, `n` the result is strictly lower; with `n` doubled at the same `sr` it is strictly higher (monotonicity).
  - `trades_needed(0.1, 1, 10, 0.0, 3.0, 0.95) == 263` (273 total, the classic minimum-track-record value); `trades_needed(0.3, 15, 34, 0.0, 3.0, 0.95) == 100`; `trades_needed(0.5, 5, 10, 0.0, 3.0, 0.95) == 26`; `== 0` when already met; `None` for `sr=-0.1` and for `sr=0.0`.
  - `edge_evidence([Decimal("0.01")] * 6, 3, Decimal("0.95"))` has `probability is None` and `why` starting `"no evidence"` (zero variance); `edge_evidence([Decimal("0.01")], 3, Decimal("0.95"))` same (one trade); `threshold=None` still returns the measured probability but `trades_needed is None`.
  - A 40-return series alternating `0.04` and `-0.01` (mean `0.015`, population std `0.025`, sample std ≈ `0.0253`, per-trade Sharpe ≈ `0.59`; skew `0`, kurtosis `1`): `edge_evidence(series, 1, Decimal("0.5")).probability > 0.99` and `.trades == 40`, `.trials == 1`. (`probabilistic_sharpe` uses the population skew `m3/m2**1.5` and raw kurtosis `m4/m2**2`.)

- [ ] **Step 2: Run to verify failure:** `.venv/Scripts/python -m pytest tests/trader/test_edge_evidence.py -q -p no:cacheprovider`. Expected: collection error, module missing.

- [ ] **Step 3: Implement `edge.py`** with the signatures above. Formulas: `SR0 = sr_std*((1-g)*z(1-1/N) + g*z(1-1/(N*e)))` with `g = 0.5772156649015329`, `z = NormalDist().inv_cdf`; `PSR = NormalDist().cdf((sr-benchmark)*sqrt(n-1)/sqrt(var))`; `deflated_probability` uses `sr_std = 1/sqrt(n-1)`. `trades_needed` searches `n' = n..limit` for the first `n'` with `deflated_probability(sr, trials, n', skew, kurtosis) >= threshold`, returning `n' - n`; the benchmark must be recomputed per `n'`. `edge_evidence` computes mean, sample std (`n-1`), population skew and raw kurtosis from the `float` returns, and fills `why` as `"no evidence: ..."` for fewer than 2 returns, zero variance, or an impossible variance term.

- [ ] **Step 4: Run the tests.** Expected: all pass.

- [ ] **Step 5: Lint and commit** (`ruff check` and `ruff format` on the two files only): `feat(promotion): deflated Sharpe statistics for the edge-evidence gate`.

---

### Task 2: Round trips from the paper ledger

**Files:**
- Modify: `src/aidss_trader/runtime/ownership.py` (the `Trade` dataclass near line 38, the append near line 129)
- Test: `tests/trader/test_edge_evidence.py`

**Interfaces:**
- Consumes: `Position` (`quantity`, `avg_cost`; the average cost already includes entry commission) and `apply_fill` from `aidss_trader.ledger.position`.
- Produces: `Trade` gains `cost: Decimal = ZERO` (quantity sold times `avg_cost` before the sale) and `closed: bool = False` (the sale left the position at zero), both defaulted at the end so existing constructors keep working. New `def round_trip_returns(trades: Sequence[Trade], strategy_id: str, since: datetime) -> list[Decimal]`: for each pair, consecutive trades of that strategy are grouped until one has `closed=True`; the observation is `sum(realised) / sum(cost)`; groups still open and groups whose total cost is `<= 0` are dropped; only groups that **close** at or after `since` are kept; the list is ordered by close time.

- [ ] **Step 1: Write the failing tests** (build `Trade` objects directly):
  - one sale, `closed=True`, `realised=D("5")`, `cost=D("100")` gives `[D("0.05")]`;
  - two sales of one position (`closed` False then True, realised `2` and `3`, costs `50` and `50`) give one observation `D("0.05")`;
  - an open group (last trade `closed=False`) gives `[]`;
  - a re-entry after a close starts a new group; trades of another strategy and trades closing before `since` are excluded;
  - a closed group with total cost `0` is dropped (Review Focus 5).

- [ ] **Step 2: Run to verify failure.**

- [ ] **Step 3: Implement** `Trade.cost`, `Trade.closed` and `round_trip_returns`. In `paper_ownership`, set `cost = fill.quantity * current.avg_cost` and `closed = updated.quantity == 0` when appending the `Trade`; do not change anything else in the replay.

- [ ] **Step 4: Run the tests plus the existing ownership tests** (`tests/trader/test_s2_multi_strategy.py`). Expected: pass.

- [ ] **Step 5: Lint and commit:** `feat(paper): carry cost basis and closure on attributed sales, add round trips`.

---

### Task 3: The trial count

**Files:**
- Modify: `src/aidss_trader/promotion/edge.py`
- Test: `tests/trader/test_edge_evidence.py`

**Interfaces:**
- Consumes: `StrategyRow` (`strategy_id`, `version`), `BacktestRunRow` (`strategy_id`, `strategy_version`), the `trader_setting` rows whose keys start with `strategy_def:` or `strategy_params:` (tombstones included: their value is `{"deleted": True}`), constants `STRATEGY_DEF_PREFIX` and `STRATEGY_PREFIX` from `runtime/settings_store.py` (import inside the function if a cycle appears).
- Produces: `def trial_count(session: Session) -> int`: the number of distinct `(strategy_id, version)` pairs in `StrategyRow` and `BacktestRunRow`, plus one for every strategy id that appears only as a stored definition (live or tombstone) and in neither of those tables; never below 1.

- [ ] **Step 1: Write the failing tests** with the `session` fixture and helpers from `tests/trader/test_t5_operator_surface.py` (`store_backtest`, `Promotion.register`):
  - an empty database gives `1`;
  - registering `ema_adx` at `v1` and `v2`, and storing a backtest for `v3`, gives `3` (the register of `v2` replaces the row, so the count comes from the backtest and the current row: assert the exact number your fixture produces and name it in the test);
  - `set_strategy_def` for `dc` then `delete_strategy_def` for `dc` leaves the count unchanged (a tombstone still counts once), and creating `dc` again does not increase it (Review Focus 3);
  - the same `(id, version)` backtested on several pairs counts once.

- [ ] **Step 2: Run to verify failure.** **Step 3: Implement** `trial_count`. **Step 4: Run the tests.** **Step 5: Commit:** `feat(promotion): trial count that deleting a strategy cannot lower`.

---

### Task 4: The owner threshold, end to end on the backend

**Files:**
- Modify: `src/aidss_trader/promotion/gates.py` (`Thresholds`), `src/aidss_trader/runtime/settings_store.py` (`THRESHOLD_FIELDS` line 26, `threshold_problem` near line 490, `get_promotion_thresholds`, `set_promotion_thresholds`, `_THRESHOLD_LOWER_IS_LOOSER`), `src/aidss_trader/api/app.py` (`PromotionThresholdsBody` line 302, `put_thresholds` near line 2950, the response `raw`)
- Test: `tests/trader/test_edge_evidence.py` (settings), plus the existing threshold API tests in `tests/trader/test_t5_operator_surface.py`

**Interfaces:**
- Produces: `Thresholds.min_edge_probability: Decimal | None = None`; `THRESHOLD_FIELDS` gains `"min_edge_probability"`; `threshold_problem("min_edge_probability", v)` is valid for a `Decimal` with `0 < v < 1`, else a message; the API body field `min_edge_probability: str | None`; lowering it (a smaller probability is easier) or setting it where none was set counts as loosening and needs the `RAISE_LIMIT` step-up.

- [ ] **Step 1: Write the failing tests:**
  - `threshold_problem` accepts `Decimal("0.95")` and `Decimal("0.0001")`, rejects `0`, `1`, `Decimal("1.5")`, `Decimal("-0.1")`;
  - through the API, `"0.95"` and `" 0.95 "` are stored; `"0"`, `"1"`, `"95"`, `"95%"` answer 400 `bad_value` (Review Focus 4);
  - a stored `promotion_thresholds` row **without** the key reads as `min_edge_probability is None` and its `unset` list contains it;
  - lowering `0.95` to `0.9` without a step-up grant is refused; raising it to `0.99` is accepted without one; clearing it is accepted (tighter).

- [ ] **Step 2: Run to verify failure.** **Step 3: Implement** the plumbing following the pattern of `max_slippage_pct`: parse with the existing `_parse_dec`, store via `_text`, add the name to `_THRESHOLD_LOWER_IS_LOOSER`. **Step 4: Run** the new tests and the existing threshold tests (`-k "threshold"`). **Step 5: Commit:** `feat(promotion): owner threshold for the probability that an edge is real`.

---

### Task 5: The gate

**Files:**
- Modify: `src/aidss_trader/promotion/gates.py` (inside `Promotion.gates`, in the `to_mode == "APPROVAL"` branch, after the `paper_activity` entry), `src/aidss_trader/promotion/__init__.py` if exports are needed
- Test: `tests/trader/test_edge_evidence.py`; adjust fixtures in `tests/trader/test_t5_operator_surface.py`, `tests/trader/test_backtest_gate.py`, `tests/trader/test_s2_multi_strategy.py` (line 397), `tests/trader/test_paper_lifecycle.py`

**Interfaces:**
- Consumes: `round_trip_returns` (Task 2), `edge_evidence` and `trial_count` (Tasks 1 and 3), `Thresholds.min_edge_probability` (Task 4), the strategy's `StrategyRow.since`.
- Produces: a `Gate` named `edge_evidence`: `threshold` the owner's number as text; `measured` text `"<p> over <n> trades, <N> trials"` plus `", about <k> more trades needed"` when known; `passed` only when the probability is `>=` the threshold; `reason` exactly `"threshold unset (owner)"` when unset and exactly `"no evidence"` when there is no probability or an `OwnershipError` occurred (the UI maps these two strings). It appears in the list recorded on the `mode_change` evidence automatically.

- [ ] **Step 1: Write the failing tests** (use `Promotion.gates("ema_adx", "APPROVAL", thresholds, supplied)`):
  - unset threshold: `passed False`, reason `threshold unset (owner)`;
  - set threshold and fewer than 2 round trips, or identical returns: `passed False`, reason `no evidence`;
  - a series of 40 alternating `0.04` and `-0.01` round trips with one trial: probability ≈ `0.9999`, passes at threshold `0.99`; the same series with `trial_count` raised to 15 by storing 14 backtests of other versions gives ≈ `0.973` and fails at `0.99` (deflation works end to end; at threshold `0.9` it would still pass, so do not use that value);
  - an `OwnershipError` (a paper buy with no intent) gives `no evidence`, not an exception (Review Focus 5);
  - **guard:** remove the `edge_evidence` entry from the list in a monkeypatched `Promotion.gates` and assert `promote` then succeeds where the unmodified one refuses, proving the test depends on the gate;
  - a promotion that succeeds stores the gate in `ModeChange.evidence["gates"]`.

- [ ] **Step 2: Run to verify failure.**

- [ ] **Step 3: Implement the gate.** Round trips come from `paper_ownership(session).trades` through `round_trip_returns(trades, strategy_id, since)`; the trial count from `trial_count(session)`.

- [ ] **Step 4: Adapt the existing tests.** Every existing test that expects a promotion to APPROVAL to succeed now needs the new threshold and passing evidence. In `THRESHOLDS` (two modules) add `min_edge_probability=D("0.5")`. `paper_sells` writes round trips at price 1 in and out (return 0, zero variance), so add a sibling helper `paper_round_trips(session, returns: list[Decimal], when)` that writes buy and sell fills at prices giving each return, with at least 30 distinct positive returns, and use it where a promotion must succeed (`fresh()` in `test_backtest_gate.py`, the promote tests in `test_t5_operator_surface.py`, `test_s2_multi_strategy.py`). Tests that only inspect gates (`test_t5_operator_surface.py:1012`, `test_paper_lifecycle.py:404`) need no change. Run the whole `tests/trader` directory and fix only fixtures, never the gate.

- [ ] **Step 5: Run** `tests/trader` and `tests/test_architecture_constraints.py`. Expected: pass. **Step 6: Commit:** `feat(promotion): edge_evidence gate on PAPER to APPROVAL`.

---

### Task 6: Operator interface

**Files:**
- Modify: `frontend/src/trader/validators.ts` (`ThresholdName`, `ThresholdKind`, `THRESHOLD_FIELDS`, `thresholdProblem`), `frontend/src/trader/mutations.ts` (`PromotionThresholdsBodyValues`, line ~395), `frontend/src/pages/TraderStrategies.tsx` (the `payload` function), `frontend/src/trader/StrategyCard.tsx` (`GATE_LABELS`), `frontend/src/i18n/messages.ts` (both `id` and `en`), regenerate `frontend/src/api/trader-schema.d.ts`
- Test: `frontend/src/trader/__tests__/validators.test.ts`, `frontend/src/trader/__tests__/components.test.tsx` (the thresholds payload near line 571)

**Interfaces:**
- Consumes: the backend body and response field `min_edge_probability` (Task 4), the gate name `edge_evidence` (Task 5).
- Produces: `ThresholdKind` gains `"probability"` (a decimal strictly between 0 and 1, same text as the server); `THRESHOLD_FIELDS` gains `{ name: "min_edge_probability", kind: "probability", unit: null, label, hint, looser: "lower" }`; message keys `trader.thresholds.field.min_edge_probability.label`, `.hint`, `trader.thresholds.invalid.probability`, `trader.gate.edge_evidence`, and a one-line `trader.promotion.edgeNote` explaining what the number is and is not (a statistical test on a short, single-regime sample, not proof). Copy must not contain `ADR-` or `OQ-` ids.

- [ ] **Step 1: Write the failing tests:** `thresholdProblem("probability", v)` is `null` for `""`, `"0.95"`, `"0.0001"` and a message key for `"0"`, `"1"`, `"95"`, `"1.5"`, `"-0.2"`; `thresholdEffect` for the new field returns `"looser"` going `0.95` to `0.9`, `"tighter"` going to `0.99`, `"looser"` from empty; the component test's thresholds payload includes `min_edge_probability`.
- [ ] **Step 2: Run to verify failure:** `cd frontend && npx vitest run --pool=vmThreads src/trader`. 
- [ ] **Step 3: Implement.** Regenerate types with `python -m aidss_trader.api.openapi frontend/.trader-openapi.json` then `npx openapi-typescript .trader-openapi.json -o src/api/trader-schema.d.ts` in `frontend/`, and delete the JSON afterwards. Show `edgeNote` under the gate list in `StrategyCard` when the gate is present.
- [ ] **Step 4: Run** `npm run typecheck`, `npx oxlint src`, `npx vitest run --pool=vmThreads`, `npm run build`. Expected: clean, all tests pass. **Step 5: Commit:** `feat(frontend): edge-evidence threshold and gate in the strategy view`.

---

### Task 7: Records and the full check

**Files:**
- Modify: `MEMORY/DECISIONS.md` (new ADR, next free number), `MEMORY/MEMORY-INDEX.md`, `TASKS/BACKLOG.md` (OQ-12 gains the new number), `MEMORY/specs/S4-edge-evidence-gate.md` (status line to "built"), `CLAUDE.md` only if a fact there became stale
- Create: `MEMORY/records/2026-12-<day>-edge-evidence-gate.md`

- [ ] **Step 1:** Write the ADR (decision: gate, trial rule, round-trip unit, no default for the threshold), the record (what was built, what was verified, what was not: no real paper data has been run through the gate, expected verdict today is "no evidence"), and the index line.
- [ ] **Step 2: Full verification:** `.venv/Scripts/ruff.exe check src tests alembic_trader deploy`; `.venv/Scripts/python -m pytest tests -q -p no:cacheprovider` (about ten minutes; run it in the background); frontend typecheck, lint, tests, build. Expected: all green. State any failure with its output; do not claim success without it.
- [ ] **Step 3: Evidence run (read-only, local):** restore a recent trading-schema dump into a scratch PostgreSQL if one is at hand, or use the unit fixtures, and print the gate for each paper strategy so the record shows today's real verdict and the trade counts. Do not touch the VM.
- [ ] **Step 4: Commit** the records: `docs: record the edge-evidence gate`. Deployment (image build, push, Trader recreate with `--no-deps`) is a separate request from the owner; no migration is needed.

---

## Self-review

- **Spec coverage:** goals (gate, reasons in numbers, one threshold) are Tasks 4 and 5; decisions 1 to 3 and 5 to 6 are Tasks 1, 2, 5; decision 4 (trial rule) is Task 3; decision 7 (where it shows) is Tasks 5 and 6; decision 8 (sketch) is the file structure; all named tests of the spec appear (formula values, monotonicity, trades-needed reachability, round trips, trial count, gate unset and evidence, guard, negative authorization, frontend validation and loosening). The spec's "published example values" are the standard 0.84, 1.14 and 273 cases; the 273 case is covered through `trades_needed(..., 1 trial)` returning 263 more at 10 trades.
- **Consistency:** `round_trip_returns`, `edge_evidence`, `trial_count`, `trades_needed`, `min_edge_probability` and `edge_evidence` (gate name) are spelled identically across tasks.
- **Proportion:** the plan states signatures, values and tests and leaves bodies to the implementer.
