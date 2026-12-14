# Cautio — Disaster Recovery

How to recover the Cautio database if the primary Supabase project is lost,
corrupted, or inaccessible.

## Architecture (Phase 15)

```
Supabase Postgres (prod)
   │  pg_dump --format=custom (role: cautio_backup, read-only + BYPASSRLS)
   ▼
GitHub Actions runner (app repo, daily 02:00 UTC)
   │  age encryption — X25519 public recipient (NO secret needed to encrypt)
   ▼
Private repo IconicImprints/cautio-backups  (store/*.dump.age)
   │  git history = versioning; deploy key is write-only, repo-scoped
   ▼
Weekly restore drill INSIDE cautio-backups (holds the only AGE_IDENTITY)
```

**Key separation (the Phase 15 security property):**

| Material | Where it lives | Who can decrypt? |
|---|---|---|
| age **public** recipient | `infra/age-recipient.txt` in app repo (committed, safe) | — (encrypt-only) |
| age **secret** identity | `cautio-backups` repo Actions secret `AGE_IDENTITY` + operator password manager | drill workflow + operator |
| Backup-store **deploy key** (SSH, write) | app repo Actions secret `BACKUP_STORE_SSH_KEY` | can push/delete files in cautio-backups, cannot read age identity |
| `SUPABASE_DB_URL` (read-only DB role) | app repo Actions secret | dump only |
| Legacy `BACKUP_ENCRYPTION_KEY` (AES-CBC) | app repo Actions secret | legacy `.dump.enc` files only |

Compromising the application repo yields: DB dump capability (read-only) +
write access to the backup repo + the public encryption key. It does **not**
yield the age secret identity, so all `.dump.age` backups remain confidential.
Git history in cautio-backups retains deleted blobs, mitigating accidental
deletion (force-push protection is NOT available on free private repos —
see BACKUP-OPERATIONS.md §Risks).

## Retrieve a backup

```bash
git clone --depth 1 https://github.com/IconicImprints/cautio-backups.git
ls cautio-backups/store/            # newest daily-*.dump.age
```

Requires access to the private `cautio-backups` repo.

## Decrypt

You need the age identity file (`AGE-SECRET-KEY-1...`). Get it from the
password manager or the `cautio-backups` repo's Actions secrets (admins).

```bash
# install age: https://github.com/FiloSottile/age/releases (or package manager)
age -d -i /path/to/age-identity.txt -o cautio.dump store/daily-YYYY-MM-DD.dump.age
file cautio.dump   # expect: PostgreSQL custom database dump
```

Decryption is **authenticated**: a wrong key or any bit-flip in the file
fails with an error — tampered backups cannot pass silently.

## Legacy backups (AES-256-CBC, `.dump.enc`)

Phase 14 backups live on the `backup-store` branch of THIS repo and use
`openssl enc -aes-256-cbc -pbkdf2` with `BACKUP_ENCRYPTION_KEY`:

```bash
git clone --depth 1 --branch backup-store \
  https://github.com/IconicImprints/cautio.git cautio-legacy-backups
openssl enc -d -aes-256-cbc -pbkdf2 \
  -in cautio-legacy-backups/store/daily-YYYY-MM-DD.dump.enc \
  -out cautio.dump -pass pass:'<BACKUP_ENCRYPTION_KEY>'
```

**Migration/retirement plan:** legacy files are never deleted by automation
(the old branch is frozen — the new workflow does not touch it). They remain
recoverable indefinitely. Retirement criteria: (a) at least 30 days of
verified `.dump.age` backups exist, (b) two consecutive weekly restore drills
pass on the new format, (c) operator confirms the age identity is safely
stored. Then: delete the `backup-store` branch and remove
`BACKUP_ENCRYPTION_KEY` from secrets. Do NOT retire earlier — the `.enc`
files are the only backups until the first `.age` backup verifies.

## Restore into a separate Supabase project

Never restore over production. Always a fresh project:

1. Supabase dashboard → New project (any region; note the ref).
2. `supabase link --project-ref <new-ref>` in this repo.
3. `supabase db push` — applies all migrations (schema).
4. Restore data:

   ```bash
   pg_restore "$NEW_DB_URL" --no-owner --no-privileges cautio.dump
   ```

   (`pg_dump --format=custom` output restores with `pg_restore`, not `psql`.)

5. Objects land owned by the connecting role (`--no-owner`); grants are
   recreated by migrations.
6. Update Vercel env vars to the new project:
   `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`,
   `SUPABASE_SERVICE_ROLE_KEY`; update `SUPABASE_DB_URL` secret if the
   backup role is recreated (`alter role cautio_backup password`).
7. Redeploy (`vercel redeploy` or push to main).

## Verify the restore

```sql
select count(*) from public.projects;
select count(*) from public.security_events;
select count(*) from auth.users;
select * from supabase_migrations.schema_migrations order by version desc limit 5;
```

The weekly drill's verify output (public/auth table counts, event/project/
user counts) is the baseline. Then smoke-test: `/status`, sign in, dashboard.

## If the primary DB is unavailable right now

- The app degrades honestly: ingest returns 500, dashboard errors, worker
  records `worker_runs.error` — no data is fabricated.
- Events sent during the outage are lost (ingest is synchronous). For beta
  scale this is acceptable; for production, queue client-side or accept the
  gap — document the outage window.
- Restore into a new project per above; total recovery time is dominated by
  Supabase project provisioning (~2 min) + `db push` (~1 min) +
  `pg_restore` (seconds at current size).

## Key management

- **age identity** (`AGE-SECRET-KEY-1...`): password manager (primary) +
  `cautio-backups` repo Actions secret (drill automation). Rotate by
  generating a new keypair (`age-keygen -pq=false`), adding the new public
  recipient to `infra/age-recipient.txt`, updating `AGE_IDENTITY`, and
  re-encrypting or accepting that old backups need the old identity (keep
  old identities until those backups expire — ~12 months — or re-encrypt).
- **`cautio_backup` DB role**: `pg_read_all_data` (read all tables) +
  `BYPASSRLS` (required — Supabase `auth.*` tables have RLS that otherwise
  blocks `pg_dump`; the role still cannot write anything) + schema USAGE.
  Rotate: `alter role cautio_backup password '…'` via management API, then
  update `SUPABASE_DB_URL`.
- **Deploy key**: repo-scoped SSH key, write-only usage. Revoke by deleting
  it in cautio-backups → Settings → Deploy keys.
- Never commit the age identity or DB password. The public recipient in
  `infra/age-recipient.txt` is safe to commit by design.
