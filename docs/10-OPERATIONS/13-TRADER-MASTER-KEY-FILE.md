# 13 — Trader Master Key File on the Host

| | |
|---|---|
| **Status** | Active, 2026-12-17 |
| **Owner** | DevOps Engineer, Security Engineer |
| **Decided by** | ADR-014, ADR-029 |
| **Related** | `docs/10-OPERATIONS/06-RUNBOOKS.md` (R10), `docs/09-SECURITY-PRIVACY/02-SECRETS-AND-KEY-ROTATION.md`, `MEMORY/records/2026-12-17-master-key-permission.md` |

The Trader master key lives on the deployment host at `~/.aidss-trader-master.key` (outside git and excluded from every backup, ADR-014/ADR-029) and is mounted read-only into `stocks-trader-1` at `/run/secrets/trader_master_key` (`AIDSS_TRADER_MASTER_KEY_FILE`).

---

## 1. Required Ownership and Mode

The Trader container runs as the non-root system user `trader` (`Dockerfile.trader`), which has **uid `999` and gid `999`**. On the host, the file must therefore be owned by `999:999` with mode `0400`:

```sh
sudo chown 999:999 ~/.aidss-trader-master.key
sudo chmod 0400 ~/.aidss-trader-master.key
```

- Only the Trader container user (uid `999`) and host `root` can read the file.
- The host login account `infra` (uid `1000`) cannot read it without `sudo`. Nothing on the host reads this file; only the Trader container reads `/run/secrets/trader_master_key`.
- Check metadata on the host without reading file contents:
  ```sh
  stat -c '%u:%g %a %n' ~/.aidss-trader-master.key
  ```
  Expect `999:999 400 ...`.
- The Trader loads the master key once at startup (`src/aidss_trader/__main__.py`), so restart or recreate only the `trader` container (`--no-deps` if using Compose) after changing host permissions.

---

## 2. Why Group Access Was Refused

On the deployment host, **gid `999` is `systemd-journal`**. Granting group read access (such as mode `0440` or `0640` with gid `999`) would allow any host account or service in `systemd-journal` to read the master key. Mode `0400` (owner-read only, no group or other bits) lets container uid `999` read the file while keeping host group `999` (`systemd-journal`) locked out.

---

## 3. Checking Readability Without Printing the Key

Never `cat`, print, or log the master key. To confirm the running Trader container can read the mounted file without exposing its contents, print only its byte length:

```sh
docker exec stocks-trader-1 python -c "from pathlib import Path; print(len(Path('/run/secrets/trader_master_key').read_bytes()))"
```

Expect exit code `0` and a positive integer byte count (a Fernet key file is typically 44–45 bytes). A `PermissionError` means host ownership or mode is wrong and the Trader cannot decrypt stored credentials.

---

## 4. Rollback (Owner Decision Only)

To revert host ownership and mode to the `infra` account (`1000:1000`, mode `0600`):

```sh
sudo chown 1000:1000 ~/.aidss-trader-master.key
sudo chmod 0600 ~/.aidss-trader-master.key
```

**Warning:** Rolling back to `1000:1000` / `0600` **blinds the Trader container again** (uid `999` loses read access to `/run/secrets/trader_master_key`), which prevents credential decryption and exchange reconciliation (and halts the Trader fail-closed once the unreadable-credential halt change is deployed). Perform this rollback **only with the owner's explicit decision**.
