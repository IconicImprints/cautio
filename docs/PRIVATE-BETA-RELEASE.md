# Cautio — Private Beta Release

Date: 2026-12-14. Branch: `docs/private-beta-release` (based on
`phase-11-production-verification` @ `87ecc53`).

## 1. Root cause of the signup restriction

The message *"Account creation is not open yet. Cautio is free and in early
development. Sign-up will be available at launch."* is a **hardcoded stopgap
page on `main`**, added in commit `90f0061` (landing-page PR #1, merged before
the auth phases existed).

It is **not** a feature flag, environment variable, server-side restriction,
or Supabase auth setting. Real registration — email/password signup, email
verification, login, password reset, onboarding, org/project creation — was
implemented in commit `5871f4f` (Phase 3, PR #8 `phase-3-auth`) and lives only
on the unmerged phase stack.

**Why signup appeared blocked:** the deployed site builds `main`, which still
contains only the Phase 1/2 landing. The phase PRs (#8–#15) that contain the
actual auth implementation have never been merged. The fix is integration —
no code change to the signup flow is required or appropriate.

## 2. Changes made

None required for signup itself — it already works on the integrated branch.
This phase added documentation only:

- `docs/PRIVATE-BETA-SETUP.md` — environment/secrets/worker/SMTP checklist
- `docs/PRIVATE-BETA-RELEASE.md` — this document
- `apps/web/scripts/phase12-verify.mjs` — targeted regression script (8/8)

## 3. Private-beta signup instructions

Signup is **open** on the integrated code — no invite mechanism exists or is
needed for a private beta. Anyone with the URL can register; email verification
is still required before project creation (unchanged protection).

To let testers reach it, the app must be deployed from a ref containing the
phase stack (see §6). Until then, run locally:

```bash
cd apps/web && npm run build && npm run start   # serves on :3000
```

## 4. Test results (executed on `phase-11-production-verification`)

| Check | Result |
|---|---|
| phase11-journey (register→verify→login→org→project→key→event→rule→worker→alert→webhook→revoke→isolation) | **30/30** |
| e2e-auth (UI signup/verify/login/reset/redirects/headers/axe) | **56/56** |
| phase12-verify (worker auth, alert dedupe, revoked key, cross-org) | **8/8** |
| beta-sim | 27/27 |
| RLS | 28/28 |
| unit / SDK / e2e-example | 80/80, 7/7, 5/5 |
| hydration `/` `/signup` `/login` `/design` | 0 console errors |
| `npm audit` | 0 vulnerabilities |

### Signup-to-dashboard walkthrough (Part 5)

1. Open `/signup` — real form (not the stopgap) ✅
2. Create account — email/password accepted ✅ (e2e-auth: lands on `/verify-email`)
3. Verify email — confirm link consumes token once, GET does not ✅
4. Log in — session established ✅
5. Dashboard — `/app/<project>` renders, honest status card ✅
6. Organization — created implicitly via `create_project` (org-per-user model) ✅
7. Project — created via onboarding/RPC ✅
8. API key — `create_api_key` returns one-time secret ✅
9. Test event — `POST /v1/events` → 202 + `event_id` ✅
10. Detection rule — `event_threshold` created ✅
11. Alert — 3 `auth.login_failed` events → worker → alert `sent` via webhook ✅

Every step passed; nothing in the chain is stubbed.

## 5. Remaining configuration requirements

See `docs/PRIVATE-BETA-SETUP.md` for the full checklist. Summary:

- **Vercel:** add `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET` (+ optional SMTP vars)
- **GitHub secrets:** `CAUTIO_WORKER_URL`, `CAUTIO_CRON_SECRET`
- **Supabase:** `supabase db push` (22 migrations), keep email confirmations ON
- **SMTP:** optional for beta; webhook alerts work without it
- **Backups:** Free tier has none — schedule `supabase db dump` externally

## 6. Exact next steps to deploy

1. Merge PRs in order: **#8 → #9 → #10 → #11 → #12 → #13 → #14 → #15 → #16 → #17 → #18 → #19**
   (merge commits; retarget each next PR to `main` after merging; all 12 are
   currently MERGEABLE/CLEAN — verified 2026-12-14).
2. Run `supabase db push` against the production Supabase project.
3. Set the Vercel env vars and GitHub secrets listed above.
4. Deploy (Vercel builds `main` automatically on merge).
5. Smoke-test production: `/signup` shows the real form, register a test
   account, run `docs/PRIVATE-BETA-SETUP.md` §9–10.
6. Optionally point a preview deployment at `phase-11-production-verification`
   for beta testing before the full merge completes.

## 7. PR status snapshot (verified)

| PR | Branch | Base | Status |
|---|---|---|---|
| #8–#15 | phase-3-auth … phase-9-private-beta-readiness | stacked chain → main | MERGEABLE/CLEAN |
| #16 | fix/html-hydration-warning | phase-9 | MERGEABLE/CLEAN |
| #17 | fix/restore-email-verification-guard | phase-9 | MERGEABLE/CLEAN |
| #18 | fix/e2e-auth-status-card | phase-9 | MERGEABLE/CLEAN |
| #19 | phase-11-production-verification | phase-9 | MERGEABLE/CLEAN |

Ancestry: each phase branch is a linear descendant of the previous; all fix
branches are single-commit diffs off the phase-9 tip (`28727bd`); #19 contains
#16–#18's content plus the SDK vitest fix and worker window-boundary fix.
No conflicts, no missing phases, email-verification guard present in both the
original migration and the `20261214180000` restore.
