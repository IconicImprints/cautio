# Cautio — Backup Operations

Runbook for the automated backup system. See `DISASTER-RECOVERY.md` for restore.

## Architecture (Phase 15)

```
Supabase Postgres (prod)
   │  pg_dump --format=custom (role: cautio_backup, read-only)
   ▼
GitHub Actions — IconicImprints/cautio, db-backup.yml (daily 02:00 UTC)
   │  age encrypt (X25519; public recipient only — no secret in this repo)
   ▼
IconicImprints/cautio-backups (private repo) — store/*.dump.age
   │  weekly db-restore-drill.yml INSIDE that repo (holds AGE_IDENTITY)
   ▼
Disposable postgres:17 container → schema + row-count verification
```

Storage is a dedicated private repo, **independent of the application
repository**: separate git history, separate Actions secrets, access via a
repo-scoped SSH **deploy key** held only in the app repo's Actions secrets.
Git history provides versioning — deleted files remain recoverable from
prior commits unless history is rewritten.

## Secrets inventory

| Secret | Repo | Purpose |
|---|---|---|
| `SUPABASE_DB_URL` | cautio | read-only dump role connection string |
| `BACKUP_STORE_SSH_KEY` | cautio | SSH deploy key, write access to cautio-backups only |
| `BACKUP_ENCRYPTION_KEY` | cautio | LEGACY AES-CBC key — keep until legacy retired |
| `AGE_IDENTITY` | cautio-backups | age secret key — decrypts all `.dump.age` backups |
| `CAUTIO_WORKER_URL`, `CAUTIO_CRON_SECRET` | cautio | unrelated worker scheduling |

The age **public recipient** is committed at `infra/age-recipient.txt` —
encryption requires no secret, which is what makes the app repo
decrypt-incapable.

## Encryption format

- **Current:** `age` v1.4.0, X25519 (`-pq=false` keypair), STREAM
  construction — confidentiality + authenticity. Wrong key or bit-flip →
  hard failure. Verified locally: wrong-key and tamper tests both reject.
- **Legacy:** AES-256-CBC + PBKDF2 via openssl (`.dump.enc`) — no
  authentication; retained read-only for migration. See DISASTER-RECOVERY.md
  §Legacy for the retirement checklist.
- age binary is pinned (`v1.4.0`) and SHA-256-verified on every run.

## Status report

`store/backup-status.json` in `cautio-backups`:

```json
{"last_success_utc":"…","file":"daily-…dump.age","size_bytes":123456,
 "format":"age-x25519","verified":"toolchain+self-test;decrypt=weekly-drill"}
```

Check: `git clone --depth 1 https://github.com/IconicImprints/cautio-backups.git`

| Signal | Meaning |
|---|---|
| `last_success_utc` > 26h old | backups stopped — check `db-backup` runs in cautio |
| `format: age-x25519` | current authenticated format |
| drill run green | real decryption + restore proven within the last week |

## Failure notifications

- Backup workflow failure → `backup`-labeled issue in **cautio** (issues:write).
- Freshness check fails the run if newest `.dump.age` > 26h old.
- Drill failure → `backup`-labeled issue in **cautio-backups**.
- GitHub also emails the workflow actor on failure.

## Manual operations

**Run a backup now:** cautio → Actions → db-backup → Run workflow.
**Run a restore drill now:** cautio-backups → Actions → db-restore-drill → Run.

**List backups:** `git ls-tree -r --name-only origin/main store/` in a
cautio-backups clone.

**Decrypt locally:**
```bash
age -d -i age-identity.txt -o cautio.dump store/daily-YYYY-MM-DD.dump.age
pg_restore -l cautio.dump | head   # inspect without restoring
```

**Rotate the age key:** `age-keygen -pq=false` → put new public recipient in
`infra/age-recipient.txt` (PR) → set new `AGE_IDENTITY` in cautio-backups →
keep old identity until backups under it expire or are re-encrypted.

## Access isolation verification

- App runtime (Vercel/Next.js): no backup credentials exist in app env —
  VERIFIED, backups are unreachable from the application.
- Public visitors: cautio-backups is private; ciphertext only regardless.
- Repo contributors: push access to cautio does not grant cautio-backups
  access; the deploy key exists only as an Actions secret.
- Decryption: only `AGE_IDENTITY` in cautio-backups secrets + password
  manager. Ordinary cautio contributors cannot reach it.
- Deletion: deploy key can delete files, but git history retains blobs;
  true append-only/object-lock is NOT available on free GitHub — see Risks.
- `cautio_backup` DB role: read-only (`pg_read_all_data`) + `BYPASSRLS`
  (required for `auth.*` RLS tables; cannot write). Documented in
  DISASTER-RECOVERY.md §Key management.

## Risks / upgrade path

- **No force-push/deletion protection** on free private repos (branch
  protection API returned 403 — requires GitHub Pro). Mitigations in place:
  git history retains deleted blobs; deploy key is the only non-admin write
  path and lives in Actions secrets. Upgrade path: Cloudflare R2 or
  Backblaze B2 (10 GB free tiers, S3-compatible, object-lock/versioning)
  with the same age layer — workflow change is confined to the publish step.
- **RPO ≈ 24h** (daily cadence). Supabase Pro PITR is the upgrade path.
- age identity is a single secret — protect via password manager; the
  Actions copy exists so the weekly drill can prove recoverability.
- Logical dumps only: Supabase-managed internals (realtime internals,
  storage objects) are not covered — storage objects were never part of
  the product data path.

## Costs

$0 — GitHub Actions free tier (~5 min/day ≈ 150 min/month of 2000) +
git storage of age-encrypted dumps (~600 KB each, 30+24 retained ≈ 35 MB).
