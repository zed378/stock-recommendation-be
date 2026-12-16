# Trader and frontend release override

Compose override for immutable-tag deployments (`--no-build --no-deps`).

**The host's base Compose file does not define the `trader` service at all.** The override is its only definition:
image, restart policy, read-only root, the master-key mount and every `AIDSS_TRADER_*` variable. An override that only
changes the image would start a Trader without its master key. `override.example.json` therefore carries the whole
service, matching the container running on 2026-12-16 (`docker inspect stocks-trader-1`: restart `always`, read-only
root, `no-new-privileges`, `/tmp` tmpfs, the key mounted read-only, port 8001 exposed). The frontend only needs its
image: its loopback port binding (`127.0.0.1:5173`) comes from the base file.

## Use

1. If the override of the running release still exists on the host (`~/aidss-deploy-<OLD_TAG>.json`), copy it and change
   only the two tags. **On 2026-12-16 those files no longer existed**, so otherwise start from `override.example.json`:
   replace `<TAG>` with the immutable git-SHA tag and `<HOST_HOME>` with the deploy user's home directory.
2. **Before `up`, compare it with the running container**: `docker inspect stocks-trader-1` must show the same restart
   policy, mount and variable names. Never print variable values.
3. `chmod 600` the file and keep it outside the git tree. It holds no secret itself: `${AIDSS_TRADER_DATABASE_URL}` is
   filled from the host env file when Compose runs.
4. Pull the exact images in their own command, then recreate only the two services, one command each:
   ```bash
   docker pull zed378/aidss-trader:<TAG>
   docker pull zed378/aidss-frontend:<TAG>
   docker compose -f <base compose> -f <override> up -d --no-build --no-deps trader frontend
   ```
5. The rest of the procedure (backup, migration, verification, rollback) is in
   `docs/10-OPERATIONS/10-RELEASE-RUNBOOK-2026-12.md`.
