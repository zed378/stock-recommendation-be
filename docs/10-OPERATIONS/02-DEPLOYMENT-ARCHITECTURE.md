# 02 — Deployment Architecture

| | |
|---|---|
| **Status** | Draft, 2026-11-14 |
| **Owner** | DevOps Engineer |
| **Decided by** | ADR-021 |
| **Open items** | OQ-14 (resolved, ADR-028), OQ-24 (resolved, ADR-030) |

## Current Deployment (analysis platform, for context)

One host runs the Compose project `stocks` with `postgres`, `api`, `worker`, `frontend` and `trader`. Images are
pulled from Docker Hub by tag (`latest` for the analysis images, a commit tag for the Trader, never `latest`, ADR-053).
The Compose file on the host is root-owned and was hardened on 2026-11-17 (no superuser URL, nothing published but the
frontend on `127.0.0.1`, images pulled and never built); deployments still pass an override on standard input that adds the
`trader` service and pins the tags. The same stack is written down in the repository as `deploy/production/docker-compose.production.yml`
with one `.env` (`production.env.example`); its effective configuration was compared with the running stack and is identical.
Moving to another host is described in `09-MIGRATION-RUNBOOK.md`.

## Planned: the `trader` Service

| Aspect | Value |
|---|---|
| Image | `Dockerfile.trader`, built and pushed to a registry repository, tag = commit. **Public during development, private before T5-06 (ADR-030)** |
| Compose | A new service `trader` in the same project, defined with `image:` only (no `build:`), so a host-side rebuild cannot replace it |
| Depends on | `postgres` healthy |
| Restart | `always` |
| Instances | Exactly one active (ADR-027) |
| Environment | Infrastructure settings only (`00-ENVIRONMENTS-AND-CONFIG.md`) |
| Ports | None published by default; the operator surface exposure is OQ-14 |
| User | Non-root |
| Healthcheck | Process alive **and** lease held **and** last cycle recent. A container that runs but has not completed a cycle is unhealthy |
| Resources | A CPU and memory limit so a defect cannot starve the shared host |

Illustrative fragment (placeholders only; values come from the environment, never from this file):

```yaml
services:
  trader:
    image: <private-repo>/aidss-trader:<commit-tag>
    restart: always
    depends_on:
      postgres: { condition: service_healthy }
    environment:
      AIDSS_TRADER_DATABASE_URL: ${AIDSS_TRADER_DATABASE_URL}
      AIDSS_TRADER_MASTER_KEY_FILE: /run/secrets/trader_master_key
    secrets:
      - trader_master_key   # a file on the host, outside git, read-only in the container (ADR-029)
    # no ports published by default

secrets:
  trader_master_key:
    file: <path-on-host-outside-git>
```

## Database

Same PostgreSQL server and database, schema `trading`, role `trader_rw` for the service, `trader_owner` for
migrations run at deploy time (`03-DATA-MODEL/07`). The shared server remains a single failure domain.

## Network

Internal project network. Egress allowlist and trust boundaries: `09-SECURITY-PRIVACY/03`.

## Independent Liveness

The Trader's in-process watchdog dies with the process, so a **separate, out-of-process check** is also
required: something outside the Trader that alerts when its heartbeat stops (`05-SELF-OBSERVABILITY.md`, ADR-039).

## Host Considerations

| Item | Why it matters |
|---|---|
| NTP | `-1021` on skew; a drifting clock halts trading |
| Shared host | The Trader shares CPU, memory, and disk with analysis workloads and Kronos inference |
| Backups on the same host | A host loss loses the data and the backup together; off-host copies are manual (ADR-040) |
| Outbound connectivity | Loss of the route to Indodax degrades to `UNAVAILABLE` handling |

## Frontend Build and Edge (`frontend/vite.config.ts`, `frontend/nginx.conf`)

Added in the revamp commits (`8bfc916..f1736f2`); **not deployed**, and **`frontend/nginx.conf` has not
been run against an nginx binary or container in this worktree**.

- **Landing page pre-render:** `prerenderLandingPlugin()` in `frontend/vite.config.ts` runs an SSR build of
  `frontend/src/landing/prerender.tsx` during `vite build` and writes `dist/landing.html` with default
  Indonesian markup and `<link rel="canonical" href="https://aidss.zedth.my.id/" />`, leaving
  `dist/index.html` empty-root for signed-in app routes. (The landing page implementation itself may still
  be replaced.)
- **Crawler and indexing settings:** `frontend/index.html` sets `lang="id"`, title, description, Open Graph
  and Twitter tags pointing at `/og-image.png`, and `<meta name="robots" content="noindex" />`.
  `frontend/public/robots.txt` contains `User-agent: *` with no `Disallow`, keeping crawling allowed so
  `noindex` can be read.
- **nginx routing and caching additions (`frontend/nginx.conf`):**
  - `location = /`: `Cache-Control: no-store`, `try_files /landing.html /index.html`.
  - `location = /landing.html`: `internal;` with `Cache-Control: no-store` (prevents direct external
    requests to `/landing.html`).
  - `location /fonts/`: `expires 30d`, `Cache-Control: public, max-age=2592000`, `try_files $uri =404`
    (30 days rather than 1 year immutable because font filenames are not content-hashed).
  - `location = /robots.txt`: `default_type text/plain`, `Cache-Control: public, max-age=3600`,
    `try_files $uri =404`.
  - `location = /sitemap.xml`: `try_files $uri =404` (returns 404 instead of falling through to
    `index.html`).
  - Security headers (`X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`,
    `Referrer-Policy: strict-origin-when-cross-origin`) are repeated inside `/static/`, `/fonts/`,
    `/robots.txt`, `/`, `/landing.html`, and `/index.html` because nginx drops server-level `add_header`
    directives inside any location that defines its own `add_header`.
- Pre-existing rule retained: `/api/docs`, `/api/redoc`, and `/api/openapi.json` return `404` at the edge.

## Deployment Procedure

`03-RELEASE-AND-ROLLBACK.md`.
