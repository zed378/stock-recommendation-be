# Master key file permission incident and host fix (2026-12-17)

**Date:** 2026-12-17
**Task:** KEYHALT-A (documentation record)
**Spec refs:** ADR-014, ADR-022, ADR-029, `docs/10-OPERATIONS/13-TRADER-MASTER-KEY-FILE.md`, `docs/10-OPERATIONS/06-RUNBOOKS.md` (R3, R10)

---

## Hook

The deployed Trader ran `RUNNING` for about four weeks without exchange reconciliation because `~/.aidss-trader-master.key` on the host was mode `600` owned by uid `1000`, unreadable by the container user (uid `999`), even though an active Indodax credential had been stored in `trading.credential` since 2026-11-18.

---

## What Was Found (2026-12-17, read-only VM inspection)

- An active Indodax credential had been stored in `trading.credential` since **2026-11-18** and was tested then. Earlier notes (including `CLAUDE.md` and `MEMORY/records/2026-12-17-release-3d409a6.md`) incorrectly stated that no credential was stored.
- On the host, `~/.aidss-trader-master.key` (mounted read-only into `stocks-trader-1` at `/run/secrets/trader_master_key`) had mode `600` and owner uid `1000` (`infra`), while the Trader container runs as uid `999` (`trader`).
- Because the container could not read the master key file, `src/aidss_trader/__main__.py` (around line 100) logged an error and set `fernet = None`, and `src/aidss_trader/runtime/assembly.py` (`build_client`) logged `"no master key: exchange credentials cannot be read"` and returned `None`.
- That logged error/warning was the only effect: the Trader remained `RUNNING` rather than halting fail-closed, and **no exchange reconciliation ran for about four weeks**.

---

## What Changed on the Host (2026-12-17)

- The host master key file (`~/.aidss-trader-master.key`) was changed to **uid `999`, gid `999`, mode `400`** (`999:999`, `0400`), so only the Trader container user (uid `999`) and host `root` can read it.
- The host login account `infra` (uid `1000`) can no longer read the file without `sudo`; nothing on the host reads it (only the Trader container reads `/run/secrets/trader_master_key`).
- Group access (e.g. `0440` or `0640`) was refused because host gid `999` is `systemd-journal`.
- The Trader container was restarted after the permission change.

---

## Consequences Observed After Restart

- The Trader loaded the master key, decrypted the stored Indodax credential, and made **read-only signed calls** to Indodax.
- At startup, the Trader halted on the `stale_data` circuit breaker (observed `infinity` against the `60 s` limit).
- The reconciler ran and detected **2 open exchange orders unknown to the local ledger** (`order_missing_locally`) on the **`MCT/IDR`** and **`UNMD/IDR`** pairs, repeating every minute. Flagging unknown exchange orders instead of silently adjusting local state is correct behaviour (ADR-022). No order IDs, keys, or secrets are recorded here.
- The Trader is **`HALTED`** and nobody resumed it.

---

## Next Owner Action

- The owner will check the two open orders on `MCT/IDR` and `UNMD/IDR` directly on Indodax (per `docs/10-OPERATIONS/06-RUNBOOKS.md` R3, or R7 if unexpected) and resolve the reconciliation differences in the Trader UI before any resume.

---

## Documentation Updated (KEYHALT-A)

- `CLAUDE.md` — corrected the statements that no credential was stored and added the intended fail-closed rule that the Trader halts when a stored credential cannot be read (marked as pending in a parallel worktree).
- `docs/10-OPERATIONS/13-TRADER-MASTER-KEY-FILE.md` (and a cross-reference in `docs/10-OPERATIONS/06-RUNBOOKS.md` R10) — documented required host ownership/mode (`999:999`, `0400`), why group access was refused (`systemd-journal`), the non-printing container readability check, and the owner-gated rollback procedure.
- `TASKS/BACKLOG.md` — added the three follow-up items below.
- `MEMORY/MEMORY-INDEX.md` — appended an index line for this record.

---

## Open Items (in `TASKS/BACKLOG.md`)

1. **Owner:** Check the two unknown open exchange orders (`MCT/IDR`, `UNMD/IDR`) on Indodax and resolve the `order_missing_locally` differences in the Trader UI before resuming.
2. **To examine (not yet judged a defect):** Investigate the `stale_data` breaker halt observed on every fresh start (`infinity` vs `60 s` limit).
3. **In progress (parallel worktree):** Make the Trader halt fail-closed when a stored credential exists in `trading.credential` but cannot be read.

---

## What Was Not Determined / Not Verified

- This documentation change was written in a local git worktree with no VM access, no network access, and no live exchange calls; all host and container observations above are recorded from the 2026-12-17 VM inspection and host fix.
- Whether the two open exchange orders on `MCT/IDR` and `UNMD/IDR` were placed manually by the owner or represent unexpected activity is not determined until the owner checks Indodax.
- Whether the startup `stale_data` halt (`infinity` vs `60 s`) is desired fail-closed startup behaviour or a defect is not yet determined.
- The fail-closed code change for unreadable stored credentials is in progress in a separate worktree and was not tested or verified here.
