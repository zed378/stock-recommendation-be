# Stock-pick replay owner CLI, session report, and runbook (2026-12-17)

Spec `MEMORY/specs/D-stock-pick-shadow-tracking.md` (owner decisions of 2026-12-16), Task REPLAY-A. Built in an isolated worktree alongside the parallel worktree owning `replay_job.py`, `config.py`, and `jobs/handlers.py`. Disabled by default; not committed, not pushed, not deployed.

## Built

- **`src/aidss/picks/replay_cli.py`** (`python -m aidss.picks.replay_cli`): owner CLI exposing exactly three subcommands (`show`, `start`, `status`) and no subcommand to delete or edit evidence. Every subcommand prints `Simulation from public records; not investment advice.` and sanitizes connection strings and credentials before output.
  - `show`: loads a registration JSON file (positional `PATH` or `--registration PATH`), validates via `registration_from_mapping`, and prints every canonical field plus the SHA-256 fingerprint, nothing else.
  - `start`: requires `--request-key` and `--registration PATH`; refuses unless `getattr(settings, "stock_pick_replay_enabled", False) is True`; validates the registration; admits no `StockPickRun` itself and only calls `aidss.jobs.queue.enqueue(session, "stock_picks.replay", {"request_key": key}, dedup_key="stock-pick-replay:<key>:0")`, printing the `job_id`.
  - `status`: read-only (`get_sessionmaker()()` closed without commit); inspects a run via `store.get_run_by_request_key` and `store.list_audit_events`, printing status, checkpoint, counts, redacted `last_error`, and recent audit events; reports unknown request keys clearly.
- **`deploy/analysis/stock_pick_session_report.py`**: owner-run, strictly read-only script using `aidss.db.base.get_sessionmaker`. Executes a single grouped `SELECT` on `daily_trading_summaries`, evaluates each chronological session with `aidss.picks.replay.session_completeness` against the registration's `completeness_pct`, prints row counts, previous-20 medians (`Decimal`), verdicts (`complete`, `held_back`, `not_certifiable`), in-range markers for `[replay_start, replay_end]`, and overall plus in-range totals. Works both as a file and over stdin (`python - < ...`).
- **`docs/10-OPERATIONS/12-STOCK-PICK-REPLAY.md`**: operations runbook covering purpose and all six honesty limits (simulation, equal-weight proxy never IHSG, one market regime, descriptive intervals, corporate-action quarantine, source vintage limitation), the eight ordered owner steps (report, `show`, worker settings, `start`, `status`, resume semantics, failed/incomplete runs, stopping by disabling the setting), what is not in this release (no API, no screen, no forward job), and additive rollback.
- **`tests/test_stock_pick_replay_cli.py`**: 15 hermetic SQLite/fake tests written first (confirmed failing before implementation, then passing).

## Contract with the Parallel Worktree

- Job type: `stock_picks.replay`, payload `{"request_key": str}`, dedup key `stock-pick-replay:<key>:0`.
- Settings (read defensively via `getattr(settings, name, default)`): `stock_pick_replay_enabled` (bool, default `False`) and `stock_pick_registration_path` (str).

## Verified

- `pytest tests/test_stock_pick_replay_cli.py -v -p no:cacheprovider`: 12 initial tests failed before implementation; after implementation and adding 3 more tests (redaction, exact line count on `show`, default read-only session factory), **15 passed** (`15 passed in 1.45s`).
- `pytest tests/test_stock_pick_replay_cli.py tests/test_stock_pick_registration.py tests/test_stock_pick_replay.py tests/test_stock_pick_store.py tests/test_stock_pick_guard.py tests/test_stock_pick_outcomes.py tests/test_architecture_constraints.py -q -p no:cacheprovider`: **155 passed, 1 deselected** (`-m postgres` test deselected by default).
- `python -m aidss.picks.replay_cli show --registration deploy/analysis/stock_pick_registration.json`: exited `0`, printed notice, 13 fields, and fingerprint `7b19ecc39e33b2001af16c7bb0d08df8403c70f0b0faa2f84f70e9d0e67fa363`.
- `ruff format` and `ruff check` on the three touched Python files: clean (`All checks passed!`).

## What Was Not Determined / Not Verified

- No VM access, no network calls, no production database read, and no real replay run was executed.
- The parallel agent's `replay_job.py`, `config.py` settings (`stock_pick_replay_enabled`, `stock_pick_registration_path`), and `jobs/handlers.py` handler registration do not exist in this worktree, so end-to-end worker execution of a queued `stock_picks.replay` job was not tested here and must be verified after both worktrees are merged.
- Actual session completeness counts in production `daily_trading_summaries` are unknown until the owner runs `deploy/analysis/stock_pick_session_report.py` on the host.
- The PostgreSQL-only test (`-m postgres`) in `tests/test_stock_pick_store.py` was not run.
