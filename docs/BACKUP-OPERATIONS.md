# Cautio — Backup Operations

Runbook for the automated backup system. See `DISASTER-RECOVERY.md` for restore.

## Architecture

```
Supabase Postgres (prod)
   │  pg_dump --format=custom (role: cautio_backup, read-only)
   ▼
GitHub Actions runner (ubuntu, daily 02:00 UTC)
   │  openssl AES-256-CBC encrypt → decrypt+TOC verify
   ▼
git push → orphan branch `backup-store` (private repo)
   store/daily-YYYY-MM-DD.dump.enc      (30 days)
   store/weekly-YYYY-Www.dump.enc       (12 newest)
   store/monthly-YYYY-MM.dump.enc       (12 newest)
   store/backup-status.json
```

Weekly Sundays 04:00 UTC: `db-restore-drill.yml` fetches the newest backup,
decrypts, restores into a disposable `postgres:17` container, and verifies
table/row counts. Failure opens a `backup`-labeled GitHub issue.

## Secrets (GitHub → Settings → Secrets → Actions)

| Secret | Purpose | Rotation |
|---|---|---|
| `SUPABASE_DB_URL` | `postgresql://cautio_backup.<ref>:<pw>@<pooler>/postgres` — read-only dump role | `alter role cautio_backup password '…'` via management API, then update secret |
| `BACKUP_ENCRYPTION_KEY` | openssl passphrase for `.enc` files | generate new → update secret; old backups remain decryptable only with old key |

The backup DB role was created with `pg_read_all_data` + schema USAGE — it
cannot write, delete, or read Supabase Vault secrets.

## Status report

`store/backup-status.json` on the `backup-store` branch:

```json
{"last_success_utc":"…","file":"daily-…","size_bytes":123456,"verified":true}
```

Check it:

```bash
git fetch origin backup-store && git show FETCH_HEAD:store/backup-status.json
```

| Signal | Meaning |
|---|---|
| `last_success_utc` > 26h old | backups stopped — check Actions tab for failed `db-backup` runs |
| `verified: true` | decrypt + archive TOC check passed at backup time |
| restore-drill run green | end-to-end restore proven within the last week |

## Failure notifications

- Any step failure → workflow fails → GitHub emails the actor AND the
  `Notify on failure` step opens/comments on a `backup`-labeled issue.
- Freshness check fails the run if the newest backup is >26h old — catches
  silent scheduler outages on the next run.
- Restore-drill failures open the same issue.

## Manual operations

**Run a backup now:** Actions → db-backup → Run workflow.

**Run a restore drill now:** Actions → db-restore-drill → Run workflow.

**List backups:** `git ls-tree -r --name-only origin/backup-store store/`

**Restore locally for inspection:**
```bash
git clone --depth 1 --branch backup-store . cautio-backups
openssl enc -d -aes-256-cbc -pbkdf2 -in cautio-backups/store/<file> \
  -out /tmp/cautio.dump -pass pass:'<KEY>'
pg_restore -l /tmp/cautio.dump | head   # list contents, no restore needed
```

**Rotate encryption key:** see DISASTER-RECOVERY.md §Key management.

## Costs

$0 — GitHub Actions free tier (2000 min/month private repo; this uses ~5
min/day ≈ 150 min/month) + git storage of encrypted dumps (DB is small;
encrypted custom-format dumps are a few hundred KB at beta scale).

## Known limitations

- Backups live in the same GitHub org as the code — encrypted, but a repo
  admin could delete the `backup-store` branch. For higher assurance, mirror
  `store/` to object storage (R2/B2) — documented upgrade path, not required
  for beta.
- `pg_dump` is logical: it captures data + schema as of dump time. Auth
  (GoTrue) data in `auth.*` is included; Supabase-managed schemas
  (`realtime`, `storage` internals) dump best-effort — migrations rebuild
  them on restore.
- RPO ≈ 24h (daily cadence). For lower RPO, upgrade Supabase to Pro for PITR.
