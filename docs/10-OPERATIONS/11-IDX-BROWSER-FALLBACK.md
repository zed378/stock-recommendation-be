# IDX Browser Fallback Runbook (CloakBrowser)

**Status:** Optional capability, **OFF by default** (`AIDSS_IDX_BROWSER_FALLBACK=false`). See `ADR-071` (`proposed`) in `MEMORY/DECISIONS.md`.

**Audience:** Project owner / host operator. Agents never obtain a license key, never run `--live`, and never change a running service.

---

## 1. What This Is (and What It Is Not)

The IDX adapter (`src/aidss/plugins/adapters/market_idx.py`) reads public, unauthenticated statistics from `www.idx.co.id` behind Cloudflare bot management. The primary transport remains **`curl_cffi`** (TLS fingerprint impersonation).

When `curl_cffi` is refused with HTTP `403` or answered with an HTML Cloudflare challenge page, an **optional fallback transport** can retry the request through **CloakBrowser** (`https://github.com/CloakHQ/CloakBrowser`, PyPI `cloakbrowser`), a Playwright-compatible **closed-source stealth Chromium binary**.

Facts that govern its use:

- **Optional and OFF by default:** Nothing changes unless **both** the application setting `idx_browser_fallback` (`AIDSS_IDX_BROWSER_FALLBACK=true`) is enabled **and** the worker runs an image with the `[cloak]` optional extra (`Dockerfile.worker-cloak`) plus a valid runtime license key. `cloakbrowser` is imported lazily inside the fallback function, so the platform and test suite run without it installed.
- **Closed-source binary and owner-obtained key:** CloakBrowser downloads a ~200 MB closed-source stealth Chromium binary at runtime and requires a license key (`CLOAKBROWSER_LICENSE_KEY`). **The owner obtains that key directly using their own email.** Agents never request, obtain, store, print, or commit a license key.
- **Public data, personal research only:** There is no IDX account, no credential, and no paywall here — this clears bot management, not access control. However, **IDX terms forbid commercial redistribution** to third parties. This fallback stays **personal research only** and must be revisited (or replaced by a licensed feed) before any wider or commercial use.
- **One concurrent session on a free key:** CloakBrowser's free license tier allows **one concurrent session**. The worker must therefore use **one browser, serialized** — do not scale `worker` replicas above `1` while sharing a free key, and do not enable the fallback on `api`.

---

## 2. Supply-Chain Risk and Containment Controls

Running a closed-source, unaudited Chromium binary inside infrastructure carries real supply-chain and runtime risk (opaque binary behavior, large browser attack surface, runtime binary download). Do **not** enable this fallback unless every containment control below is in place:

1. **Pin the pip version at build time:** Never deploy an unpinned `cloakbrowser` build to production. Choose a verified PyPI release and pass `--build-arg CLOAKBROWSER_VERSION=<x.y.z>` when building `Dockerfile.worker-cloak`.
2. **Worker container only:** Run `Dockerfile.worker-cloak` **only** for the analysis `worker` service. Never install `[cloak]` or Chromium libraries into `api`, `frontend`, `trader`, or `signals`.
3. **Never bake the binary or key into the image:** `Dockerfile.worker-cloak` does not download the ~200 MB Chromium binary during `docker build` and never declares `CLOAKBROWSER_LICENSE_KEY`. The binary downloads on first use into a dedicated persistent volume mounted at **`/var/cache/cloakbrowser`** (the image also symlinks `/root/.cloakbrowser` to `/var/cache/cloakbrowser` and points `CLOAKBROWSER_CACHE_DIR` and `XDG_CACHE_HOME` there).
4. **No secrets mounted besides the key:** The `worker` container must hold only its least-privilege analysis database role (`aidss_app`), its standard analysis env, and `CLOAKBROWSER_LICENSE_KEY`. Never mount the Trader master key (`/run/secrets/trader_master_key`), Indodax API credentials, PostgreSQL superuser credentials, or host SSH/Docker sockets into `worker`.
5. **No access to the Trader network:** Keep the CloakBrowser `worker` off the Trader's network so an unaudited browser process cannot reach `trader:8001` or any Trader-only service.
   > **Host check required before enabling:** The existing production Compose file (`deploy/production/docker-compose.production.yml`) places `postgres`, `api`, `worker`, `frontend`, and `trader` on one default project network (`stocks_default`). Before enabling CloakBrowser in production, put `trader` on its own isolated network (reachable only by `frontend` and `postgres`) so `worker` has no network path to `trader`.

---

## 3. Build the Worker Image (Workstation Only, Never on the Server)

Build from a clean `git archive` export with an immutable short git SHA `<TAG>` (never `:latest`), extending the API/worker image built from `Dockerfile`:

```bash
git archive HEAD | tar -x -C <clean-export-dir> && cd <clean-export-dir>

# 1. Base API/worker image
docker build -t zed378/aidss-api:<TAG> .

# 2. Worker-only CloakBrowser image (replace <x.y.z> with the pinned PyPI version)
docker build -f Dockerfile.worker-cloak \
  --build-arg BASE_IMAGE=zed378/aidss-api:<TAG> \
  --build-arg CLOAKBROWSER_VERSION=<x.y.z> \
  -t zed378/aidss-worker-cloak:<TAG> .

docker push zed378/aidss-worker-cloak:<TAG>
```

Verify that no license key or browser binary entered the image layers before pushing:

```bash
docker history --no-trunc zed378/aidss-worker-cloak:<TAG> | grep -iE "cloakbrowser_license_key|chromium" || true
```

---

## 4. How to Enable on the Host (Owner Only)

1. **Obtain the license key yourself** using your own email through CloakBrowser's own registration flow.
2. **Store the key only as a host environment variable** in a host-local file outside git (for example `~/.aidss-cloak.env`, owned by the deploy user, mode `0600`). **Never** put `CLOAKBROWSER_LICENSE_KEY` in git, in `docker-compose.yml`, in `deploy/`, or in a tracked override file in the repository.

   ```bash
   umask 077
   # Edit ~/.aidss-cloak.env with your editor (do not echo the key into shell history):
   #   CLOAKBROWSER_LICENSE_KEY=<owner-key>
   chmod 600 ~/.aidss-cloak.env
   ```

3. **Prepare a host-local Compose override** (outside the repository, mode `0600`) that touches **only** the `worker` service:
   - Sets `image: zed378/aidss-worker-cloak:<TAG>`
   - Sets `AIDSS_IDX_BROWSER_FALLBACK: "true"`
   - Passes `CLOAKBROWSER_LICENSE_KEY` from the host environment (`CLOAKBROWSER_LICENSE_KEY: "${CLOAKBROWSER_LICENSE_KEY:?set in host env}"`)
   - Mounts a persistent named volume at `/var/cache/cloakbrowser` so the ~200 MB binary downloads once and survives container recreation
   - Keeps `worker` at a single replica (`deploy.replicas: 1` or default single instance) and excludes `worker` from the Trader network.

4. **Pull and recreate `worker` in separate commands** (always `--no-build --no-deps`, never `pull` and `up` in one command — see `CLAUDE.md`, Traps):

   ```bash
   docker pull zed378/aidss-worker-cloak:<TAG>
   ```

   ```bash
   cd ~/stocks
   set -a && . ~/.aidss-cloak.env && set +a
   docker compose -f docker-compose.yml -f ~/aidss-worker-cloak-<TAG>.yml \
     up -d --no-build --no-deps worker
   ```

   `api`, `postgres`, `frontend`, and `trader` are not touched.

---

## 5. How to Verify (Owner-Run Check Script)

Use the read-only script `deploy/analysis/idx_browser_check.py`. It writes nothing to any database and never prints the license key value.

### Step 1: Dry run (no network call)

```bash
docker exec -i stocks-worker-1 python - < deploy/analysis/idx_browser_check.py
```

Expected output:

```text
cloakbrowser_importable: yes (version <x.y.z>)
license_key_set: yes
idx_browser_fallback_setting: true
mode: dry-run (no network call made; pass --live to probe IDX through the fallback)
```

If `cloakbrowser_importable: no` or `license_key_set: no`, stop and fix the image or host env before proceeding.

### Step 2: Live single-page fallback probe (owner only)

Run with `--live` to fetch one public IDX stock-summary page (`/TradingSummary/GetStockSummary`) through the CloakBrowser fallback. The first run downloads the ~200 MB Chromium binary into `/var/cache/cloakbrowser`.

```bash
docker exec -i stocks-worker-1 python - --live < deploy/analysis/idx_browser_check.py
```

On a weekend or IDX holiday, pass the most recent trading day explicitly:

```bash
docker exec -i stocks-worker-1 python - --live --date 2026-12-16 < deploy/analysis/idx_browser_check.py
```

Expected output on a trading day:

```text
cloakbrowser_importable: yes (version <x.y.z>)
license_key_set: yes
idx_browser_fallback_setting: true
mode: live (read-only public IDX stock-summary probe via fallback)
target_date: 2026-12-16
status: 200
row_count: 963
```

Confirm the cached binary landed on the persistent volume rather than the container's writable layer:

```bash
docker exec stocks-worker-1 du -sh /var/cache/cloakbrowser
```

---

## 6. Rollback

### Fast rollback (disable the fallback immediately)

Set `AIDSS_IDX_BROWSER_FALLBACK=false` (or remove the setting) and recreate only `worker`:

```bash
cd ~/stocks
docker compose -f docker-compose.yml up -d --no-build --no-deps worker
```

Nothing else changes: `curl_cffi` continues as the primary IDX transport, no database migration exists to revert, and `api`, `frontend`, `postgres`, and `trader` are untouched.

### Full cleanup (remove image, key, and binary cache)

1. Point `worker` back to the standard `zed378/aidss-api:<TAG>` image (remove the host-local worker-cloak override) and run `docker compose ... up -d --no-build --no-deps worker`.
2. Delete `~/.aidss-cloak.env` (or remove `CLOAKBROWSER_LICENSE_KEY` from the host environment).
3. Remove the browser cache volume once `worker` no longer mounts it: `docker volume rm <cloakbrowser_cache_volume>`.

## One session at a time (owner rule, 2026-12-17)

The licence allows one CloakBrowser session at a time. The adapter enforces it twice: a thread lock inside the process,
and a file lock (`aidss-idx-browser.lock` in the temp directory) held for the whole life of the browser. A second
process on the same filesystem gets a retryable "another browser session is already active" error and launches nothing.
The file lock does not span containers: enable the fallback in the worker only, never in a second container, or mount the
same volume at the lock path in both.
