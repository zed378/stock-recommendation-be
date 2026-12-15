# Feature Spec: S4 Edge-evidence promotion gate

**Written:** 2026-12-15, **before** implementation
**Task:** S4 (after S2 and S3; no phase task id yet)
**Author:** Claude, from a brainstorming session with the owner
**Spec refs:** ADR-003, ADR-020, ADR-059, ADR-062, ADR-063, `docs/05-MODULE-SPECIFICATIONS/11`, `MEMORY/specs/S3-candle-history-and-holdout.md`
**Status:** approved by the owner 2026-12-15; built and tested locally, not deployed (ADR-070).

---

## Problem

The promotion gates answer "has it run long enough, is the data intact, did it backtest above a floor, did it trade
enough, did it stay inside a drawdown". None of them answers the question the owner actually has: **is this strategy's
result real, or is it luck?** The platform has made it easy to create luck. More than fifteen strategy versions exist
(the library, variants D1 to D7, the signal builder, KORO), and promoting the best of many is how a coincidence gets
promoted. ADR-063 already warned about multiple comparison; no code acts on the warning.

The owner's words, 2026-12-15: "Saya ingin menilai apakah strategi ini nyata atau kebetulan", and the verdict must
**be a promotion gate**, not only a display.

The idea comes from the Probabilistic and Deflated Sharpe ratios (Bailey and Lopez de Prado, 2012 and 2014). A public
repository, `51bodila/quant-trading-math` (MIT), implements them; it was read, not installed, and no code is copied.

---

## Goals, non-goals, anti-goals

**Goals**

- A new gate `edge_evidence` on the PAPER to APPROVAL promotion. It passes only when the probability that the strategy's
  true edge is above what the luckiest of all tried strategies would show reaches the owner's threshold.
- The gate always says why it is not passing, in numbers: the measured probability, the trades counted, the number of
  trials it was deflated by, and an estimate of how many more trades would be needed.
- One more owner threshold, stored and edited with the existing promotion thresholds.

**Non-goals**

- No gate for APPROVAL to AUTO (too few live trades to measure anything), and no change to the existing gates.
- Not the held-out backtest gate (S3). It is a second, complementary gate for later.
- Not applied to the 4-hour crypto signals, though the module is written so it can be reused there.
- No scipy, no new dependency, no new table, no migration.

**Anti-goals** (a failure even if it technically works)

- A gate that passes on a handful of lucky trades.
- A number the owner can adjust after seeing a result, or a trial count that can be lowered by deleting strategies.
- Backtest trades used as evidence of the edge: the backtests are what the variants were selected on.
- A verdict presented as proof. The gate is a statistical test on a small, short, single-regime sample.

---

## What `docs/` Already Decides

| Decision | Source |
|---|---|
| Every threshold is the owner's; an unset threshold blocks promotion; no override; thresholds are set before the evidence exists | ADR-020, `promotion/gates.py` |
| A new version of a strategy returns it to PAPER | ADR-020 |
| Several strategies share the paper book; each strategy's trades are the ones it owned | ADR-062, `runtime/ownership.py` |
| Backtest evidence is read from stored runs, never typed in | ADR-059 |
| Money is `Decimal`; statistics may use `float` only inside the statistic, never for a stored amount | ADR-025 |
| Loosening a threshold needs the password (`RAISE_LIMIT` step-up) | `put_promotion_thresholds`, existing |

No gap found in `docs/`. Gap in the code only: `Trade` carries the realised amount but not its cost basis or whether the
sale closed the position, so a return per trade cannot yet be computed.

---

## Open Numbers

| Number | Owner-set? | Open question |
|---|---|---|
| `min_edge_probability` (probability that the edge is real after deflation, exclusive 0 to 1) | **No, and not defaulted here.** The mechanism is built; promotion stays blocked until the owner sets it | The tests quote 0.95 and 0.975 as the usual levels; that is a reference, not a recommendation |
| Trial count rule | Fixed by this spec, not an owner number (see Decisions), so it cannot be tuned after a result | The owner may veto the rule now |
| Minimum trades for the statistic | Already `min_paper_trades` (owner-set, existing gate) | none |

---

## Approaches considered

- **A. Gate on the strategy's own forward paper trades (chosen).** Forward results are the only evidence that has not been
  used to select the variant. Slow: about 134 trades at a per-trade Sharpe of 0.3 with 15 trials, 296 at 0.2.
- **B. Gate on a held-out backtest window (S3).** Fast data, one market regime. Complementary; later.
- **C. Install `qtmath`.** Rejected: the Trader must not import `aidss`, its dependencies are hash-locked without numpy
  or scipy, and the functions needed are a few dozen lines.

---

## Decisions (the owner decided A; the rest are the author's calls, marked)

1. **Observation unit (author's call).** One **round trip**: from the first buy after being flat to the sale that brings
   the position to zero, per strategy and pair. Its return is net realised divided by cost basis. Partial exits are
   summed into one observation, because separate sales of one position are not independent trades. Paper commissions
   are inside `realised`; the builder must confirm that tax and clearing costs are too, and say so in the code if not.
2. **Statistic.** Per-trade Sharpe `sr = mean / sample std` (n minus 1), with the sample skew and raw kurtosis of the
   returns in the variance term of the Probabilistic Sharpe, as in the 2012 paper.
3. **Deflation benchmark (author's call).** `SR0 = sr_std * ((1 - g) * z(1 - 1/N) + g * z(1 - 1/(N e)))`, `g` Euler's
   constant, `N` the trial count, `sr_std = 1 / sqrt(n - 1)`, the spread of Sharpe ratios of worthless strategies of the
   same length. The cross-sectional spread of the trials' own Sharpe ratios would be better but the trials have different
   lengths and the backtest-only ones have no paper trades.
4. **Trial count `N` (author's call, the part most worth the owner's attention).** The number of distinct
   `(strategy_id, version)` pairs that have ever been registered, backtested or defined, deleted ones included, never
   decreasing, at least 1. Deleting a losing strategy cannot lower it. Sources: `strategy` rows, `backtest_run`
   `(strategy_id, strategy_version)`, and the stored strategy definitions with their tombstones.
5. **Measured value and gate.** `DSR = Phi((sr - SR0) * sqrt(n - 1) / sqrt(1 - skew*sr + (kurt - 1)/4 * sr^2))`. Gate
   name `edge_evidence`, `measured` the probability, `threshold` the owner's number, passes when `measured >= threshold`.
   Unset threshold gives "threshold unset (owner)"; fewer than two round trips or a non-positive variance term gives "no
   evidence". Only the strategy's trades since `StrategyRow.since` (its current mode and version) count.
6. **Trades still needed (author's call, an estimate).** The smallest `n'` at which the same `sr`, skew and kurtosis
   would reach the threshold, searched up to 5,000, or "not reachable at this edge" if `sr` is at or below the limiting
   `SR0`. Labelled an estimate: it assumes the edge persists.
7. **Where it shows.** In the existing gate list of a strategy's promotion view, and in the evidence recorded on the
   `mode_change` row at promotion (already stores all gates). A one-line explanation in the interface of what the number
   is and is not.
8. **Implementation sketch.** A pure module `aidss_trader/promotion/edge.py` with `NormalDist` from the standard library
   (functions: round trips from trades, `expected_max_sharpe`, `probabilistic_sharpe`, `deflated_probability`,
   `trades_needed`, and `trial_count(session)`); `Trade` gains `cost` and `closed` with defaults so existing callers keep
   working; `Thresholds` gains `min_edge_probability`; `settings_store`, the thresholds API model and the frontend
   threshold field and copy follow the existing pattern; `Promotion.gates` adds the gate for `to_mode == "APPROVAL"`.

---

## Data Model

- [x] No new table, no new column, no migration. The threshold is one more key in the existing `promotion_thresholds`
      setting JSON; an older row without it reads as unset.
- [x] `origin` and `Decimal`: round trips come from PAPER fills only (LIVE never mixed in, FR-T28); costs and returns are
      `Decimal` until the statistic, which converts to `float` once and returns a probability.
- [x] Append-only: nothing is written except the existing `mode_change` evidence and the threshold setting.

## API

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/trader/v1/promotion-thresholds` | VIEW (existing) | gains `min_edge_probability` |
| PUT | `/trader/v1/promotion-thresholds` | existing | accepts and validates it; lowering it is a loosening and needs the step-up |
| GET | strategy promotion gates (existing route) | VIEW (existing) | returns the new gate with its measured value |

No route creates an order. Idempotency and audit follow the existing threshold route.

## Risk and Safety

- It can only make promotion harder. An unset threshold, no evidence, an unattributable ledger (`OwnershipError`) and any
  computation error all give a failed gate, never a pass (fail closed).
- It touches no order path and no Risk Engine input. No model output is involved.
- A test must fail when the gate is removed from `Promotion.gates`.
- It does not weaken `promote`'s other checks; it is one more entry in the list that must all pass.

## Security

No secret, no new outbound destination, no logging of anything new.

---

## Tests (named before writing them)

- Unit, formulas: `expected_max_sharpe(50, 0.5)` rounds to 1.14; `probabilistic_sharpe(0.1, 0.0, 100)` rounds to 0.84;
  `deflated_probability(0.5, 1, 0.1, 100)` above 0.99; the minimum track record example 0.1 gives 273 (these are the
  published example values; our code is written independently and must reproduce them).
- Unit, behaviour: more trials lowers the probability; more trades at the same Sharpe raises it; one trial uses benchmark 0;
  a zero-variance series, one trade, or an impossible skew gives "no evidence".
- Unit, `trades_needed`: reaches the threshold when run forward with the same numbers; "not reachable" when `sr` is at or
  below the limit.
- Unit, round trips: a position closed in two sales is one observation; an open position is not counted; returns are net of
  commission.
- Integration, trial count: deleting a strategy definition does not lower `N`; a new version raises it.
- Integration, gate: threshold unset blocks; evidence below the threshold blocks with the numbers; above passes; the
  evidence on the `mode_change` row contains the gate.
- Guard: removing the gate from `gates()` fails a test.
- Negative authorization: lowering the threshold without the step-up is refused.
- Frontend: the field validates, shows unset, and counts as a loosening when lowered.

## Open Questions (for the owner)

1. **Veto or confirm the trial rule** (decision 4): every `(strategy, version)` ever registered, backtested or defined,
   deleted ones included. It is deliberately strict.
2. **Threshold value**, whenever the owner is ready; the gate blocks promotion until it is set, which is the existing rule.

## Honest expectations

Today every strategy will fail this gate with "no evidence" or a low probability, and the message will say how many more
trades it needs. That is the point of it. Round trips are few (single digits to low tens per strategy) and the paper
period is one regime.

## Rollout

- Deployable by image without a cutover; no migration. Rollback is the previous image; the extra settings key is ignored
  by older code.
- No order behaviour changes. No strategy is currently promotable (all PAPER), so nothing live is affected.
