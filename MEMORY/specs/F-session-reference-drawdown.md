# Feature Spec: F Session-reference drawdown halt

**Written:** 2026-12-16, before implementation  
**Task:** F (specification only)  
**Author:** Codex  
**Status:** **Decided 2026-12-16: keep the current breaker.** The owner chose to keep `max_drawdown_pct` (peak
equity) unchanged. Nothing in this document is to be implemented; it stays as the record of the alternative, of the
worked example, and of the documentation-versus-code gaps listed under "Spot adaptation and specification gaps",
which remain worth resolving separately.  
**Spec refs:** `docs/05-MODULE-SPECIFICATIONS/03-RISK-ENGINE.md`,
`docs/05-MODULE-SPECIFICATIONS/08-KILL-SWITCH.md`, ADR-009, ADR-022, ADR-025,
ADR-034, ADR-036, ADR-047, ADR-055, and
`MEMORY/specs/KORO-atlas-spot.md`, section “Slide 09 against what the Trader already has”.

## Problem

The owner needs to choose whether the Trader should retain peak-equity protection,
replace it with the slide's wallet-reference protection, or have both. They measure
different losses. This document specifies the slide faithfully and identifies the
adaptations needed for Indodax spot. It authorizes no implementation or setting change.

The earlier `PREVIOUS-DRAFT.md` correctly identifies the current peak calculation,
the CANCEL breaker, owner-owned limits and the need for an additive, audited design.
This rewrite retains those points. Its equity-based reference, proposed intraday
ratchet and open questions about rules already settled by the slide are superseded here.

### Verified current behavior

| Source opened in this worktree | What exists |
|---|---|
| `src/aidss_trader/runtime/accounting.py`: `drawdown_pct(session, equity)` | `H = max(highest stored EquitySnapshot.equity_idr, current equity)`; returns `(H - equity) / H * 100`, or zero if H is nonpositive. There is no session filter or reset parameter. |
| `src/aidss_trader/runtime/loop.py`: `_snapshot` | Equity is IDR free plus locked balance, plus every positive non-IDR free plus locked balance valued at its last price. This includes unrealised PnL. An unpriceable holding makes equity `None`. |
| Same file: `_breaker_inputs`, `_record_equity`, `cycle` | Current equity feeds drawdown; equity snapshots are periodically stored. Breakers run before candle refresh and strategy decisions. Missing equity currently supplies zero drawdown to breaker inputs; this is not evidence that the account is safe. |
| `src/aidss_trader/risk/engine.py`: `evaluate`, `breakers` | BUY under ENTRY requires `ctx.drawdown_pct < limits.max_drawdown_pct`. At equality or above, `breakers` emits `Breaker("drawdown", "CANCEL", ...)`. The drawdown check is not applied to EMERGENCY. |
| `src/aidss_trader/config/limits.py`: `RiskLimits`, `REQUIRED_RISK_FIELDS`, `unset_risk_fields` | `max_drawdown_pct` is required, nullable and has no numeric default. Only `trading_window` is excluded from required fields. No session-reference limit exists. |
| `src/aidss_trader/killswitch/switch.py`: `KillSwitch.activate`, `resume`, `ensure_initialized` | CANCEL halts new risk and requests cancellations; automatic FLATTEN is refused. Fresh initialization persists HALTED. Resume requires a nonblank note, no UNKNOWN order and no unresolved reconciliation difference. |

The current H is the highest stored equity plus the current observation, not every
intracycle market high. `EquitySnapshot` has no origin column; paper equity is in the
separate `PaperEquitySnapshot` model. No claim here relies on a live exchange check.

### Worked example, checked with Decimal arithmetic

All figures below are hypothetical IDR, not results. To compare mechanisms only,
both thresholds are assumed to be 7 percent in this example. This does not select
either production threshold. Let U be open PnL, E = W + U, and H the running peak
of these stored equity observations. Reference decline is `(R - W) / R * 100`;
a negative figure means W is above R. Source stop S = `0.93 * R`.

| Step and event | W | U | E | H | Current peak decline | R | S | Reference decline | Threshold outcome |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---|
| A: first flat live wallet | 1,000,000 | 0 | 1,000,000 | 1,000,000 | 0% | 1,000,000 | 930,000 | 0% | Neither |
| B: realised gain, same slot | 1,100,000 | 0 | 1,100,000 | 1,100,000 | 0% | 1,000,000 | 930,000 | -10% | Neither |
| C: next IDLE to TRADE transition | 1,100,000 | 0 | 1,100,000 | 1,100,000 | 0% | 1,100,000 | 1,023,000 | 0% | Neither; R ratchets |
| D: open profit rises | 1,100,000 | 150,000 | 1,250,000 | 1,250,000 | 0% | 1,100,000 | 1,023,000 | 0% | Neither |
| E: open profit falls | 1,100,000 | 50,000 | 1,150,000 | 1,250,000 | 8% | 1,100,000 | 1,023,000 | 0% | Peak breaker first trips CANCEL |
| F: wallet loses 77,000; some open profit remains | 1,023,000 | 27,000 | 1,050,000 | 1,250,000 | 16% | 1,100,000 | 1,023,000 | 7% | Reference first trips; peak remains breached |

Checks: E gives `100,000 / 1,250,000 * 100 = 8`; F gives
`200,000 / 1,250,000 * 100 = 16` and `77,000 / 1,100,000 * 100 = 7`.
Steps after E are continued observations while stopped, not permission for new
entries; existing holdings and fills can still change balances after CANCEL.

For the reverse comparison, take an independent path from C with no stored equity
above 1,100,000: W becomes 1,023,000 and U becomes 77,000. E and H are both
1,100,000, so peak decline is 0%, while R is 1,100,000, S is 1,023,000 and
reference decline is 7%. Only the wallet-reference rule trips.

At equal thresholds the peak rule is stricter in E: a giveback of open profit can
stop it without any wallet loss. The reference rule is stricter in the independent
path: open profit hides the wallet loss from equity. With U = 0 and H >= R,
the peak rule is at least as strict numerically: its stop `0.93 H` is at least
`0.93 R`. Neither rule is universally stricter when U varies, thresholds differ,
or startup recovery changes R. A ratchet normally preserves earlier wallet highs;
it is not a daily loss-budget reset. The recovery exceptions can lower R.
The reference lock also has stricter resume conditions than the current method.

## What `docs/` Already Decides

| Decision | Source |
|---|---|
| Deterministic checks; every order passes Risk Engine; missing required limits disable ENTRY | ADR-009; `03-RISK-ENGINE.md` |
| Exchange balances and fills are authoritative; reconciliation differences halt | ADR-022; `CLAUDE.md` |
| Decimal money and quantities | ADR-025 |
| Daily realised loss uses midnight WIB; this is distinct from session-reference boundaries | ADR-034; `03-RISK-ENGINE.md` |
| Automatic actions may HALT or CANCEL; FLATTEN is owner-only because market liquidation in thin books can itself cause large losses | ADR-036; `08-KILL-SWITCH.md` |
| Fresh install starts HALTED; no automatic resume | ADR-047; `KillSwitch.ensure_initialized`; `08-KILL-SWITCH.md` |
| Proposed owner profiles are not accepted defaults | ADR-055; `deploy/trader/owner-defaults.koro-rp1000000.json` |

### Source slide contract (settled semantics)

The source is the owner's transcription of “KORO / Math Atlas 09/09” in the task
request. The image was unavailable. W is the wallet without open PnL, not marked
equity. Initialize R from the first live wallet observation. On an IDLE to TRADE
transition only, `R_new = max(R_old, W)`; otherwise R stays unchanged except for
the startup recovery cases below. No intraday peak ratchet is implied.

The source breaches when `W <= 0.93 R`, including equality. The futures procedure
halts, sets all target quantities to zero, closes all positions and locks. It is
independent of candles, scanner and entry flags, including during IDLE slots.
Normal bot trading continues during those slot labels as described by the owner;
IDLE is not an instruction here to disable strategies or protective stops.

| WIB source slot | Label |
|---|---|
| 06:30 to 07:30 | IDLE |
| 07:30 to 15:30 | TRADE |
| 15:30 to 16:30 | IDLE |
| 16:30 to 20:30 | TRADE |
| 20:30 to 21:30 | IDLE |
| 21:30 to 06:30 next day | TRADE |

Use start-inclusive, end-exclusive intervals to make exact boundaries unique
(my specification convention). A night slot's identity uses its starting WIB date.
Slot changes generate one Telegram message each, including TRADE to IDLE;
halt and actual resume each generate one message as well.

Startup with no position: if W < old R, the account is flat and no order is
unconfirmed, set R to W, audit a recovery reset and retain any older HALT lock.
This is a recovery heuristic, not proof of a withdrawal. It must not run while
the prior close-all is unfinished.

Startup with a position: if `W <= 0.93 R_old`, compare open PnL with `-0.07 W`.
If open PnL is at or below that amount, run the HALT procedure; otherwise reset
R to W. If W is above the stop, retain R. Missing open PnL is uncertainty and
halts; it is never treated as zero. An existing lock overrides this recovery
branch until its closeout completes.

Partial and UNKNOWN orders keep the lock. Resume is evaluated at the next IDLE
to TRADE transition and requires flatness, nothing pending and W strictly above
the stop. Restart cannot release the lock or open a new reference epoch before
the previous close-all finishes.

### Spot adaptation and specification gaps

Indodax spot is continuous: the futures hours are source facts, not an accepted
Indodax calendar. Retain the transition-based ratchet semantics if this mechanism
is selected, but activation needs an owner-selected slot calendar and time zone.
Do not substitute midnight WIB or `trading_window` silently.

For spot the automatic response is HALT the Trader and cancel all open orders,
using the existing CANCEL tier. It must never automatically liquidate holdings.
The zero-target source intent becomes “no new risk permitted”; zero holdings are
a condition for release, not an instruction to sell. Existing protective exits
remain available under their existing risk checks. The owner may separately
request FLATTEN; unresolved quantities, including dust, keep this feature locked.
This deliberately differs from the futures slide to obey ADR-036.

There are existing documentation/code differences to resolve before implementation:
`03-RISK-ENGINE.md` describes a peak since an owner reset, but `drawdown_pct`
has no reset boundary. `08-KILL-SWITCH.md` describes ending in HALTED and confirmed
closeout; `activate` leaves CANCEL in CANCELLING, and `finished_at` records the end
of an attempt rather than proof that all orders or holdings are gone. It also
contains a direct `_flatten` create call, whereas the module spec requires the
emergency Risk Engine path. This proposal does not certify or extend that path.
It must not rely on it for automatic liquidation. Record the contract resolution
in an ADR and backlog before coding; those files are outside this document-only
task. None of these gaps authorizes weakening a gate.

## Open Numbers

| Number or policy | Owner-set? | Open question / behavior while unset |
|---|---|---|
| Existing `max_drawdown_pct` | Required owner number; this task changes nothing | Profile proposes 7, with `status: proposed`; do not treat as accepted |
| New reference loss percentage d | Open owner number, no default | Source is 7%; if selected, stop is `(1 - d / 100) R`. At d = 7 this is exactly 0.93 R. Enabling without an accepted valid d disables entries |
| Startup open-PnL loss percentage p | Open owner number, no default | Source is 7% of W, separately denominated. Owner must accept p, or explicitly tie it to d; do not silently share values |
| Slot hours, time zone and cadence | Open owner policy for spot, no default | Source table is the futures schedule only. Missing or ambiguous calendar blocks activation |
| Balance / reconciliation / PnL freshness and any retry interval | Owner numbers, no new default | Reuse explicitly accepted existing limits where appropriate; any additional age or interval needs owner acceptance |
| Flatness / dust tolerance | No positive allowance proposed | Exact zero holdings and no pending orders are the source rule. Any relaxation needs an explicit decision and safety review |
| History retention or archive interval | Open if a new policy is needed | Retain state and append-only history; no new deletion interval selected |

Zero quantities, percent conversion by 100, and strict versus inclusive comparisons
are mathematical definitions, not discretionary loss allowances. Example amounts
are test inputs only. No new limit is automatically added to every existing
strategy's required settings: if the feature is selected and enabled, its own
missing inputs fail closed. The existing breaker remains unchanged unless the
owner explicitly chooses replacement.

## Data Model

### W for an Indodax spot account

My recommendation, pending owner acceptance: define account-wide W as

`W = IDR_free + IDR_locked + sum(held_quantity * weighted_average_cost_IDR)`.

Use all reconciled non-IDR holdings, including locked quantities, exactly once.
This is quote balance plus remaining holdings at cost, excluding open PnL.
With complete reconciled accounting, `E = W + U`, where
`U = sum(held_quantity * (last_price - weighted_average_cost_IDR))`.
Buying an asset converts IDR into cost basis rather than appearing as a wallet
loss. Quote balance alone would fall on an ordinary purchase and could spuriously
trip this rule; I recommend against that definition.

Existing ingredients are `account.balances` in `_snapshot`, and
`accounting.replay_live` / `replay_origin`, returning positions built with
`ledger/position.py`'s `Position.quantity`, `avg_cost` and `apply_fill`.
BUY commissions enter weighted average cost; SELL commissions reduce realised
proceeds. `unrealised(position, last_price)` calculates open PnL. These are
verified code names. `paper_equity` is a simulated marked-equity calculation,
not a live wallet provider and must not supply W.

What is missing: a dedicated coherent live W snapshot, assurance that fill replay
covers every held asset and quantity, an accepted opening cost basis for any
pre-existing or externally acquired inventory, and persisted session/lock state.
Do not assign zero cost, use the last price as invented cost, ignore untracked
assets, or equate an unavailable W to zero. Reconcile quote and asset quantities
to the exchange at a consistent observation point; if fills are lagging or locked
balances cannot be matched, halt. A net deposit/withdrawal cannot be inferred
solely from W falling. This task adds no transfer client or withdrawal detection.

### Proposed persistence (names below are design labels, not existing models)

Use additive nullable columns or new additive tables in the `trading` schema.
No destructive migration, snapshot rewrite or backfill invented from equity.
Existing rows may remain NULL; NULL means uninitialized, never unlocked or zero.

| Logical record | Required contents |
|---|---|
| Account reference projection | Account scope, origin, Decimal R, wallet-definition version, observation time/source, last session key, epoch and revision |
| Append-only session ledger | Unique account/origin/calendar-version/slot-start key; UTC boundaries, WIB label when applicable; previous/new R, W, U if needed; initialization/ratchet/recovery reason |
| Durable halt lock | Nullable lock state until initialized; lock/epoch id, breach R and stop frozen for that lock, breach W, timestamps, kill-switch event association, unfinished cleanup evidence, release eligibility and owner authorization association |
| Wallet observation evidence | Decimal quote total, held cost total, W, optional U, source time and reconciliation association; origin clearly separates LIVE, PAPER and BACKTEST |

Use database numeric money and Python Decimal, serialized as decimal strings.
Reject nonfinite/invalid values and nonpositive R/W for activation rather than
dividing or inventing a reference. Cost and quantity evidence must agree.
State-changing transactions append an audit row for every initialization,
ratchet, reset, slot advance, lock, cleanup status change, owner authorization,
release and configuration change, including old/new values, actor, origin,
reason and correlation identity. A failed audit write blocks advancement and
new orders. Persist the lock before any exchange side effect.

The runtime role `trader_rw` may read these records, append observations/session
events/audit, and update only the current projection under version checks. It
may not delete or rewrite history. Migration ownership remains separate.
Serialize transition handling under the existing runtime ownership plus a
database revision/unique-key check: repeated boundary observations or restart
must not double-ratchet, double-release or duplicate a notification. Retain
history under the audit retention policy; no shorter retention is introduced.

## API (operator or exchange)

No new endpoint is required by this spec. The following existing interfaces
were checked in `src/aidss_trader/api/app.py` and `api/permissions.py`.

| Method | Path | Permission | Purpose / proposed constraint |
|---|---|---|---|
| POST | `/trader/v1/resume` | `trade:resume` | Existing Idempotency-Key and note; must also respect the reference lock and boundary eligibility |
| POST | `/trader/v1/kill` | `trade:halt`; heavier tiers require `trade:kill` | Existing confirmation for heavier tiers; FLATTEN remains owner-triggered with step-up |
| PUT | `/trader/v1/limits` | `trade:configure_risk` | Only after owner chooses the mechanism may the accepted new configuration be exposed; no defaults imported |

My proposed integration is that owner resume authorization while reference-locked
is recorded without returning a successful RUNNING result. A later fresh eligible
boundary performs release; the API must distinguish authorization pending from
actual resume. Its current response says RUNNING immediately, so it cannot be
reused unchanged for this behavior. Final response schema is an implementation
contract to approve before coding. Generic resume, direct `KillSwitch.resume`
and any alternate entry point must enforce the same durable gate. All mutations
need idempotency and audit; no route introduced here creates an order or touches
withdrawal. Other halt causes cannot be cleared by a session change.

## Exchange Interaction (if any)

No new exchange endpoint, permission or signed call is introduced. Existing
account reads supply free/locked balances; stored fills supply cost. The existing
CANCEL procedure lists open orders and requests cancels. The module spec names
`GET /api/v2/openOrders` and `DELETE /api/v2/order`; this document does not assert
a newly verified exchange contract or documentation commit. Before implementation,
reuse and check the connector's pinned contract documentation and mock fixtures.
No live exchange behavior was verified for this task.

Cancellation acceptance and `KillSwitchEvent.finished_at` are not settlement.
Read back order states and reconcile fills/balances. Timeout or an uncertain
write is verify-then-act, never a blind create retry. Respect existing connector
throttles and rate-limit scope; no new rate number is chosen here. Inability
to list, cancel, price inventory for U or reconcile leaves the lock set.
No client configured means HALT is still possible but cleanup is unproven.
The new watcher must run on account observations independently of candle fetch,
scanner completion or intent creation, including while stopped. Existing loop
ordering is helpful but its price-dependent snapshot cannot alone guarantee
wallet observation on a candle/price outage. Missing needed inputs halt.

## Risk and Safety

### Small state machine

The following states are proposed feature states, distinct from existing global
kill-switch states. “Clean” means authoritative fresh inputs, complete cost
coverage, matching balances/fills, a clean reconciliation and no unresolved
difference. “Nothing pending” includes SUBMITTING, OPEN, PARTIALLY_FILLED,
CANCEL_REQUESTED and UNKNOWN, plus any unconfirmed exchange write or unfinished
owner closeout. `orders/state.py` defines only FILLED, CANCELLED and REJECTED
as terminal. Flat means all target and held non-IDR quantities are exactly zero.

| Feature state | Event and requirements | Next state and effect |
|---|---|---|
| UNINITIALIZED | First complete clean live W, no inherited unresolved closeout/lock, accepted configuration | Persist first R = W and initial session identity; ARMED. Do not resume global HALTED initialization automatically |
| UNINITIALIZED | Missing history, unknown inherited lock, holdings without cost or any uncertainty | Stay blocked; global HALT; owner reconciliation required |
| ARMED | Ordinary observation, no breach | R unchanged; remain ARMED |
| ARMED | Fresh IDLE to TRADE boundary, no prior closeout outstanding | Check old R for breach first; otherwise persist `max(R, W)` and session key exactly once |
| ARMED | `W <= (1 - d/100) R`, or startup-with-position HALT branch | Persist LOCKED_CLEANUP and breach R/stop, prohibit new risk, then request CANCEL; never automatic FLATTEN |
| LOCKED_CLEANUP | Cancel partial/failure, UNKNOWN, reconciliation difference, any remaining holding or unfinished owner closeout | Stay locked, preserve breach reference; global CANCELLING or a stronger existing state is never downgraded |
| LOCKED_CLEANUP | Exchange-confirmed flat, no pending orders, completed closeout and clean inputs | LOCKED_WAIT; global remains stopped; completion is audited, not resume |
| LOCKED_WAIT | Any uncertainty or new remainder | Return to LOCKED_CLEANUP; never release |
| LOCKED_WAIT | Next observed fresh IDLE to TRADE boundary; flat, nothing pending, clean, W strictly above the retained lock stop and current reference stop; owner authorization with note; every other halt cause cleared | Atomically ratchet current R with W, clear this lock, then perform existing resume checks and set global RUNNING; ARMED; one actual-resume notification |
| Any | Process restart | Restore persisted state and freeze new entries until clean recovery; no synthesized IDLE to TRADE transition or automatic unlock |

If cleanup completes during TRADE, wait for the following genuine IDLE to TRADE
transition. A boundary missed during downtime is recorded as missed; do not
reconstruct its W from today's balance. My conservative recommendation is to
wait for the next observed eligible boundary. Clock/calendar ambiguity blocks.
Database failure or a crash between lock persistence and cancellation leaves a
recoverable lock; on restart resume cleanup from observed exchange state. Never
interpret an absent in-memory flag as absence of a durable lock.

### Startup recovery and lock precedence

For unlocked, clean flat startup with nothing pending, W < old R invokes the
slide recovery reset to W and audits old/new R. For unlocked startup with a
position and W below/equal the old stop, use the slide's U test with the accepted
p: `U <= -(p/100) W` locks and cancels, otherwise R becomes W with an audit
record. W above the stop retains R. This is the source's explicit startup
exception, not an excuse to run the ordinary watcher before this decision and
discard the exception. Pending orders or uncertain U block the recovery branch.

An existing lock takes precedence over both resets while cleanup is unfinished:
do not open a new reference epoch or lower the old R. Once cleanup is confirmed
complete, a flat-start recovery may reset current R to W, but keeps the lock and
its original breach R/stop. My safety recommendation is to require W above both
that frozen stop and the current stop before release. This makes “older HALT
lock is kept” enforceable: lowering current R during restart cannot make an
otherwise breached lock eligible. A reset never clears or weakens the peak
breaker if the owner retains it.

The source permits evaluating resume at a boundary; repository rules additionally
require an explicit owner action. The proposed pending authorization preserves
both. Restart by itself grants no authorization. Recheck the nonblank note,
UNKNOWN count and unresolved differences required by existing `resume`, and add
flatness, all pending states, verified cleanup, fresh W, threshold and boundary
eligibility. Require no other active breaker, valid limits, permissions and clock,
and a clean reconciliation before returning RUNNING. Current `resume` does not
already implement those additional checks.

### Kill switch and guard placement

CANCEL maps to CANCELLING in `STATE_FOR`; HALT maps to HALTED and owner FLATTEN
to FLATTENING. Do not claim that current `activate` automatically finishes in
HALTED. The feature lock overlays all of them, persists across their changes,
and cannot downgrade an in-progress FLATTENING. Define and audit any eventual
CANCELLING-to-HALTED completion transition as future integration work. A stored
kill-switch attempt completion alone never releases this feature.

Integrate an independent account-level watcher plus an ENTRY refusal for a
breached, locked, unavailable or uninitialized selected mechanism. Neither a
strategy nor approval queue can bypass it. Avoid treating missing W as zero
decline, as the existing drawdown fallback would do. Emergency reducing exits
must retain their existing permission, clock, pair, quantity, position and UNKNOWN
checks; the new drawdown check must not stop an otherwise valid protective exit.
No model output reaches W, R, a limit or an order field. Manual liquidation, if
requested, must obey the repository Risk Engine contract; the direct-create gap
identified above needs review before relying on that implementation.

## Security

No new credential or outbound destination is proposed. Use the existing Telegram
notification channel with redaction: slot label, halt/resume status and correlation
identity are sufficient; omit wallet amounts and holdings from outbound messages.
Persist one logical notification per halt, actual resume and slot change, keyed
to the durable transition. Retry delivery through existing infrastructure without
duplicating the logical event; external exactly-once delivery is not guaranteed.
A delivery failure never rolls back a halt or permits resume. Keep financial
details in authorized audit/operator records; never log keys, tokens or signatures.

## Tests

These are names and acceptance contracts for future implementation, not tests
added or run in this document-only task. All exchange interaction uses fixtures,
fake clients or the mock server.

| Category / proposed test name | Required proof |
|---|---|
| Unit: `test_reference_example_decimal_sequence` | Exact A-F W/U/E/H/R/S values and first-trip steps above, including equality |
| Unit: `test_wallet_loss_hidden_by_open_profit` | Independent C path gives peak 0%, reference 7%; reference trips |
| Unit: `test_reference_ratchets_only_idle_to_trade` | B does not ratchet; C does; lower W never lowers R during normal running; no candle/scanner flag affects it |
| Unit: `test_spot_wallet_uses_quote_and_holdings_at_cost` | Free plus locked quote and inventory, buy/sell commissions, no double count; a buy at cost is not a wallet loss |
| Unit: `test_wallet_unknown_cost_or_quantity_fails_closed` | External/untracked inventory, missing fills or incoherent observation blocks; no mark-price cost invention |
| Unit: `test_source_startup_recovery_branches` | Flat recovery audits R=W; position branch tests W equality and U below/equal/above `-p W/100`, missing U halts |
| Unit: `test_missing_reference_configuration_blocks_selected_feature` | Unset d, p, calendar or required freshness blocks enabled mechanism; proposed profile is not authorization; disabled feature does not alter current required fields |
| Unit: `test_wib_slot_boundaries_and_night_key` | Every listed start/end, midnight crossing and unique starting-date key; use fixture calendar only |
| Integration: `test_halt_lock_survives_restart_and_reference_reset` | Persist lock before cancellation; restart in each feature state; no new epoch before cleanup; later flat reset retains original stop and lock |
| Integration: `test_partial_unknown_or_difference_prevents_release` | Every nonterminal state, cancel timeout, residual holding/dust, unfinished closeout and reconciliation difference blocks |
| Integration: `test_resume_requires_owner_and_next_boundary` | Note, permission, flatness, clean fresh inputs, nothing pending, both strict stops and no other breaker; no immediate mid-slot resume |
| Integration: `test_kill_states_cannot_bypass_reference_lock` | HALTED/CANCELLING/FLATTENING and direct/API resume cannot bypass; stronger state not downgraded |
| Integration: `test_duplicate_boundary_is_atomic_and_audited` | Concurrent/repeated boundary, stale revision and audit failure cannot double-ratchet or release; one audit row per committed change |
| Integration: `test_wallet_watcher_runs_without_signals` | Breach caught without candle, scanner or entry intent; unavailable wallet halts instead of returning zero decline |
| Integration: `test_live_paper_backtest_reference_isolation` | Simulated observations never initialize or change live R, lock or peak snapshots |
| Connector contract: `test_reference_cleanup_exchange_failures` | Success, malformed body, timeout, auth failure, -1021 clock skew, -1003 rate limit, -2010 rejection, partial fill and uncertain cancel all retain correct lock and resolve by query |
| Acceptance: `test_halt_cancel_never_automatic_flatten` | Breach blocks new risk, cancels orders and leaves holdings; no automatic sell or FLATTEN request |
| Acceptance: `test_emergency_exit_not_blocked_by_reference_drawdown` | Otherwise valid protective sell still passes EMERGENCY; existing malformed/UNKNOWN protections remain |
| Acceptance: `test_transition_notifications_are_redacted_and_deduplicated` | One logical halt/resume/slot message across retries/restarts; failed delivery never unlocks |
| Negative authorization: `test_reference_resume_unauthorized_or_missing_idempotency` | Existing permissions and Idempotency-Key enforced; unauthorized callers cannot configure, reset, release or authorize resume |
| Guard: `test_removing_reference_entry_check_admits_breached_state` | With all other checks passing, peak decline zero and W at reference stop (the independent example), normal ENTRY is refused. Disable only the proposed reference ENTRY check in a controlled test double and show the same intent is approved. The protected assertion must fail under that mutation |
| Guard: `test_removing_reference_watcher_allows_running_breach` | With no intent/candle and the same isolated breach, normal watcher stops runtime. Remove only that watcher check and show it stays RUNNING; the guard must fail under mutation |

Also retain the existing breaker, kill-switch independence, audit and architecture
regressions unmodified. Future implementation must run the relevant hermetic
Trader suite and lint with this worktree on PYTHONPATH. This rewrite ran Decimal
arithmetic checks and document/scope checks only; it makes no pytest/ruff claim.

## Open Questions

### Owner decision: keep, replace, or add

| Choice | Benefit | Cost / lost protection |
|---|---|---|
| Keep current breaker | No new wallet basis, calendar or lock machinery; preserves marked-equity protection | Does not implement slide 09; open-profit givebacks can trip CANCEL; existing resume does not enforce the slide's flat/boundary lock |
| Replace current breaker | Wallet loss and recovery semantics match the adapted slide; avoids peak trips caused solely by open-profit givebacks | Removes protection against the example E giveback; wallet loss can miss large unrealised losses; requires cost coverage, state migration, calendar and safer resume; changes meaning of an established control |
| Add beside current breaker | Retains marked-equity loss protection and adds wallet-loss detection/explicit lock | Stops on either condition; more stops and two causes to clear; all new accounting/state/calendar work remains; peak breach can prevent resume even after reference recovery |

My recommendation for the owner's choice is add beside, with separate names and
observed values, because the independent example proves a wallet breach can be
hidden by open profit while E proves replacing would lose peak protection.
This is a recommendation for a decision, not a recommendation to begin implementing
an unchosen option. Until the owner selects one, retain the current system and
make no Risk Engine change. If keep is selected, stop after recording that decision.

If add or replace is selected, the owner must accept the spot W definition, d,
startup p (or its explicit linkage), calendar/time zone and any additional freshness
requirements; approve the recovery/retained-lock-stop and pending-authorization
integration; and resolve the documented contract gaps through the ADR process.
An account-wide scope is my recommendation because the source measures the wallet;
per-strategy budgets would be a different feature and need a separate decision.
The ratchet boundary, exclusion of open PnL, source 0.93 factor, lock and restart
rules are already specified above and are not questions to reopen. Adopting the
source numbers and hours for spot still requires the owner's explicit acceptance.

## Rollout

1. Deliver this spec only for review. No code, settings, migrations, trading mode,
   deployment or live exchange call changes. Record future owner decisions and
   resolve contract gaps before implementation; no approval is presumed here.
2. If selected, implement additive nullable storage and the accepted mechanism
   behind an explicit opt-in, disabled on existing installations. Missing accepted
   inputs prevent enabling/entries. Do not initialize a live reference from paper,
   backtest or historical equity, or convert the proposed profile to a default.
3. Prove the named tests with mocks and rehearse startup, crash cleanup and resume
   before any owner-led live activation. Coordinate backend, API response and
   lock-aware operator behavior; activation is not safe with old resume handlers.
4. Activation requires an owner-reviewed reconciled account/cost basis, no unfinished
   closeout and a valid first live wallet observation. It must not itself resume,
   promote or bypass an existing halt. No live action is authorized by this spec.
5. Roll back application changes while retaining additive data and audit history.
   If a lock or unfinished cleanup exists, remain stopped. An old binary that
   ignores the lock is unsafe for resume; require a lock-aware version or keep
   service stopped until owner-led reconciliation and recovery. No automatic
   liquidation during rollback; holdings remain subject to the existing protections
   while the service runs and the owner's manual recourse while it is down.

This task deliberately writes only this file. The normal record/index/progress/ADR
updates are deferred to the reviewer because the owner's explicit file scope
excludes them. The feature is specified for review, not declared implemented or DONE.
