# Feature Spec: D1 Stock-pick shadow tracking

**Written:** 2026-12-16, before storage, jobs, API or screen implementation

**Task:** D1 (design only); D2 (existing pure functions), D2b (future data guard), D3 (future integration)

**Author:** OpenCode, branch `feat/opencode-d1`

**Status:** Approved by the owner on 2026-12-16 (P2 first; see the 2026-12-16 decisions). No replay run or replay results inspected in preparing this document.

**Spec refs:** `docs/superpowers/briefs/agy-brief.md` sections 1–3;
`docs/02-ARCHITECTURE/00-ARCHITECTURE-OVERVIEW.md`; ADR-001 and ADR-021 in
`MEMORY/DECISIONS.md`; `CLAUDE.md`; `tests/test_architecture_constraints.py`.

The main sections follow `MEMORY/templates/FEATURE-SPEC-TEMPLATE.md` in order.
The final owner-question list follows Rollout so that the document ends with the decisions still needed.
“Author proposal” identifies my calls, including the proposed schema, routes and statistical method.
They are not owner approvals or claims that those objects already exist. Owner numbers remain unset.

## Problem

The owner needs evidence to judge whether the screener's stock picks deserve trust. A score records
conditions observed in bars; it does not demonstrate a probability of rising or an advantage over the
market. The owner has decided that results appear beside the picks, never change a score, criterion or
weight, and never tune a criterion on these data. The first version replays about 190 past sessions
point-in-time, then tracks forward. Entry is the next session open and results are benchmark-relative.
These decisions are settled.

The owner-supplied inventory is four stored market-scan dates, last dated 2026-08-24, versus 248
`daily_trading_summaries` sessions from 2025-09-23 through 2026-12-14 for about 962 issuers. These are
supplied inventory facts, not a database or host inspection performed for D1. The replay uses daily
summaries and does not wait for, read, repair or populate `MarketScanResult`. Why the scan stopped
requires the owner's host investigation; an agent cannot check it here. The forward job also computes
its own observations from summaries. Healthy summary ingestion is necessary; a healthy scan is not.

Author proposal: preserve every issuer-horizon observation, including zero scores and unevaluable
criteria, then compare score-ratio bands and top-N cohorts per session. This avoids selecting a
convenient definition of a pick after seeing its returns. This is evidence about today's frozen
screener rules applied to historical bars, not proof of what an earlier software version displayed.

Scope includes reproducible observation snapshots, simulated outcomes, benchmark coverage, uncertainty,
and visible exclusions. MFE, MAE, ARA/ARB hit flags, intraday liquidity, portfolio sizing, dividends and
adjusted total returns are outside v1. The current function does not compute those metrics. An ARA
entry eligibility check is not an ARA hit-rate metric. Additional metrics require a later specification.

## What `docs/` Already Decides

| Decision or constraint | Source and consequence |
|---|---|
| Analysis remains decision support, without an order, broker or execution path | ADR-001; `docs/02-ARCHITECTURE/00-ARCHITECTURE-OVERVIEW.md`, Shape and Why a Separate Service. This feature creates measurements only. |
| Database and package isolation remains intact | ADR-021. New analysis tables do not enter the `trading` schema; `trader_rw` gets no privileges on them. No import from `aidss_trader` or `aidss_signals`. |
| Decimal money; additive migrations; simulation labels; no agent exchange calls | `CLAUDE.md`, Non-Negotiables, and standing brief sections 1–3. No new remote data collection is needed for replay. |
| Task-specific owner decisions are settled | Current D1 owner instruction: trust assessment, display beside picks, about 190 sessions replay then forward, next-open entry, benchmark comparison, no scoring feedback or tuning. |

The general architecture documents do not decide the stock-pick sampling policy, cost model or
statistical analysis. Those gaps are explicit proposals and Open Numbers below, not invented ADRs.
Before D3 coding, the reviewer must record owner resolutions and any required ADR/backlog entries.
D1 changes only this file; it does not amend the backlog, records, progress board or ADR log.

### Verified implementation facts

| Opened source | What it actually provides |
|---|---|
| `src/aidss/screener/criteria.py` | `CRITERIA_BY_HORIZON`: five criteria in each of `1d`, `7d`, `14d`, `30d` (20 distinct keys). `HORIZON_BARS` maps these labels to 1, 5, 10, 21 bars. `max_score` sums all weights. The labels are reading windows, not promises of future performance. |
| `src/aidss/screener/engine.py` | `horizon_scores(candles)` computes all four horizons once, returning `met` and `unevaluable` keys. `screen_stored` reads `MarketScanResult`, computes score from met weights, reachable `out_of` excluding unevaluable weights, and sorts by descending raw score then ticker. A ratio-based top-N here is an author proposal, not that function's ranking. |
| `src/aidss/monitoring/scan.py` | `MINIMUM_SESSIONS = 60`; `scan_tickers` calls `summaries_for` then `candles_from_summaries`. Its `on_date` labels the run but does not truncate the summaries query. Calling it with an old date is therefore not a point-in-time replay. |
| `src/aidss/collectors/trading_summary.py` | `candles_from_summaries` sorts oldest first, skips zero/missing volume and missing usable OHLC rows, and replaces missing/zero open with previous close or close. `summaries_for` takes the latest rows with a limit, not an as-of cutoff. Neither helper alone enforces a historical cutoff. |
| `src/aidss/db/models/asset.py` | `DailyTradingSummary` has ticker/session identity, nullable raw `open_price`, high, low, close, previous_close, volume, value and `fetched_at`. `MarketScanResult` stores ticker/session, close, matched keys/count, horizon scores and limit proximity. Neither model supplies an IHSG series or corporate-action adjustment. |
| `src/aidss/market/idx_rules.py` | `auto_reject_band(previous_close)` gives `floor` and `ceiling`, or `None` for an unusable reference. Defaults are symmetric 35%, 25%, 20% price bands; the module warns that historical rules can change. It is not a historical rules calendar, tick-size or lot-sizing implementation. |
| `src/aidss/picks/outcomes.py`, `tests/test_stock_pick_outcomes.py` | Existing pure `SessionBar`, `IdxCosts`, `PickOutcome`, `forward_outcome`, `equal_weight_benchmark`, next-open/exit-index arithmetic and Decimal costs. Current checkout still reports a zero-volume exit as `entered=False, reason="no_volume"`. |

Release dependency, explicitly distinguished from that last fact: the owner says a parallel fix in
this release adds `exit_suspended`, `OutcomeTally` and `summarize_outcomes`, whose summaries always
carry `unresolved_share`. Those names are not present in the opened local file. P2 must verify the
landed fix and its exact signature before using it; this document does not invent tally fields or a
call signature. Required post-fix behavior is described below. D2b is a separate future guard.

## Open Numbers

No runtime defaults. P2 may deliver disabled mechanisms, but replay computation and disclosure stay
blocked until all analysis numbers are owner-approved, written into this document and frozen.

**Owner-set on 2026-12-16** (the rows below stay for their wording; these two decisions are final):

- `IdxCosts`: buy 0.15 percent, sell 0.25 percent of traded value (all-in, final tax included on the sale). The
  owner picked these as the closest of three typical retail-broker estimates; they are estimates, not a broker
  statement, and the owner may replace them with the figures on a real contract note before the analysis plan is frozen.
- Minimum before any figure is shown in a cell: 100 completed observations and 20 distinct pick sessions.
- Four score-ratio bands, `[0, 0.25)`, `[0.25, 0.50)`, `[0.50, 0.75)`, `[0.75, 1]`, and one top-N of 20 for every
  session and horizon. This fixes the pre-registered family at 320 cells (80 on the native-horizon diagonal), as the
  Judging section computes.
- Horizons: `1d`, `7d`, `14d`, `30d` map to 1, 5, 10 and 21 exchange sessions (the screener's `HORIZON_BARS`); intervals
  are descriptive 95 percent; replay evaluates about 189 sessions after a 59-session warm-up of the 248 available. The
  exact dates and the source snapshot are fixed when P2 starts, before any result exists.
- Historical auto-rejection: the default bands (35, 25 and 20 percent by price) apply to the whole period; a session whose
  close lies outside the band from the previous close is flagged `corporate_action_suspected`, excluded from the figures
  and counted (the conservative quarantine). Nothing is adjusted.
- Benchmark: the equal-weight proxy only, never called IHSG. A real index series was not requested for now.

Owner decisions of 2026-12-16 (D3 questions):
- Complete summary session: the row count is at least 90% of the median row count of the previous 20 stored sessions
  (the 90% is an owner-changeable number). A shorter session is held back and recorded as incomplete, never used.
- Replay chunk size: 100 issuers per chunk.
- Forward job: runs on weekdays after a session that passed the completeness check is stored; disabled by default until
  the owner activates it.
- D3 scope: P2 first (additive tables, replay job disabled by default, audit), no UI. P3 forward and P4 screen are
  later, separate releases.
- The stored scan stopped because nothing ever queued `market.scan`; fixed in `f63cf6f` (the import now chains it from
  the newest session). Forward tracking does not depend on the scan (see P3).

The analysis plan freezes at the start of P2, once the exact dates and the source snapshot are written down.

| Number | Owner-set? | Open question |
|---|---|---|
| `IdxCosts.buy_fee_pct` | Open, owner number, no default | Buy cost percentage of value, including the owner's applicable charges? Test costs are not production values. |
| `IdxCosts.sell_fee_pct` | Open, owner number, no default | All-in sell cost percentage, including brokerage, final tax and applicable charges, without double counting? |
| Minimum completed sample and minimum distinct pick sessions per displayed cell | Open, owner numbers, no defaults | How many completed observations and independent session clusters before a return, positive share or uncertainty figure may be shown? Counts and suppression reasons remain visible. |
| Score-ratio band boundaries and band count B | Open, owner numbers, no defaults | Author proposal: four bands `[0, .25)`, `[.25, .50)`, `[.50, .75)`, `[.75, 1]`. These are proposed analysis boundaries only. |
| Top-N per session | Open, owner number, no default | Author proposal: N = 20, one fixed N across sessions and horizons. Do not inherit `screen_stored`'s default limit. |
| Outcome horizons in exchange trading sessions | Open, owner numbers, no defaults | Author proposal: labels `1d`, `7d`, `14d`, `30d` map to H = 1, 5, 10, 21, matching existing `HORIZON_BARS`. Labels alone do not authorize this mapping. They do not mean 1, 7, 14, 30 sessions automatically. |
| Replay extent | Owner decided about 190 past sessions | Author proposal: first reserve 59 exchange sessions as warm-up, evaluate the remaining roughly 189 of the supplied 248. Freeze exact dates and source snapshot before results; issuer eligibility still requires 60 actual candles. Latest windows can remain unresolved. |
| Statistical interval level | Open for approval with analysis plan | Author proposal: 95% descriptive intervals. This is not a success threshold or a recommendation gate. |
| Replay chunk size and forward scheduling | Open operational numbers, no enabled defaults | Author proposal: one session split into bounded ticker chunks, after summary ingestion signals a complete session. Owner sets chunk size/resource budget and agrees how completeness is certified before activation. |

The existing 60-candle eligibility rule is reused unchanged, not tuned here. Existing auto-rejection
constants are a versioned data-quality assumption, not newly selected owner risk limits. Historical
applicability must be confirmed before the guard's exclusions can support published evidence.

### Pre-registration, required before looking at any replay result

Author proposal: freeze this paragraph and the resolved Open Numbers in an approved revision before
any replay output, including exploratory aggregates, is viewed. Record every traded issuer for every
screener horizon with its met/unmet/unevaluable keys, fixed criterion weights, score, reachable ceiling
and ratio `score / reachable_ceiling`. A zero ceiling produces a null ratio and a counted unavailable
observation, never zero. Use the proposed four exhaustive ratio bands and one N = 20 only if the owner
approves them; until then these are placeholders and replay is blocked. Within each native screener
horizon, rank by ratio descending then ticker ascending, choose up to N with non-null ratios, and
retain all others for bands. Never fill N using unavailable observations. Do not select membership
using future entry feasibility, return, benchmark inclusion or eventual survival. For each observation
measure all four approved session horizons, keeping the native screener horizon separate from the
outcome horizon. For each of the 20 criterion keys, group observations where that criterion is met in
its native screener horizon, by native ratio band and each outcome horizon. Report completed counts,
mean net and excess return with standard error, positive-net and positive-excess shares with intervals,
and unresolved/excluded counts and shares. Show the native-horizon top-N cohorts separately, using
the same statistics. Keep all registered cells, including suppressed and unfavorable cells. Freeze
costs, calendar, eligibility, missing-data handling, benchmark, guard version, exact replay dates,
statistics and code/source fingerprints with the same revision. No criterion, weight, band, N or horizon
is tuned on these data. A post-results change creates a new, explicitly exploratory analysis version;
it cannot rewrite the registered replay or claim independent validation. Forward observations are
reported separately as the next chronological evidence under the frozen plan.

## Data Model

Author proposal: retain the earlier draft's observation/outcome separation, replacing its close-entry
and excursion fields with the real outcome contract. All names below are proposed additive analysis
tables, not existing models. Every row has `id` (UUID), `origin` (`public_records_simulation`),
`created_at`, version references and provenance. No dependence on current `Asset.is_active` or
`Issuer.is_listed`; metadata joins are optional and cannot remove a ticker.

| Proposed table | Fields and responsibility | Idempotent identity |
|---|---|---|
| `stock_pick_runs` | Mode replay/forward; request key; frozen registration/configuration and fingerprint; code, criteria, outcome, guard and band-rule versions; source snapshot fingerprint; dates; status; checkpoint; considered/completed/unresolved/excluded counts; start/finish/error. | Request key unique; a resumed run keeps the same source and registration identity. |
| `stock_pick_source_bars` | Run source-snapshot reference, ticker, exchange session date; nullable raw open/high/low/close/previous_close/volume/value; source fetched timestamp, missing-row indicator, validation flags, input fingerprint. Preserves the raw inputs used, including zero volume. | `(source_snapshot_id, ticker, session_date)` unique. |
| `stock_pick_observations` | Run/analysis version, pick session, ticker, native screener horizon, eligibility reason, met/unmet/unevaluable keys, frozen weights, score, reachable ceiling, ratio, fixed band, deterministic rank and top-N membership; pick close for provenance only. | `(analysis_version, source_snapshot_id, session_date, ticker, screener_horizon)` unique. |
| `stock_pick_benchmarks` | Entry/exit session, approved H, cost/version references, component tickers and returns/fingerprint, eligible and excluded counts, coverage, proxy return, availability reason. | `(analysis_version, source_snapshot_id, entry_session_date, exit_session_date, horizon_sessions)` unique. |
| `stock_pick_outcomes` | Observation reference; measurement H; evaluation-as-of/source revision; entry/exit session dates; exact `PickOutcome` fields; benchmark reference; data-quality exclusion reason; guard flags; supersedes reference. | `(observation_id, horizon_sessions, evaluation_revision)` unique; retrying the same evaluation does not duplicate it. |
| `stock_pick_audit_events` | Run reference, actor, event type, request/chunk key, timestamps, configuration/source fingerprints, counts and error classification. Append-only audit row per run, plus start/chunk/failure/completion/resume and publication-setting mutations. | `(run_id, event_key)` unique. A new run cannot be admitted without its audit row. |

`PickOutcome` fields are `horizon_sessions`, `entered`, `reason`, `entry_price`, `exit_price`,
`net_return_pct`, `benchmark_return_pct`, `excess_return_pct`. The separate data-quality fields are
wrapper metadata, not additions claimed to exist on that dataclass.

Author proposal: SQL `Numeric` mapped to `Decimal` for prices, volume, costs and returns; price
precision at least the existing `Numeric(24, 8)`, volume at least `Numeric(28, 2)`. Select return
precision in P2 to avoid rounding before aggregation; API decimals are strings. Criterion weights
and scores are currently floats in the screener. Freeze their existing values without changing
scoring; convert their string representations when storing ratios. Statistical calculation may use
floats within the statistic only. Money never passes through float.

Create new tables through the analysis migration stream, without altering, dropping or backfilling
existing source tables. Optional measurement fields are nullable; absent data never becomes zero.
New identity/provenance fields must be validated for new rows. Observations, source snapshots,
benchmark components, audit events and outcome revisions are immutable. Only run state/checkpoints
are mutable, transactionally audited. Pending outcomes mature via appended revisions; reads select
the latest revision at an explicit evaluation cutoff, never count all revisions as separate samples.

Author proposal: analysis worker can insert evidence and update audited run checkpoints; API gets
read access to evidence and no direct mutation of observation/outcome rows; `trader_rw` has no access.
Use migration ownership distinct from serving credentials. Retain registered evidence, input snapshots
and audit events without automatic deletion in v1. Any later retention policy needs an explicit
owner decision and cannot erase unfavorable results selectively.

### Replay algorithm, cost and recovery

Author proposal:

1. Validate the frozen registration, owner numbers, D2 fix and D2b dependency. Capture an immutable
   source snapshot from stored daily summaries and a sorted exchange-session calendar. Do not use
   today's issuer directory as the universe. Require complete source sessions as agreed in Open
   Numbers; a missing whole session cannot silently shorten a horizon.
2. For each pick session t in the frozen range, take the universe of tickers with positive-volume
   summaries on t. This includes issuers later delisted and excludes names not yet trading on t.
   Preserve candidate and exclusion counts, including insufficient history.
3. For each ticker, select only source summaries with `session_date <= t`, sorted ascending. Feed
   that truncated prefix to `candles_from_summaries`, then check the existing 60-candle minimum and
   call `horizon_scores(candles)` once for all four native screener horizons. Do not call
   `scan_tickers(on_date=t)`, `screen_stored`, or an untruncated latest-history query. Future bars may
   exist in the source snapshot but must be unreachable by the selection calculation.
4. Freeze weights, met and unevaluable results; derive score and reachable denominator as
   `screen_stored` does, then ratio, band and the separately proposed ratio ranking. Persist an
   observation for every issuer-horizon, with an eligibility reason and nullable scores where
   computation is unavailable. Empty `horizon_scores` is unavailable, not an all-false screen.
5. Evaluate each registered measurement H against the separate exchange-session-aligned raw bar
   sequence described below. Construct each benchmark once per entry/exit window from the full
   eligible market, not just the selected picks. Run the D2b quality guard before publishing returns.
6. Commit a bounded ticker chunk's rows, checkpoint and audit event atomically. Checkpoint includes
   session and ticker range, registration and source fingerprints. A worker lease prevents overlapping
   ownership; unique keys still protect retries. On crash roll back the unfinished chunk, resume from
   the last committed checkpoint, and retry with the same identities. A source/code/config change
   creates a new analysis version, never silently resumes a different experiment.
7. Mark a run complete only after all planned session/ticker chunks and membership ranks reconcile.
   API publication cannot expose half-ranked sessions or partially aggregated runs as final evidence.

The source comment in `horizon_scores` estimates about 44 ms per issuer for a shared indicator
snapshot, not 44 ms per horizon. At about 962 issuers that is roughly 42 seconds per session, commonly
rounded to 40 seconds; about 190 sessions is roughly 2.2 CPU hours, or about two hours before storage
and validation overhead. These are planning estimates, not a benchmark run for D1. Roughly 183,000
issuer/session calculations produce up to about 731,000 native-horizon observations before
eligibility exclusions, with four measurement windows each under this proposal. Chunking bounds
retry work and memory. This runs as an explicit background job, never in a request or at startup.

Stored records can have been revised after their session: `sync_summaries` updates changed values.
Truncating dates prevents future-bar look-ahead but does not reconstruct original publication vintages.
Fingerprint the frozen source and disclose this limitation; do not claim a historical live replay.

## API (operator or exchange)

Author proposal: read-only routes, not yet implemented. Permission labels below are proposed new
analysis permission strings, not claimed existing enum members. Resolve registration in P4.

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | `/stock-picks/evidence` | `stock_pick:read` | Registered cohort figures, uncertainty, all denominators, unresolved and excluded coverage; replay and forward separated. |
| GET | `/stock-picks/evidence/{ticker}` | `stock_pick:read` | Session/native-horizon observations, simulated measurement windows and their reasons/provenance. |
| GET | `/stock-picks/runs/{run_id}` | `stock_pick:inspect` | Run status, source cutoff, registration and resumable progress; no secrets or host configuration. |

Responses carry origin, simulation label, analysis/source versions, benchmark identity, cost model,
native and outcome horizon, data cutoff, sample counts, uncertainty fields, `unresolved_share`,
reason counts and suppression reason. Below the minimum sample, figure fields are null in the API
itself, not merely hidden in the frontend. Unresolved shares and coverage counts remain available.
Unavailable is distinct from an empty cohort, loading, authorization failure or job failure.

Author proposal: no HTTP mutation route in v1. An authorized operator starts/resumes the disabled
job mechanism with a request idempotency key, audited as above; this is a future internal entry point,
not an existing CLI command. Any later API mutation must require a separate permission,
`Idempotency-Key` and audit event. No GET schedules work or repairs stale data.

On the picks screen show evidence next to the corresponding picks without re-ranking or altering
their score, met criteria or weights. Show the native/outcome horizon distinction, date range, costs,
proxy identity, completed n, standard error/interval, unresolved share and exclusions together.
Insufficient evidence reads “Insufficient sample”; pending reads “Awaiting exit”; unavailable reads
its reason, never 0%. The screen also needs loading, empty and error states. It must not call a figure
a recommendation or a score ratio a probability. No new screen layout or visual asset is designed by D1.

## Exchange Interaction (if any)

None. Read stored public IDX records only; no signed request, new collector or exchange endpoint.
Retry policy is limited to idempotent local chunk work. P3 consumes committed summary sessions and
uses the same point-in-time calculation rather than depending on the market scan. Delayed ingestion
pauses new forward observations; it does not fabricate a session or substitute another date.

### Exact forward-outcome contract

`SessionBar` contains date, open/high/low/close, nullable previous_close and volume, all numeric
values Decimal. `IdxCosts` requires explicit `buy_fee_pct` and `sell_fee_pct`, with no defaults.
`forward_outcome(bars, pick_index, horizon_sessions, costs, benchmark_return_pct)` returns
`PickOutcome`; a nonpositive horizon or out-of-range pick index raises `ValueError`.

Let i be `pick_index` and H the approved session horizon:

- Entry E is `bars[i + 1].open`, never the pick-day close. Exit X is
  `bars[i + H].close`. H = 1 enters and exits on the next exchange session, at open and close.
- `net_return_pct = (X * (1 - sell_fee_pct / 100) / (E * (1 + buy_fee_pct / 100)) - 1) * 100`.
  Costs are percentages of value; percentages, prices and arithmetic use Decimal. No assumed price
  improvement, slippage guarantee, lot-sized portfolio or real fill is implied by this formula.
- `excess_return_pct = net_return_pct - benchmark_return_pct`; it is null when either input is null.
  A net-only row with an unavailable benchmark cannot join excess-return statistics.
- The function may inspect only through index `i + H`. Pick generation independently may inspect
  only through i. Outcomes are not partial returns while waiting for an exit.

| Reason | Entered / measurements | Meaning and treatment |
|---|---|---|
| `awaiting_entry` | False; entry, exit, net and excess null | Next exchange session not available yet. Count pending; never infer an open. |
| `no_volume` | False; prices, net and excess null | Entry volume <= 0. Retain as a failed simulated entry in the cohort denominator. |
| `locked_at_ara` | False; prices, net and excess null | Entry open equals `auto_reject_band` ceiling and high == low == open. Reference is entry previous_close, falling back to pick close only if previous_close is None. |
| `invalid_entry_price` | False; prices, net and excess null | Entry open <= 0. No fallback to a close for simulation. |
| `awaiting_exit` | True; entry retained, exit/net/excess null | Valid entry but exit index not available. Unresolved. |
| `exit_suspended` | True; entry retained, exit/net/excess null | Required parallel fix: target exit volume <= 0 after entry. Unresolved, never removed from cohort or treated as a zero return. |
| `ok` | True; entry, exit and net present; excess conditional on benchmark | Completed simulation passing wrapper data-quality checks. |

All branches preserve the supplied benchmark field. Entry checks precede the missing-exit check;
do not reinterpret a blocked entry as an unresolved exit. The local pre-fix zero-volume-exit test
expects `no_volume`; P1 must land the parallel fix and update that assertion before integration.
`OutcomeTally` and `summarize_outcomes` are required release helpers; every summary must include
`unresolved_share`, even if zero or no completed return exists. Verify their landed API rather than
duplicating an incompatible tally in the job.

### Exchange sessions versus indicator candles

Author proposal: H counts exchange trading sessions on a frozen market calendar, not an issuer's
next H positive-volume rows and not calendar days. Build outcome `SessionBar` sequences on that
calendar directly from raw `DailyTradingSummary`, preserving zero-volume sessions and their dates.
Do not reuse `candles_from_summaries` for outcomes: its skipped rows would move an exit past a
suspension, and its open substitution would invent the prescribed entry price.

Author proposal: a raw zero open stays zero and is `invalid_entry_price`; a null open is counted
as a missing-input exclusion before calling the pure function. Null required values, nonfinite
numbers, nonpositive exit close or inconsistent positive-volume OHLC are also wrapper exclusions,
not silently sanitized bars. No new `PickOutcome.reason` is claimed for these wrapper conditions.
A missing per-issuer row on a known completed exchange session stays on the calendar as missing
evidence; it must not compress indices or become a fabricated zero-volume `SessionBar`.
Keep it unresolved if an entered observation's exit cannot be established, with a separate
missing-exit-data count. Only an actual zero-volume exit supports `exit_suspended`.

An issuer suspended or delisted before the target exit remains unresolved indefinitely unless an
authentic record resolves that specific exit. Do not advance to its next traded day, carry forward
a close, assume liquidation proceeds, or drop it. No arbitrary unresolved expiry exists. Ticker reuse
or uncertain issuer identity is a counted quality exclusion, not proof of historical continuity.

### Benchmark proxy, never IHSG

There is no IHSG/index series in this repository. The proposed benchmark is the equal-weighted return
of all issuers that traded on both the entry and exit exchange sessions for the same window, using
the same next-open to exit-close convention. Author proposal: compute each component net of the same
approved `IdxCosts` to compare like with like, then call `equal_weight_benchmark(returns_pct)` on the
valid Decimal component returns. That helper only averages supplied returns; membership, dates,
costs and quality checks are the job's responsibility. Empty input returns None.

Use the full intersection of positive-volume issuers on those dates, independent of picks, watchlists
or today's listed status. Count missing/invalid raw prices, ARA-blocked entry simulations and guard
exclusions separately; publish valid component count and coverage beside the proxy. Its eligibility
rule necessarily conditions on endpoint availability and has endpoint-survival bias. It does not
make a suspended pick disappear from pick denominators. Share identical benchmark records for
identical windows; do not compute a criterion-specific benchmark.

Label it “Equal-weight public-records proxy, net of stated costs”. It is not IHSG and must never be
labelled IHSG in an API field, screen, export or comparison. It has no index weights or total-return
adjustments. Adding a genuine index series, with licensing and adjustment rules, is a separate owner
decision; it creates a separately versioned benchmark, not a relabelled proxy.

## Risk and Safety

### Corporate actions and survivorship

Raw bars are unadjusted: a split can resemble a crash, and cash dividends are absent from price
returns. D2 does not detect corporate actions. Required later work D2b is a pure guard that computes
`auto_reject_band(row.previous_close)` and flags `corporate_action_suspected` when a session's close
is strictly below the floor or strictly above the ceiling. Exact boundaries alone do not flag.
This is a suspicion, not a verified corporate action: incorrect data or inapplicable historical band
rules can also trigger it. Missing/unusable references produce counted unavailable quality checks,
never a confident clean result. Do not substitute the previous row's close to hide a discrepancy.

Author proposal: exclude affected measurements from all return/share figures, retain them in total
cohort counts, show `corporate_action_suspected` counts and exclusion share, and apply the same guard
to benchmark components. A flag anywhere from entry through exit invalidates the window. Also
quarantine an observation whose indicator input prefix contains a flag, because the split can distort
its score before entry. Retain the raw calculated criteria for provenance but do not count that
observation as clean evidence. This conservative v1 policy may suppress many long-horizon cells;
show that cost rather than back-adjusting unverified data. Reinstatement requires a new documented
source/analysis revision. P2 figures stay disabled until D2b is available and historical band
applicability is resolved. The guard cannot detect every action; disclose residual risk.

The point-in-time universe comes from session summaries, including later disappearances, never
current survivors. That limits survivorship bias only within the source's historical coverage; it
cannot recover issuers or publication vintages that are missing from stored records.

### Judging the evidence

Author proposal: descriptive evidence only, no automatic trust/pass threshold. A figure is usable
only alongside its uncertainty and coverage. Each registered cell must carry total observations,
completed n, benchmark-complete n for excess, distinct issuer count, distinct pick-session count,
entry-failure reasons, pending/unresolved counts and exclusions. Deduplicate revisions first.

For every cell:

- Show mean net return and mean excess return with their respective n and standard error. Compute
  uncertainty with pick-session clusters, allowing correlated issuers in a session: for values x,
  n observations and G distinct sessions, use
  `SE = sqrt((G / (G - 1)) * sum_g[(sum_in_g(x - mean))^2] / n^2)` for G > 1.
  This is an author-proposed descriptive cluster SE, not evidence of independent stock returns.
- Show positive-net and positive-excess shares separately, where positive means strictly > 0,
  with n and a proposed 95% interval. Author proposal: apply the same cluster SE to binary indicators
  and show `share +/- 1.96 * SE`, clipped to [0, 1], explicitly labelled an approximate interval.
  Do not present this approximation as an exact binomial interval.
- Require both owner-set minimum completed n and minimum distinct sessions; otherwise return null
  statistics and “Insufficient sample”. A single cluster cannot produce uncertainty. Overlapping
  horizon windows also correlate sessions; these SEs can understate that dependence. Disclose this
  limitation alongside the intervals and do not use them for significance claims.
- Always place unresolved count/share beside every figure, including complete cells. Define the
  share as unresolved observations divided by all registered observations in that cohort, before
  return exclusions. Include `awaiting_exit`, `exit_suspended`, `awaiting_entry` and missing exit
  evidence; show their breakdown, especially the first two. Entry failures are counted separately.
  Empty cohort share is null with denominator zero, never a claim of perfect resolution. Use the
  landed `summarize_outcomes` contract for pure outcomes and reconcile wrapper-only missing-data
  cases visibly. Do not silently change its denominator; disclose any additional coverage measure.
- Show quality exclusions and benchmark-unavailable counts next to unresolved coverage. Excess
  uses only matched benchmark-complete observations; net may have a larger n. Completed-only
  means are conditional on resolving an exit, not an estimate of all picks' realized performance.

The pre-registered criterion family contains **20 criteria x 4 measurement horizons x B ratio
bands**. Under the proposed B = 4 this is **320 cells**, before two return measures or two positive
shares. These cross-measurements use each criterion's native screener band; they do not invent
criteria in another screener horizon. The native-horizon diagonal is 5 x 4 x 4 = 80 of those cells.
The separate top-N family has 4 native screener horizons x 4 measurement horizons = 16 cells.
With hundreds of cells, a few attractive cells are expected by chance. For illustration, 320
independent tests at 5% would yield about 16 false positives under a null; the actual cells overlap
and are dependent, so that is not a measured false-positive count. Report all cells and the
registered family size, with no “best criterion” claim, cherry-picked leaderboard or tuning.
If approved B differs, replace 320/80 with the resolved counts before replay, not after results.

About eight months of pick sessions is **one market regime**. More issuer rows do not create more
regimes. Replay and forward counts stay separate; sparse 200-bar criteria and IPO history gaps must
remain visible. No figure is a recommendation or evidence of a tradable profit after unmodelled
liquidity, slippage, taxes not included in the owner costs, or corporate-action effects.

### Honesty and fail-closed behavior

Every figure, table, tooltip, API response and export must carry “Simulation from public records;
not investment advice.” Forward tracking is still a simulation, never a real fill or account return.
Show assumed costs, raw/unadjusted prices, proxy identity and cutoff. Missing configuration, source
completeness, guard verification or benchmark evidence suppresses affected statistics and exposes
the reason. A job error pauses the job and preserves the checkpoint; it never publishes a successful
partial run. This is an evidence halt, not a change to the Trader's mode or kill switch.

There is no order path and therefore no Risk Engine bypass, model-generated order field or funded
action. Neither AI nor outcome statistics may feed the screener's criteria, scores or weights.
Table names use `stock_pick_*`; proposed routes avoid all forbidden fragments in
`tests/test_architecture_constraints.py`. Do not change that guard to admit this feature.

## Security

Author proposal: existing platform authentication plus explicit new analysis read/inspect permissions
on the proposed routes. Ordinary evidence readers cannot start jobs, change the frozen registration,
edit evidence or see operational errors containing host details. Worker identity is scoped to these
analysis tables and stored source reads, with no trading-schema credentials or permissions.

No new secret, broker account, outbound destination or egress allowance. Logs and audit rows contain
run IDs, fingerprints, counts and sanitized errors, never connection strings, tokens or private
portfolio data. Source data are public; authenticated access still applies to the service. Any
operator-controlled publication/configuration mutation must leave an audit event before taking effect.

## Tests

These names are requirements before future implementation, not tests added or run by D1. Existing
names below were verified by opening the file. All future fixtures are local; no production calls.

| Category / phase | Test names | Required assertion |
|---|---|---|
| Existing D2 unit, `tests/test_stock_pick_outcomes.py` | `test_hand_computed_outcome_and_costs`; `test_entry_uses_next_open_not_pick_day_close`; `test_incomplete_window_returns_none_never_partial`; `test_locked_at_ara_blocks_entry`; `test_zero_volume_entry_or_exit_blocks_outcome`; `test_no_lookahead_past_exit_horizon_and_equal_weight_benchmark` | Preserve hand arithmetic, next open, incomplete nulls, entry lock and no-look-ahead. The zero-volume exit assertion must change with the parallel fix; its current expectation is not the release requirement. |
| P1 D2 fix, proposed names | `test_exit_suspended_keeps_entry_and_is_unresolved`; `test_summary_always_carries_unresolved_share`; `test_summary_empty_cohort_has_no_false_resolution`; `test_each_registered_horizon_uses_pick_index_plus_h`; `test_invalid_entry_price_and_invalid_indices`; `test_empty_benchmark_keeps_excess_null` | Verify landed `OutcomeTally`/`summarize_outcomes`, denominator disclosure, all approved indices and invalid-input branches. |
| P1 D2b guard, proposed names | `test_corporate_action_suspected_beyond_each_band`; `test_band_boundary_is_not_corporate_action_suspected`; `test_missing_previous_close_is_not_clean`; `test_action_in_prefix_or_measurement_window_excludes_figures`; `test_guard_removal_admits_split_crash` | Exact Decimal boundaries, counted unavailable references and exclusion propagation. The split fixture must fail when the guard is removed. |
| P2 replay, proposed names | `test_replay_truncates_before_horizon_scores`; `test_future_bars_cannot_change_pick_membership`; `test_replay_ignores_absent_or_stale_market_scan`; `test_replay_uses_session_universe_not_current_survivors`; `test_replay_records_all_issuer_horizons_and_unevaluable_keys`; `test_ratio_zero_ceiling_and_ticker_ties` | Append absurd future bars and change current listings without affecting past picks; monkeypatch stored-scan access to fail; verify no hidden top-N-only recording. |
| P2 outcome adapter/benchmark, proposed names | `test_outcome_calendar_keeps_zero_volume_sessions`; `test_missing_raw_open_is_not_substituted`; `test_missing_exit_row_stays_unresolved`; `test_delisted_exit_never_disappears`; `test_benchmark_uses_full_endpoint_intersection`; `test_benchmark_costs_and_exclusions_are_explicit`; `test_proxy_never_labelled_ihsg` | Same exit date despite suspension, no fabricated raw bars, all eligible benchmark tickers, exact cost basis and visible coverage. |
| P2 storage/audit, proposed names | `test_chunk_retry_is_idempotent`; `test_crash_resumes_last_committed_chunk`; `test_checkpoint_and_evidence_commit_together`; `test_duplicate_workers_cannot_duplicate_observations`; `test_changed_snapshot_requires_new_version`; `test_every_run_has_audit_row`; `test_pending_revision_does_not_double_sample`; `test_additive_migration_preserves_source_rows`; `test_trader_role_cannot_access_stock_pick_evidence` | Interrupted and concurrent fixture jobs equal a clean run, audit admission is mandatory, immutable revisions preserve history and schema isolation holds. Privilege test needs a separate authorized local PostgreSQL rehearsal. |
| P3 forward, proposed names | `test_forward_waits_for_complete_summary_session`; `test_forward_is_independent_of_scan`; `test_forward_and_replay_same_prefix_agree`; `test_late_source_revision_preserves_original_evidence`; `test_unresolved_never_expires_or_moves_exit` | No incomplete-session publication; shared point-in-time selection; appended corrections; persistent unresolved outcomes. |
| P4 statistics/API, proposed names | `test_mean_and_cluster_se_against_hand_example`; `test_positive_share_interval_and_denominators`; `test_minimum_sample_suppresses_api_figures`; `test_every_figure_has_unresolved_share_and_exclusions`; `test_registered_cell_count_and_all_cells_retained`; `test_replay_and_forward_are_separate`; `test_partial_run_is_not_published` | Hand-computed uncertainty and denominator checks, null suppressed values, full family enumeration and no partial evidence presented as complete. |
| P4 acceptance/negative authorization, proposed names | `test_evidence_next_to_picks_cannot_change_scores`; `test_simulation_label_costs_and_proxy_visible`; `test_evidence_loading_empty_error_and_suppressed_states`; `test_evidence_routes_reject_anonymous_and_missing_permission`; `test_reader_cannot_mutate_or_start_job` | Frozen score/criterion/weight snapshots unchanged before and after evidence; every visible figure carries disclosure and coverage; permissions enforced. |
| Existing architecture guards, unmodified | `test_no_order_or_broker_tables_exist`; `test_no_execution_endpoints_are_exposed`; `test_no_execution_identifiers_in_source` in `tests/test_architecture_constraints.py` | Run the full architecture file, plus a proposed `test_stock_pick_modules_do_not_import_trading_packages` to cover both forbidden package imports. |

Connector contract tests are not applicable: no connector is added. P2–P4 require hermetic integration
tests with revised, missing, suspended, delisted and split-like records. Before their eventual PRs,
run repository lint and the hermetic suite with this worktree's `src` on `PYTHONPATH`; name actual
test results in those PRs. D1 is a document review, not a claim that any future test passes.

## Open Questions

Only the owner decisions listed at the end remain open. The trust-assessment purpose, display-only
behavior, next-open entry, benchmark comparison, approximate replay extent then forward tracking,
and prohibition on tuning are not questions. Owner numbers are enumerated in Open Numbers and must
be resolved there before the pre-registration can be frozen.

## Rollout

Author proposal: each phase is separately deployable, additive and disabled by default. Deployment
alone never starts replay, schedules forward work or publishes figures. The owner reviews D1 before
D3 implementation. No host action, migration or replay is authorized by this document alone.

| Phase | Deliverable and enablement gate | Rollback |
|---|---|---|
| P1 | Pure D2 functions already exist in this checkout; verify the parallel suspended-exit/tally fix in the release. Add D2b guard separately with the named tests. No job, table or UI is activated. | Revert the application version; functions alone have no persisted side effects. Do not enable dependent phases without the fix and guard. |
| P2 | Additive analysis tables, immutable source snapshots, replay job, checkpoint/idempotency and audit. Ship mechanisms disabled. Owner approves all numbers and frozen registration, source/calendar completeness and historical band rules before an explicit replay start. Validate complete-run counts before publication. | Stop admitting chunks, finish or roll back the current transaction, preserve checkpoint/audit and new tables, restore previous application. No destructive downgrade. Resume only with identical fingerprints; otherwise use a new version. |
| P3 | Separate opt-in forward job after committed complete summary sessions; share P2 selection and outcome logic. Scan health is irrelevant. Keep replay and forward labels/counts distinct. | Disable scheduling, preserve pending observations and revisions, restore prior application. Resume from committed checkpoint without changing entry/exit dates. |
| P4 | Read-only API and evidence beside picks, independently gated off. Enable only for complete registered runs with minimum samples and mandatory simulation/uncertainty/coverage fields. No scoring feedback. | Hide evidence and disable routes through the publication gate, restore previous API/frontend; storage and jobs can remain disabled or continue only if separately authorized. Existing picks remain available. |

This feature has no open positions or funded state to manage during rollback. Retain unfavorable,
excluded and unresolved evidence across rollback. Record every activation/deactivation and run
transition. A later retention policy or real index feed is a separate change with its own review.

### Open questions for the owner

1. What buy and all-in sell percentages should `IdxCosts` use, and what charges do those totals include?
2. What minimum completed n and minimum distinct pick-session count permit a figure to be shown?
3. Approve or replace the proposed four score-ratio bands and single top-N value; approve ratio ranking
   with ticker tie-breaking and recording all issuer-horizon observations rather than a selected subset.
4. Approve or replace the proposed outcome mapping 1, 5, 10, 21 exchange sessions, all four measurements
   per native-horizon observation, and the exact replay dates after warm-up. Approve the frozen analysis
   family/statistics and proposed 95% descriptive intervals before viewing any replay result.
5. Confirm which historical IDX band rules apply to the source period, and approve the conservative
   D2b quarantine policy for both indicator prefixes and measurement windows in unadjusted data.
6. Approve the net-of-stated-costs equal-weight proxy and its coverage disclosure. Is a separately
   sourced, licensed real index series wanted in a later phase? The proxy will never be called IHSG.
7. What certifies a complete summary session on the host, and what chunk/resource budget and forward
   schedule should be activated? Why did the stored market scan stop at 2026-08-24? Only the owner can
   investigate that host state; resolving the scan outage is not a dependency of this replay design.
