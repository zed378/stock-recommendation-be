# IDX Browser Fallback Runbook

**Status:** Optional capability, **OFF by default** (`AIDSS_IDX_BROWSER_FALLBACK=false`). Default backend is **not yet decided** (pending owner-run bake-off). See `ADR-071` (`proposed`, with the 2026-12-17 pluggable-backends addendum) in `MEMORY/DECISIONS.md`.

**Audience:** Project owner / host operator. Agents never obtain a license key, never install browsers, never run `--live`, and never change a running service.

---

## 1. What This Is (and What It Is Not)

The IDX adapter (`src/aidss/plugins/adapters/market_idx.py`) reads public, unauthenticated statistics from `www.idx.co.id` behind Cloudflare bot management. The primary transport remains **`curl_cffi`** (TLS fingerprint impersonation).

When `curl_cffi` is refused with HTTP `403` or answered with an HTML Cloudflare challenge page, an **optional, backend-pluggable browser fallback** (`src/aidss/plugins/adapters/idx_browser.py`, `BrowserFetcher`) can retry the request through one of three selectable backends chosen by a single application setting:

| Backend | Source / Engine | Licence | Licence Key Needed? | Packaging |
|---|---|---|---|---|
| `camoucat` | PyPI `camoucat` (formerly Camoufox; Firefox-based, driven by Playwright) | **MPL-2.0** | **No** (free) | Optional Python extra `[camoucat]` in `pyproject.toml`; browser fetched via `camoucat fetch` |
| `moli` | `github.com/lexmount/moli` (Rust headless browser with V8) | **Apache-2.0** | **No** (free) | Separate CLI binary run **outside** the worker image, serving CDP/WebDriver on one endpoint |
| `cloakbrowser` | `github.com/CloakHQ/CloakBrowser`, PyPI `cloakbrowser` (closed-source stealth Chromium) | Proprietary binary | **Yes** (`CLOAKBROWSER_LICENSE_KEY`, owner-obtained) | Optional Python extra `[cloak]` in `pyproject.toml`; ~200 MB binary downloads at runtime |

Facts that govern its use:

- **Optional and OFF by default:** Nothing changes unless `idx_browser_fallback` (`AIDSS_IDX_BROWSER_FALLBACK=true`) is enabled and the selected backend's runtime prerequisites are present. Every backend library is imported **lazily**, so the platform and test suite run without any browser package installed.
- **Default backend undecided:** All three backends are shipped behind one selector setting. The owner chooses the default after running the bake-off script (`deploy/analysis/idx_browser_bakeoff.py`) — see Section 6.
- **Public data, personal research only:** There is no IDX account, no credential, and no paywall here — this clears bot management, not access control. However, **IDX terms forbid commercial redistribution** to third parties. This fallback stays **personal research only** and must be revisited (or replaced by a licensed feed) before any wider or commercial use.

---

## 2. Licence Notes and Rejected Alternatives

- **Camoucat (`MPL-2.0`, no key):** File-level weak copyleft. Using unmodified `camoucat` as an optional Python dependency imposes no copyleft or source-disclosure obligation on AIDSS.
- **Moli (`Apache-2.0`, no key):** Permissive licence. Running the standalone Moli binary and connecting over CDP imposes no copyleft obligation on AIDSS.
- **CloakBrowser (proprietary binary, key required):** Remains available as an option, but requires an owner-obtained `CLOAKBROWSER_LICENSE_KEY` (registered with the owner's own email; agents never request, store, print, or commit a key) and downloads a ~200 MB closed-source Chromium binary at runtime.
- **Why AGPL tools (Lightpanda and Donut) were rejected:** Both **Lightpanda** (AGPL-3.0) and **Donut** (AGPL-3.0) were evaluated and **rejected**. AGPL-3.0 carries strong network copyleft (Section 13), which creates compliance and source-disclosure obligations for networked services interacting with or extending AGPL software. With viable licence-key-free alternatives under **MPL-2.0** (`camoucat`) and **Apache-2.0** (`moli`), taking on AGPL compliance risk is unnecessary.

---

## 3. One Session at a Time (Applies to Every Backend)

**Owner rule (2026-12-17):** At most **one browser session at a time across the whole system**, regardless of which backend (`camoucat`, `moli`, or `cloakbrowser`) is active.

`BrowserFetcher` enforces this invariant twice for **every backend**:

1. **In-process thread lock:** All requests inside the worker process are serialized through a single browser worker thread.
2. **Cross-process file lock:** An exclusive non-blocking file lock (`aidss-idx-browser.lock` in the temp directory) is held for the entire lifetime of the browser session. A second process on the same filesystem receives a retryable `"another browser session is already active; retry later"` error and launches nothing.

Operational rules that back up the lock:

- Keep `worker` at a **single replica** (`replicas: 1`). Never enable the browser fallback on `api` or in a second container. (The file lock does not span separate container filesystems unless the same volume is mounted at the lock path in both.)
- When running `moli` externally, run a single Moli process serving one session at a time — do not point multiple workers at it.
- During the owner bake-off, test one backend at a time sequentially, never in parallel.

---

## 4. Supply-Chain Risk and Containment Controls

Running any headless browser engine inside infrastructure expands the runtime attack surface (especially closed-source binaries or remote install scripts). Do **not** enable the fallback unless every control below is in place:

1. **Confirm and pin exact versions before production:**
   - **Camoucat:** `pyproject.toml` pins `camoucat[geoip]==0.4.11` as a **to-be-confirmed** placeholder (no network access was available when packaging). Before building an image, the owner must confirm the desired PyPI release of `camoucat`, update `pyproject.toml` (or pass `--build-arg CAMOUCAT_VERSION=<x.y.z>`), and review the release notes.
   - **CloakBrowser:** Never deploy an unpinned `cloakbrowser` build; pass `--build-arg CLOAKBROWSER_VERSION=<x.y.z>` at build time.
   - **Moli:** Inspect the install script from `github.com/lexmount/moli` README before running it on the host; do not pipe an unreviewed remote script directly to a shell on a production VM.
2. **Worker container only:** Build and run `Dockerfile.worker-browser` **only** for the analysis `worker` service (`BACKEND` defaults to `none`). Never install browser extras or GUI shared libraries into `api`, `frontend`, `trader`, or `signals`.
3. **Never bake browser binaries or keys into the image:** `Dockerfile.worker-browser` installs only the Python extras (and OS runtime shared libraries for `camoucat`/`cloakbrowser`). It never runs `camoucat fetch`, never downloads Chromium, never installs the Moli binary, and never declares `CLOAKBROWSER_LICENSE_KEY`. Runtime browser caches live on a dedicated persistent volume mounted at **`/var/cache/aidss-browser`** (`XDG_CACHE_HOME=/var/cache/aidss-browser`, `CLOAKBROWSER_CACHE_DIR=/var/cache/aidss-browser/cloakbrowser`, `/root/.cloakbrowser` symlinked there).
4. **Least-privilege secrets only:** The `worker` container must hold only its analysis database role (`aidss_app`), its standard analysis env, and (only if `cloakbrowser` is selected) `CLOAKBROWSER_LICENSE_KEY`. Never mount the Trader master key (`/run/secrets/trader_master_key`), Indodax credentials, PostgreSQL superuser credentials, or host SSH/Docker sockets into `worker`.
5. **No network path to the Trader:** Keep the browser-enabled `worker` (and any external Moli process) off the Trader's network so a browser process cannot reach `trader:8001` or any Trader-only service.
   > **Host check required before enabling:** The existing production Compose file (`deploy/production/docker-compose.production.yml`) places `postgres`, `api`, `worker`, `frontend`, and `trader` on one default project network (`stocks_default`). Before enabling any browser fallback in production, put `trader` on its own isolated network (reachable only by `frontend` and `postgres`) so `worker` has no network path to `trader`.

---

## 5. Per-Backend Setup and Image Build (`Dockerfile.worker-browser`)

`Dockerfile.worker-cloak` has been generalised into **`Dockerfile.worker-browser`** with `--build-arg BACKEND=<name>` (default: `none`, which installs no browser libraries or extras).

Always build from a clean `git archive` export on your workstation (never on the VM) with an immutable short git SHA `<TAG>` (never `:latest`):

```bash
git archive HEAD | tar -x -C <clean-export-dir> && cd <clean-export-dir>

# 1. Base API/worker image
docker build -t zed378/aidss-api:<TAG> .
```

### Option A: Camoucat (`BACKEND=camoucat`, MPL-2.0, no licence key)

> **Version pin to-be-confirmed:** Confirm the exact `camoucat` release on PyPI first (the `0.4.11` pin in `pyproject.toml` is a to-be-confirmed placeholder).

1. **Build the worker image** (installs Firefox/GTK3 runtime shared libraries and `[camoucat]`; does **not** run `camoucat fetch`):

   ```bash
   docker build -f Dockerfile.worker-browser \
     --build-arg BASE_IMAGE=zed378/aidss-api:<TAG> \
     --build-arg BACKEND=camoucat \
     --build-arg CAMOUCAT_VERSION=<confirmed-x.y.z> \
     -t zed378/aidss-worker-browser-camoucat:<TAG> .

   docker push zed378/aidss-worker-browser-camoucat:<TAG>
   ```

2. **Host Compose override** (outside git, mode `0600`, touching only `worker`):
   - `image: zed378/aidss-worker-browser-camoucat:<TAG>`
   - `AIDSS_IDX_BROWSER_FALLBACK: "true"` and the backend selector set to `camoucat`
   - Mount a persistent named volume at `/var/cache/aidss-browser`
   - No licence key needed; keep `worker` at 1 replica and isolated from `trader`.

3. **Fetch the Camoucat Firefox binary once into the persistent volume** (after recreating `worker`):

   ```bash
   docker exec stocks-worker-1 camoucat fetch
   ```

   Because `XDG_CACHE_HOME=/var/cache/aidss-browser`, the downloaded browser lands on the persistent volume rather than the container's writable layer. (Exact cache subdirectory used by `camoucat fetch` is to be confirmed on the owner's first run with `docker exec stocks-worker-1 du -sh /var/cache/aidss-browser`.)

### Option B: Moli (`BACKEND=moli`, Apache-2.0, no licence key)

Moli (`github.com/lexmount/moli`) is a standalone Rust headless browser with V8 that runs **outside** `Dockerfile.worker-browser` and exposes CDP/WebDriver on one endpoint (README example: `http://127.0.0.1:9222`, connected by Playwright's `chromium.connectOverCDP("http://127.0.0.1:9222")`).

1. **Install and run Moli outside the worker image** (on the host or a dedicated isolated sidecar container):
   - Download and **read** the curl install script from the Moli repository README before executing it.
   - Start Moli listening on loopback only (e.g., `127.0.0.1:9222`) or an isolated worker-only network — never bind Moli to `0.0.0.0` on a public interface and never attach it to the Trader network.
   - Enforce the one-session rule: run a single Moli instance serving only the single analysis worker.

2. **Build the lean worker image** (`BACKEND=moli` installs only the Python Playwright client package — no GUI shared libraries and no browser binaries):

   ```bash
   docker build -f Dockerfile.worker-browser \
     --build-arg BASE_IMAGE=zed378/aidss-api:<TAG> \
     --build-arg BACKEND=moli \
     -t zed378/aidss-worker-browser-moli:<TAG> .

   docker push zed378/aidss-worker-browser-moli:<TAG>
   ```

3. **Host Compose override** (outside git, mode `0600`, touching only `worker`):
   - `image: zed378/aidss-worker-browser-moli:<TAG>`
   - `AIDSS_IDX_BROWSER_FALLBACK: "true"`, backend selector set to `moli`, and the CDP endpoint pointed at your local Moli instance (e.g., `http://127.0.0.1:9222` or the isolated sidecar address).
   - No licence key needed; keep `worker` at 1 replica and isolated from `trader`.

### Option C: CloakBrowser (`BACKEND=cloakbrowser`, proprietary binary, licence key required)

1. **Obtain `CLOAKBROWSER_LICENSE_KEY` directly** using your own email through CloakBrowser's registration flow. Store it only in a host-local file outside git (for example `~/.aidss-cloak.env`, `chmod 600`):

   ```bash
   umask 077
   # Edit ~/.aidss-cloak.env with your editor (do not echo the key into shell history):
   #   CLOAKBROWSER_LICENSE_KEY=<owner-key>
   chmod 600 ~/.aidss-cloak.env
   ```

2. **Build the worker image** (always pin `CLOAKBROWSER_VERSION`):

   ```bash
   docker build -f Dockerfile.worker-browser \
     --build-arg BASE_IMAGE=zed378/aidss-api:<TAG> \
     --build-arg BACKEND=cloakbrowser \
     --build-arg CLOAKBROWSER_VERSION=<x.y.z> \
     -t zed378/aidss-worker-browser-cloak:<TAG> .

   docker push zed378/aidss-worker-browser-cloak:<TAG>
   ```

   Verify no license key or browser binary entered the image layers before pushing:

   ```bash
   docker history --no-trunc zed378/aidss-worker-browser-cloak:<TAG> \
     | grep -iE "cloakbrowser_license_key|chromium" || true
   ```

3. **Host Compose override** (outside git, mode `0600`, touching only `worker`):
   - `image: zed378/aidss-worker-browser-cloak:<TAG>`
   - `AIDSS_IDX_BROWSER_FALLBACK: "true"` and backend selector set to `cloakbrowser`
   - `CLOAKBROWSER_LICENSE_KEY: "${CLOAKBROWSER_LICENSE_KEY:?set in host env}"`
   - Persistent volume mounted at `/var/cache/aidss-browser` (receives `/var/cache/aidss-browser/cloakbrowser`, symlinked from `/root/.cloakbrowser`)
   - Single replica, isolated from `trader`.

### Recreating Only `worker` on the Host

Always run `docker pull` and `docker compose ... up -d --no-build --no-deps worker` as **separate commands** (see `CLAUDE.md`, Traps):

```bash
docker pull zed378/aidss-worker-browser-<backend>:<TAG>
```

```bash
cd ~/stocks
# Source ~/.aidss-cloak.env only if running cloakbrowser:
# set -a && . ~/.aidss-cloak.env && set +a
docker compose -f docker-compose.yml -f ~/aidss-worker-browser-<TAG>.yml \
  up -d --no-build --no-deps worker
```

`api`, `postgres`, `frontend`, and `trader` are not touched.

> **Bake-off convenience image:** If you want to compare `camoucat`, `moli` (external CDP), and `cloakbrowser` from one temporary worker image without rebuilding between runs, pass `--build-arg BACKEND=all` (installs both `[camoucat]` and `[cloak]` Python extras; still bakes no browser binaries and no license key). Switch to a single-backend image after choosing the default.

---

## 6. Owner Bake-Off and How to Choose the Default

Use **`deploy/analysis/idx_browser_bakeoff.py`** to measure each backend against the public IDX stock-summary endpoint (`/TradingSummary/GetStockSummary`) through the same `BrowserFetcher` the application uses.

Properties of the bake-off script:
- **Dry-run by default:** Without `--live`, it only prints the plan and makes no network call.
- **Paced and bounded:** Requests are spaced by `IDXMarketDataProvider.MIN_REQUEST_INTERVAL` (`1.0 s`); `--repeats` defaults to `10` and has a hard cap of `30`.
- **Redacted output:** Prints only HTTP status, JSON validity (`yes`/`no`), row count per attempt, and the final pass rate. Never prints headers, cookies, proxy URLs, or key values.
- **Scriptable exit code:** Exits `0` only when the pass rate is **100.0%**; exits non-zero below 100%.

### Step 1: Print the plan (no network call)

```bash
python deploy/analysis/idx_browser_bakeoff.py
```

### Step 2: Run each candidate backend sequentially (owner only)

Run **one backend at a time** (respecting the one-session rule) on a trading day (or pass `--date YYYY-MM-DD` for the most recent trading day):

```bash
python deploy/analysis/idx_browser_bakeoff.py --live --backend camoucat --repeats 10
python deploy/analysis/idx_browser_bakeoff.py --live --backend moli --repeats 10
# Optional comparison only if you hold a CloakBrowser key:
python deploy/analysis/idx_browser_bakeoff.py --live --backend cloakbrowser --repeats 10
```

Expected per-attempt and summary format on a trading day:

```text
mode: live (backend=camoucat, repeats=10, date=2026-12-16)
attempt 1/10: status=200 json_ok=yes rows=963
...
attempt 10/10: status=200 json_ok=yes rows=963
summary: backend=camoucat passed=10/10 pass_rate=100.0%
```

(For single-page CloakBrowser smoke verification, `deploy/analysis/idx_browser_check.py` also remains available: dry run with no flags, single live probe with `--live`.)

### Step 3: How to Choose the Default from the Bake-Off Numbers

Apply these rules in order:

1. **Hard reliability gate (100% pass rate):**
   - A backend must achieve **100.0% pass rate** (`N/N` with HTTP `200`, `json_ok=yes`, and realistic non-zero row counts ~900+ on a trading day, exit code `0`) across at least `N=10` paced repeats.
   - Ideally repeat the run on a **second trading day** (or after a few hours) to confirm Cloudflare rules do not block the backend intermittently.
   - Any backend below 100% is **disqualified** as the default.

2. **Prefer free, open-source, licence-key-free backends first:**
   - **If one of `camoucat` or `moli` passes 100% and the other does not:** pick the passing open-source backend as the default.
   - **If both `camoucat` and `moli` pass 100%:** compare operational simplicity and VM resource footprint:
     - **`moli` (Apache-2.0)** has a lighter Rust/V8 footprint and permissive licence, at the cost of running and supervising a separate external binary/sidecar.
     - **`camoucat` (MPL-2.0)** runs self-contained inside the worker container via a pinned PyPI package and `camoucat fetch` volume with no extra daemon to supervise, at higher RAM and disk cost.
     - Choose the one that fits your VM's memory budget and maintenance preference cleanly.
   - **Choose `cloakbrowser` as default only if neither `camoucat` nor `moli` achieves 100% reliability**, because CloakBrowser adds a closed-source binary and a vendor licence key.
   - **If no backend achieves 100%:** leave the fallback **OFF** (`AIDSS_IDX_BROWSER_FALLBACK=false`) and do not set a failing default.

3. **Record the decision before changing configuration:**
   - Append the observed bake-off results (date, repeats, pass rate, row counts, and any memory/latency notes) and the chosen default backend to `ADR-071` in `MEMORY/DECISIONS.md` before enabling the fallback in production.

---

## 7. Rollback and Cleanup

### Fast rollback (disable the fallback immediately)

Set `AIDSS_IDX_BROWSER_FALLBACK=false` (or remove the setting) and recreate only `worker`:

```bash
cd ~/stocks
docker compose -f docker-compose.yml up -d --no-build --no-deps worker
```

Nothing else changes: `curl_cffi` continues as the primary IDX transport, no database migration exists to revert, and `api`, `frontend`, `postgres`, and `trader` are untouched.

### Full cleanup (remove image, cache volume, external binary, and key)

1. Point `worker` back to the standard `zed378/aidss-api:<TAG>` image (remove the host-local worker-browser override) and run `docker compose -f docker-compose.yml up -d --no-build --no-deps worker`.
2. Remove the browser cache volume once `worker` no longer mounts it: `docker volume rm <browser_cache_volume>`.
3. If `moli` was installed externally, stop and remove the Moli service/binary.
4. If `cloakbrowser` was used, delete `~/.aidss-cloak.env` (or unset `CLOAKBROWSER_LICENSE_KEY` from the host environment).
