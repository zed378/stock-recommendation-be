# Changelog

Chronological summary of user-visible or operationally significant changes. Coarser than the records.

## 2027-01-01

- Reviewed and integrated the completed workspace and default visual PDF work together, retaining the remaining workspace-plan boundaries. Combined tests, build, offline browser checks and 34-page PDF review passed. [Record](records/2027-01-01-thread-review-integration.md). Not deployed.

- Made the approved visual analysis PDF the default export, retaining complete recommendation, pricing methods, opposing evidence, both strategy views and every previously exported agent prose field. Long reports continue across pages without summarization. [Verification](records/2027-01-01-analysis-pdf-default.md). Local integration; not deployed.

- Workspace revamp integrated 2027-01-01: scoped controls, shell and shared frames, dashboard/watchlist/profile pilots and asset research presentation. Further route families and final visual acceptance remain open. [Record](records/2027-01-01-workspace-integration.md). Not deployed.

## 2026-12-31

- Prepared a proposed consistency revamp plan for all signed-in pages and components, including Admin and Trader presentation, with shared tokens, staged route migrations, SVG/motion guidance and regression gates. Landing, login and register are excluded; implementation has not started. [Planning record](records/2026-12-31-workspace-consistency-plan.md).

- Added original SVG illustrations to all nine main landing sections, an interactive evidence lens, one-time viewport entrances, and hover/press/menu feedback with keyboard and reduced-motion support. [Local verification](records/2026-12-31-landing-illustrations-motion.md). Not deployed.

- AI Analysis PDF exports add vector price/volume charts, reference levels, recorded calibration/signal diagrams and visual evidence panels. Charts follow the saved analysis timeframe and available price timestamp; missing data stays explicit. [Local verification](records/2026-12-31-analysis-pdf-charts.md). Not deployed.

- AI Analysis PDF exports now use branded corporate headers/footers, numbered sections, safe text wrapping and a separate disclaimer page. Common financial symbols no longer corrupt line encoding. Added global smooth scrolling with the existing reduced-motion override. [Local verification](records/2026-12-31-analysis-pdf-enterprise.md).
- Completed the public landing and auth revamp, added `/register` and Back to home buttons, and applied Decision Lens to application navigation, icons, social previews, reports and README. Existing auth contracts and workspace colours retained. [Local verification](records/2026-12-31-public-revamp-and-branding.md).

- Prepared three SVG brand identity recommendations. The owner selected Decision Lens; its 16-file SVG kit, usage guide and review gallery are available locally. The selected kit was subsequently integrated locally as recorded above. [Record](records/2026-12-31-aidss-brand-icons.md).
- The Decisions tab and Monitoring alerts show the source, time or session date, and delay status recorded for each entry price or observed quote. Unrecorded fields remain unknown. [Local verification](records/2026-12-31-aidss-price-provenance.md).

## 2026-11-20

- Deployed Trader/frontend 85f7f45, migration 0013; healthy and HALTED. Removed
  15 old server image tags and 11 Docker Hub tags, retaining active/rollback.
  Pre-existing audit-link break at 1423 recorded; new model worker not activated.

- T3-07: Indodax IDR signal builder with visual entry/exit rules, audited definitions,
  separate Kronos + AI reviewer worker and append-only evidence (migration 0013).
  PAPER entry requires fresh exact-candle reviews; exits are deterministic. Crypto
  forecasts include weekends; the stock default is unchanged. Not deployed or promoted.

## 2026-11-18

## 2026-11-21

- Deployed the separate CPU Kronos/AI review worker at the owner-selected 300-second
  interval with an exact-route service token. It is idle until complete builder
  definitions are created. Trader remains HALTED.

- Stage 12 A–E: portable Git Bash anchor tests; offline `nft -c` validation of Stage-1 unapplied firewall draft (`nftables v1.1.3`); read-only `inventory-clients.sh` for Stage 2; `aidss-anchor-watch.sh` / R16 (draft cron, not installed); migration & backlog doc sync (firewall remains unapplied; Stage 2 awaits client inventory).

## 2026-11-17

- Stage 11 V: encrypted off-host cluster-copy tool and isolated restore instructions, fixture-tested only; no real copy made.
- Stage 11 W: host/Docker firewall proposal, owner port questions, placeholder nftables rules and a disabled application draft; no rule applied.
- Stage 11 X: operating instructions synchronized with recorded host hardening, migration kit and audit-anchor installation.

## 2026-11-14

- **Documentation:** the AIDSS Trader (Indodax crypto auto-trading) is specified in `docs/`, `MEMORY/`,
  `TASKS/`, `CLAUDE.md`, `AGENTS.md`, and `trader-document-catalog.md`. **No Trader code exists.**
- **Decisions:** ADR-001 to ADR-027 recorded (`DECISIONS.md`). Notable: separate execution service,
  Trade API 2.0 only, staged `PAPER`/`APPROVAL`/`AUTO`, deterministic rules with AI as veto, Read plus
  Trade key with no withdrawal code, tiered kill switch.
- **Moved:** `Dokumen_Perencanaan_AI_Investment_Decision_Support.md` to `docs/archive/` (`git mv`). The
  README's one reference to it was updated. Code comments citing "Section N" refer to that file's section
  numbers and are unaffected.
- **Decisions (later the same day):** ADR-028 (operator screens in the existing front end, logins verified via
  `GET /auth/me`), ADR-029 (master key as a host file secret), ADR-030 (Trader image public during
  development, private before production). OQ-14, OQ-17, OQ-24 resolved.
- **Decisions (batch 7):** ADR-043 (order poll 10 s; lease TTL 15 s, heartbeat 5 s), ADR-044 (allowlist BTCIDR
  and ETHIDR, inactive until the liquidity filter passes), ADR-045 (AI veto decided later, with evidence). 8 open
  questions remain: the live check (OQ-3, 4, 5) and the owner numbers (OQ-8, 9, 11, 12, 16).
- **Decisions (batch 6):** ADR-042 (reprice after 5 min, at most 3 times; approval expires in 1 hour; `UNKNOWN`
  queried 5 times in 30 s). OQ-22 closed; 11 open questions remain.
- **Decisions (batch 5):** ADR-041 (price poll 10 s, watchdog after 3 missed cycles, reconcile every 60 s,
  clock-skew halt at 250 ms). 12 open questions remain.
- **Decisions (batch 4):** ADR-037 (legal and tax are the owner's, no checklist gate), ADR-038 (live read-only
  check after the connector and mock), ADR-039 (host liveness script direct to Telegram; nothing alerts if the
  host is down), ADR-040 (manual off-host backups). 14 open questions remain.
- **Decisions (batch 3):** ADR-035 (maker-first at the best bid or ask, `MOC` on entries, `EXPIRE_TAKER`; its
  numbers stay open), ADR-036 (no automatic `FLATTEN`). 18 open questions remain.
- **Decisions (batch 2):** ADR-031 (Telegram, outbound only), ADR-032 (MVP without AI context; candle-in
  endpoint after), ADR-033 (`admin` may `HALT`), ADR-034 (daily loss day is local midnight WIB). 19 open
  questions remain.
- **Added documents (approved by the owner):** owner numbers worksheet, settings registry, live read-only
  verification plan, analysis-platform crypto adapter spec. Now 108 documents in `docs/`.
- **Operations note (analysis platform, same day):** images `zed378/aidss-api` and `zed378/aidss-frontend`
  were published to Docker Hub as **public** repositories at the owner's choice. The Trader image must not
  follow that (OQ-24).
