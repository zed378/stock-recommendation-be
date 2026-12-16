# Release Runbook: AIDSS Trader & Frontend (2026-12)

**Scope:** Changes since `5b90ab8` — Edge-evidence promotion gate (ADR-070, S4), S3 holdout & backtest window (`0014_backtest_window`), frontend OpenAPI type sync (Task B), builder `ALL`-pairs review cap (Task E), `backfill_candles.py`, and `import_owner_profile.py`.

**Rule:** Never connect to or run live exchange calls from a workstation. Deploy by immutable git-SHA image tag (`<TAG>`), never `:latest`. Do not rebuild on the server (`--no-build --no-deps`).

---

## 1. Images in This Release

Diffing `5b90ab8..HEAD` shows changes in `src/aidss_trader/`, `alembic_trader/versions/0014_backtest_window.py`, `deploy/trader/`, and `frontend/`. `src/aidss_signals/` is unchanged.

| Service | Image | Action |
|---|---|---|
| `trader` | `zed378/aidss-trader:<TAG>` | Build, push, recreate |
| `frontend` | `zed378/aidss-frontend:<TAG>` | Build, push, recreate |
| `signals` | `zed378/aidss-signals:5b90ab8` | Leave untouched |
| `api`, `worker`, `postgres` | existing | Leave untouched |

---

## 2. Pre-Deploy Checks (on the host, owner authorized)

Corrected by the reviewer on 2026-12-16: the first draft used a database URL variable that does not exist, ran
`pg_dump` from the host although PostgreSQL is not published there, pointed the anchor check at a path inside the
container, and prescribed a HALT that this release does not need.

1. **Current state and rollback targets:**
   ```bash
   docker ps --format '{{.Names}} {{.Image}} {{.Status}}'
   ```
   Write down the running tags of `trader` and `frontend` (the rollback targets). Never run `pull` and `up` in the same
   command, and always use `--no-deps`.
2. **Trading state and positions (read only):**
   ```bash
   docker exec -i stocks-postgres-1 psql -U aidss -d aidss -At -c "select state, reason from trading.trading_state"
   ```
   This release **does not change the trading state**. Do not HALT for it unless the owner decides to (a HALT pauses
   the PAPER evidence the new gate needs). Never resume or promote anything as part of a deploy.
3. **Backup of the `trading` schema** (required: the release includes migration `0014`):
   ```bash
   docker exec stocks-postgres-1 sh -c 'pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --schema=trading -Fc' \
     > ~/aidss-pre-<TAG>-trading.dump
   docker exec -i stocks-postgres-1 pg_restore -l < ~/aidss-pre-<TAG>-trading.dump | grep -c "backtest_run\|audit_log"
   ```
   Expect a non-zero count (the listing names both tables) and a dump of about 1.5 MB or more. A same-host backup is not
   an off-host backup; say so in the record.

---

## 3. Build and push the images (from a workstation, never on the server)

```bash
git archive HEAD | tar -x -C <clean export dir> && cd <clean export dir>
docker build -f Dockerfile.trader -t zed378/aidss-trader:<TAG> .
docker build -t zed378/aidss-frontend:<TAG> frontend
docker push zed378/aidss-trader:<TAG> && docker push zed378/aidss-frontend:<TAG>
```

`<TAG>` is the short git SHA of the commit being released, from a clean `git archive` export so that untracked
files never enter an image. Do not tag `latest`.

---

## 4. Database migration (`0014_backtest_window`)

`alembic_trader/versions/0014_backtest_window.py` adds nullable `window`, `period_start` and `period_end` to
`trading.backtest_run`. It runs as `trader_owner` from a one-off container of the **new** image, before the running
Trader is recreated. The migration URL (`AIDSS_TRADER_MIGRATION_DATABASE_URL`, role `trader_owner`) lives in the host
env file; never print that file.

```bash
docker pull zed378/aidss-trader:<TAG>
docker run --rm --network stocks_default --env-file ~/.aidss-trader.env --entrypoint "" \
  zed378/aidss-trader:<TAG> alembic -c alembic_trader.ini upgrade head
docker run --rm --network stocks_default --env-file ~/.aidss-trader.env --entrypoint "" \
  zed378/aidss-trader:<TAG> alembic -c alembic_trader.ini current
```

Expect `0014_backtest_window (head)`. The network name `stocks_default` is the Compose project network of the host
stack; confirm it with `docker network ls` first.

---

## 5. Recreate the Trader and the frontend

The override is a host-local file, never in the repository, and it is the **only** definition of the `trader` service
(the host's base Compose file has none). On 2026-12-16 the override files of earlier releases were no longer on the
host, so build the new one from `deploy/trader/release/override.example.json` (see the README next to it): replace
`<TAG>` and `<HOST_HOME>`, then compare it with `docker inspect stocks-trader-1` (restart `always`, read-only root,
the master-key mount, the six `AIDSS_TRADER_*` names). If an old override still exists, copy it and change only the
two tags. Then pull and recreate in **separate** commands:

```bash
docker pull zed378/aidss-trader:<TAG> && docker pull zed378/aidss-frontend:<TAG>
cp <the edited example> ~/aidss-deploy-<TAG>.json && chmod 600 ~/aidss-deploy-<TAG>.json
cd ~/stocks && set -a && . ~/.aidss-trader.env && set +a \
  && docker compose -f docker-compose.yml -f ~/aidss-deploy-<TAG>.json up -d --no-build --no-deps trader frontend
```

The env file is sourced only so that Compose can interpolate the database URLs; nothing is printed. `api`, `worker`
and `postgres` are not touched. `<base_compose.yml>` above is the host's `~/stocks/docker-compose.yml`. Use
`deploy/trader/release/override.example.json` only to see the shape; the real override must keep every mount and
variable of the running one (the Trader master key mount, the exchange base URLs, the analysis API URL).

---

## 6. Post-deploy verification

1. **Health:** `docker ps` shows `trader` and `frontend` as `healthy` on the new tags after about 40 seconds.
2. **Routes answer and are protected:** from inside the Trader container
   ```bash
   docker exec -i stocks-trader-1 python - <<'PY'
   import urllib.request, urllib.error
   for path in ("backtest-holdout", "signals/trades/summary", "nonexistent"):
       try:
           print(path, urllib.request.urlopen("http://localhost:8001/trader/v1/" + path).status)
       except urllib.error.HTTPError as e:
           print(path, e.code)
   PY
   ```
   Expect `401` for the first two and `404` for the last.
3. **Trading state unchanged:** repeat the query of step 2.2 and compare.
4. **Audit anchor (host script, not a container path):**
   ```bash
   /usr/local/bin/aidss-anchor; echo "rc=$?"; tail -1 /var/lib/aidss-anchor/anchor.log
   ```
   Expect `rc=0` and a line `anchored seq=...`. A non-zero code means the audit chain is broken: stop and report.
5. **The new gate:** until the owner sets `min_edge_probability`, promotion to APPROVAL stays blocked. Nothing in the
   release sets it.

---

## 7. Candle backfill (owner only; needs the owner's explicit word)

The backfill sends **public, unsigned read requests to the real exchange**. An agent never runs it. Always a dry run
first; apply only if the dry run reports zero conflicts:

```bash
docker exec -i stocks-trader-1 python - < deploy/trader/backfill_candles.py
docker exec -i stocks-trader-1 python - --apply < deploy/trader/backfill_candles.py
```

The script exits non-zero when a stored candle differs from the fetched one; it never overwrites.

---

## 8. Rollback

`0014_backtest_window` is additive and nullable; `downgrade()` is intentionally a no-op to preserve backtest evidence, and older `5b90ab8` code ignores the new columns.

To roll back `trader` and `frontend`:
1. Keep the database as-is (do not drop columns or restore over newer audit rows unless instructed by the owner).
2. Make an override for the previous tags (the old override file may not exist: use the example with `<TAG>` set to
   the tag written down in step 2.1 of the pre-deploy checks) and run, in `~/stocks`, with the env file sourced as in
   section 5:
   ```bash
   docker compose -f docker-compose.yml -f ~/aidss-deploy-<PREVIOUS_TAG>.json \
     up -d --no-build --no-deps trader frontend
   ```
3. Re-verify container health and `KillSwitch` state.
