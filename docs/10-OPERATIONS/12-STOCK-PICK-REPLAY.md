# Stock-Pick Shadow Tracking Replay Runbook (P2)

**Status:** **DISABLED by default** (`AIDSS_STOCK_PICK_REPLAY_ENABLED=false`). Nothing schedules this job automatically. Owner-initiated only.

**Spec reference:** `MEMORY/specs/D-stock-pick-shadow-tracking.md` (owner decisions of 2026-12-16).

**Audience:** Project owner / host operator. Agents never run a real replay, never connect to the VM or production database, and never alter frozen registration numbers.

> **Simulation from public records; not investment advice.**

---

## 1. Purpose and Honesty Limits

The P2 replay exists to test whether the IDX screener's stock picks deserve trust by replaying stored `daily_trading_summaries` point-in-time with no look-ahead. Evidence is for evaluation and display only: it **never** changes a screener score, criterion, or weight, and nothing is tuned on these data.

Every reader and operator must keep six hard limits in mind:

1. **Simulation from public records, not real fills:** Every return is simulated from end-of-day public IDX summaries using next-session open entry and session `pick_index + H` close exit, net of the owner's retail-broker cost estimates (`0.15%` buy, `0.25%` sell in `deploy/analysis/stock_pick_registration.json` — estimates, not a broker statement). Intraday liquidity, slippage, lot-sized portfolio construction, and cash dividends are not modelled.
2. **Equal-weight benchmark proxy — never IHSG:** There is no IHSG index series in this repository. Excess returns compare against `"Equal-weight public-records proxy, net of stated costs"`, built from all issuers with positive volume on both entry and exit dates. It has endpoint-survival bias, carries no index weights or total-return adjustment, and must never be labelled or presented as IHSG.
3. **One market regime:** Roughly 189–190 pick sessions after a 59-session warm-up (about eight to twelve months) is **one market regime**. Having ~962 issuers per session does not multiply the number of regimes.
4. **Descriptive intervals, not significance claims:** The registered 95% pick-session-clustered intervals are descriptive uncertainty summaries. Multi-session horizons (`5`, `10`, `21` sessions) overlap and remain correlated across sessions, so cluster standard errors can understate true dependence. The pre-registered family has 320 criterion cells (80 on the native-horizon diagonal) plus 16 top-N cells; some attractive cells occur by chance. Every registered cell, including suppressed and unfavourable cells, is retained.
5. **Corporate-action quarantine:** Stored `daily_trading_summaries` are unadjusted for splits, rights issues, or dividends. The D2b guard (`guard_version: d2b-1`) applies default IDX auto-rejection bands (`35%`, `25%`, `20%` by price) and flags `corporate_action_suspected` whenever a close lies strictly outside the band from `previous_close`. Flagged indicator prefixes and measurement windows are excluded from return figures and counted visibly; no price is back-adjusted. Residual risk remains for corporate actions that stay inside the band or where historical band rules differed.
6. **Source vintage limitation:** `sync_summaries` overwrites changed values when re-synced. Truncating reads at `session_date <= t` prevents future-bar look-ahead, but cannot reconstruct original day-`t` publication vintages. The replay fingerprints its frozen source snapshot and discloses this limitation rather than claiming a live historical tape.

---

## 2. Prerequisites

Before running Step 1 on the host:

- Analysis migrations are applied through `b7e4c2a91f03` (the six additive `stock_pick_*` tables exist and are empty before the first replay).
- The `worker` image contains both the replay handler (`stock_picks.replay`) and the CLI (`aidss.picks.replay_cli`).
- Keep `worker` at a **single replica** (`replicas: 1`). Never enable replay settings on `api`, `frontend`, `trader`, or `signals`.
- Confirm `deploy/analysis/stock_pick_registration.json` is present and readable inside the `worker` container at the path you will configure in Step 3.

---

## 3. Exact Owner Steps in Order

Run every step below sequentially. Do not skip Steps 1–2 before enabling the worker.

### Step 1 — Run the read-only session completeness report

Inspect `daily_trading_summaries` before freezing or starting any replay. This script opens a read-only session, runs one grouped `SELECT`, writes nothing, and exits `0`:

```bash
docker exec -i stocks-worker-1 python - \
  --registration /app/deploy/analysis/stock_pick_registration.json \
  < deploy/analysis/stock_pick_session_report.py
```

(From a local checkout with `PYTHONPATH=src` pointed at a non-production database: `python deploy/analysis/stock_pick_session_report.py --registration deploy/analysis/stock_pick_registration.json`.)

Check the output carefully:

- Each stored `session_date` prints its row count, the median of the previous 20 stored sessions (`median_20`), the completeness threshold (`completeness_pct` of that median, `90%` in the owner registration), the verdict (`complete`, `held_back`, or `not_certifiable`), the raw `session_completeness` reason (`ok`, `incomplete_session`, or `insufficient_prior_sessions`), and `in_range` for dates inside `[replay_start, replay_end]`.
- Review the `totals:` block at the bottom, especially `in_range_held_back` and `in_range_not_certifiable`.
- The first 20 stored sessions are always `not_certifiable` (`insufficient_prior_sessions`); those belong to the 59-session warm-up before `replay_start`.
- Any `held_back` session inside `[replay_start, replay_end]` means the stored summary table has fewer than `90%` of the prior-20 median rows on that date; decide whether to investigate ingestion gaps before proceeding.

### Step 2 — Review the frozen registration with `show`

Validate `stock_pick_registration.json` and inspect every field and its SHA-256 fingerprint before any replay output exists:

```bash
docker exec stocks-worker-1 python -m aidss.picks.replay_cli show \
  --registration /app/deploy/analysis/stock_pick_registration.json
```

Expected output starts with `Simulation from public records; not investment advice.`, lists all 13 registration fields (`analysis_version`, `buy_fee_pct`, `sell_fee_pct`, `completeness_pct`, `bands`, `top_n`, `horizons`, `interval_pct`, `warmup_sessions`, `replay_start`, `replay_end`, `guard_version`, `chunk_size`), and ends with the 64-character `fingerprint:`.

Record that fingerprint before starting. Changing any single field changes the fingerprint; once results have been viewed, do not edit the registration in place — any later change requires a new, explicitly exploratory `analysis_version`.

### Step 3 — Set the two settings on `worker`

In your host-local Compose override (outside git, mode `0600`, touching **only** `worker`), set both settings:

- `AIDSS_STOCK_PICK_REPLAY_ENABLED=true` (`stock_pick_replay_enabled`)
- `AIDSS_STOCK_PICK_REGISTRATION_PATH=/app/deploy/analysis/stock_pick_registration.json` (`stock_pick_registration_path`)

Recreate **only** `worker` with `--no-build --no-deps` (see `CLAUDE.md`, Traps — never omit `--no-deps`, or Compose may recreate PostgreSQL):

```bash
cd ~/stocks
docker compose -f docker-compose.yml -f ~/aidss-stock-pick-replay.yml \
  up -d --no-build --no-deps worker
```

Confirm `worker` is running without tracebacks (`docker logs --tail 50 stocks-worker-1`). Setting these variables enables the handler to accept a queued job; **nothing starts automatically**.

### Step 4 — Start (enqueue) the replay with an explicit request key

Choose a unique, descriptive `--request-key` (for example `replay-v1-2026-12-17`) and enqueue the replay job:

```bash
docker exec stocks-worker-1 python -m aidss.picks.replay_cli start \
  --request-key <unique-request-key> \
  --registration /app/deploy/analysis/stock_pick_registration.json
```

What `start` does:

1. Prints `Simulation from public records; not investment advice.`.
2. Refuses (exits non-zero, writes nothing) if `stock_pick_replay_enabled` is not `True`.
3. Validates the registration JSON with `registration_from_mapping`; refuses if any field is missing or inconsistent.
4. Enqueues job type `stock_picks.replay` with payload `{"request_key": "<key>"}` and idempotency key `dedup_key="stock-pick-replay:<key>:0"`, then prints `job_id`, `status` (`enqueued` or `deduplicated`), `request_key`, `dedup_key`, and `registration_fingerprint`.
5. **Admits nothing itself:** `start` does not insert a `stock_pick_runs` row. The worker job performs run admission, source snapshot capture, chunk computation, checkpointing, and audit logging.

Re-running `start` with the exact same `--request-key` is safe and idempotent: the queue deduplicates on `stock-pick-replay:<key>:0` and returns the same `job_id`.

### Step 5 — Watch progress with read-only `status`

Poll run progress as often as needed (strictly read-only; writes nothing):

```bash
docker exec stocks-worker-1 python -m aidss.picks.replay_cli status \
  --request-key <unique-request-key>
```

Optional flag: `--audit-limit <N>` (default `10`) controls how many recent `stock_pick_audit_events` lines are printed.

What to expect:

- Immediately after Step 4, before the worker claims the queued job and admits the run, `status` exits non-zero and prints `Unknown request_key: <key> (no replay run recorded yet).`. Wait a few seconds and check again.
- Once admitted, `status` prints `run_id`, `mode` (`replay`), `status` (`pending`, `running`, `paused`, `completed`, or `failed`), `analysis_version`, `registration_fingerprint`, `source_snapshot_fingerprint`, date range, `source_cutoff_date`, timestamps, counts (`considered`, `completed`, `unresolved`, `excluded`), the latest `checkpoint` JSON, `last_error` (redacted, if any), and the most recent audit events (`run_admitted`, `lease_acquired`, `chunk_committed`, `run_completed` / `run_paused` / `run_failed`).
- Runtime planning estimate from Spec D1: ~44 ms per issuer x ~962 issuers (~40 s per session), or roughly **2+ CPU hours** for ~190 sessions before storage and validation overhead, processed in chunks of `chunk_size` (`100`) issuers.

### Step 6 — What resume means

Replay work commits one bounded chunk at a time via `store.commit_chunk`: evidence rows, updated run checkpoint, cumulative counts, and a `chunk_committed` audit row commit in a single transaction, protected by an exclusive worker lease and natural unique keys.

- If `worker` restarts or crashes mid-chunk, the unfinished chunk rolls back cleanly.
- Resuming the same run continues from the last committed checkpoint **only when every frozen fingerprint matches** (`source_snapshot_fingerprint`, `registration_fingerprint`, `code_version`, `criteria_version`, `outcome_version`, `guard_version`, `band_rules_version`).
- If source summaries, registration numbers, or code versions changed, resume fails closed (`FingerprintMismatchError`) rather than silently mixing two experiments. To run under changed inputs or code, freeze a new `analysis_version` and start with a new `--request-key`.

### Step 7 — What a failed or incomplete run looks like

- **Failed or paused run:** `status` shows `status: failed` or `status: paused`, a redacted `last_error`, and a `run_failed` or `run_paused` audit event carrying `error_classification`. A partial or failed run is **never** marked complete and must never be published or cited as final evidence.
- **Incomplete summary sessions:** Any stored session that fails the `completeness_pct` check (`90%` of prior-20 median) is held back and recorded as incomplete rather than silently shortening horizons or fabricating bars.
- **No delete or edit command:** Evidence rows (`stock_pick_source_bars`, `stock_pick_observations`, `stock_pick_benchmarks`, `stock_pick_outcomes`, `stock_pick_audit_events`) are immutable and append-only. `replay_cli` intentionally provides no `delete`, `edit`, or `reset` subcommand so unfavourable or failed runs cannot be erased selectively.

### Step 8 — How to stop by disabling the setting

To stop accepting or continuing replay work immediately:

1. Set `AIDSS_STOCK_PICK_REPLAY_ENABLED=false` (or remove the replay override file).
2. Recreate **only** `worker` with `--no-build --no-deps`:

```bash
cd ~/stocks
docker compose -f docker-compose.yml up -d --no-build --no-deps worker
```

When disabled:

- `replay_cli start` refuses any new request without touching the queue.
- The worker handler refuses to admit or continue replay chunks.
- Any in-flight chunk either finishes its atomic commit or rolls back cleanly; all previously committed checkpoints and audit events remain intact.

---

## 4. What Is NOT Done in This Release

This release (P2) ships replay storage, pure logic, disabled worker handler, owner CLI, and the read-only session report **only**. The following are intentionally absent and belong to later, separately approved releases:

- **No HTTP API routes:** `/stock-picks/evidence`, `/stock-picks/evidence/{ticker}`, and `/stock-picks/runs/{run_id}` are not built (P4).
- **No frontend screen:** No UI tab, picks-page evidence column, or chart exists (P4).
- **No forward tracking job or schedule:** Nothing runs automatically after weekday summary imports (P3).
- **No IHSG index series or corporate-action price adjustment:** Only the net-of-costs equal-weight proxy and D2b quarantine exist.
- **No screener feedback:** Screener criteria, scores, weights, and `MarketScanResult` are untouched.
- **No Trader changes:** `aidss_trader`, `aidss_signals`, and the `trading` schema are untouched.

---

## 5. Rollback

1. **Fast disable (no image change):** Set `AIDSS_STOCK_PICK_REPLAY_ENABLED=false` (remove the host-local replay override) and recreate only `worker`:

   ```bash
   cd ~/stocks
   docker compose -f docker-compose.yml up -d --no-build --no-deps worker
   ```

2. **Image rollback (if reverting code):** Pull the previous immutable image tag first as a separate command, then recreate `api` and `worker` one service at a time with `--no-build --no-deps`:

   ```bash
   docker pull zed378/aidss-api:<PREV_TAG>
   ```

   ```bash
   cd ~/stocks
   docker compose -f docker-compose.yml -f ~/aidss-deploy-<PREV_TAG>.json \
     up -d --no-build --no-deps worker
   docker compose -f docker-compose.yml -f ~/aidss-deploy-<PREV_TAG>.json \
     up -d --no-build --no-deps api
   ```

3. **Database policy:** The `stock_pick_*` tables (`b7e4c2a91f03`) are strictly additive. **Do not** downgrade, drop, or truncate them on rollback. Retain committed evidence, checkpoints, and append-only audit rows across rollback. `postgres`, `frontend`, `trader`, and `signals` are untouched, and there are no open positions or funded state to reconcile.
