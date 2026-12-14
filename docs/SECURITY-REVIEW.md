# Cautio security review — internal assessment

This is an internal architecture and threat review, **not** an independent
penetration test or certification. Findings from Phases 6–7 audits are
included; verified issues were fixed with regression tests.

## Architecture & trust boundaries

```
SDK / customer backend ──HTTPS──▶ /v1/events (Next.js route)
                                      │  Bearer cau_ key → SHA-256 hash lookup
                                      │  optional HMAC request signing
                                      ▼
                              Supabase PostgREST (service role, server-side only)
                                      │
                    ┌─────────────────┼──────────────────┐
                    ▼                 ▼                  ▼
            security_events      detection_rules      rate_limit_buckets
                    │                 │
                    ▼                 ▼
        worker (cron route / CLI) → alerts → notification_deliveries
                                              ├─ webhooks (HMAC-signed POST)
                                              └─ email (SMTP, per-user prefs)

Browser ──▶ dashboard (Supabase Auth session, RLS-enforced reads/writes)
```

Trust boundaries:

1. **Public ingest** (`/v1/events`): unauthenticated network → API key +
   optional signature. Rate-limited, input-validated, payload-capped.
2. **Worker** (`/api/internal/worker`): bearer `CRON_SECRET`, timing-safe
   compare; service-role DB access confined to server code.
3. **Dashboard**: user JWT → PostgREST with RLS; `FORCE ROW LEVEL SECURITY`
   on all tenant tables.
4. **Outbound notifications**: webhook URLs + SMTP — classic SSRF/exfil
   surface, handled below.

## Controls by area

- **Authentication**: Supabase Auth (email+password, confirmations);
  `requireUser()`/`requireOrgRole()` guards on every dashboard action;
  API keys `cau_` prefix, stored hashed (SHA-256), shown once, revocable.
- **Authorization / tenant isolation**: RLS enabled **and forced** on all
  tenant tables; `security definer` functions pin `search_path=''` and
  re-check `is_org_member()`/role internally; org-scoped RPCs only.
- **RLS design**: members read org data; writes go through validated RPCs;
  `webhooks.secret` hidden via column-level grants; `rate_limit_buckets`
  has no anon/authenticated access at all.
- **API authentication**: dual rate-limit buckets (600/min per key prefix +
  60/min per secret hash) — prevents prefix-DoS against legitimate keys;
  `occurred_at` clamped to `[now−400d, now+1h]`.
- **Request signing**: HMAC-SHA256 over canonical
  `POST\n/v1/events\n<ts>\n<sha256(body)>`, ±300s window, timing-safe
  compare; optional (backward compatible), enforced by SDK default.
- **Webhook security**: write-time validation (`webhook_input_valid` +
  `isAllowedWebhookUrl`) and delivery-time DNS resolution requiring **all**
  resolved IPs to be public; blocks private/loopback/link-local/CGNAT/
  `.local`/`.internal`, credentialed URLs, non-http(s); `redirect:"error"`,
  10s timeout, ≤5 attempts; HMAC-signed payloads with timestamp header;
  `verifyWebhookSignature()` helper in the SDK.
- **Secret handling**: service-role key fetched at runtime into memory only
  (never committed/logged); webhook secrets shown once, excluded from
  SELECT; no secrets or payload bodies in logs or `worker_runs`.
- **Rate limiting**: shared atomic fixed-window (`rate_limit_hit`) across
  instances; ingest + worker paths bounded.
- **Input validation**: zod on all forms/actions; SQL-side clamps in RPCs;
  payload size caps; detection-rule configs parsed into a closed enum —
  no eval of arbitrary config.
- **Error responses**: generic messages to clients; `friendlyRpcError`
  maps internals; PostgREST errors never leak schema details to anon.
- **Logging**: `worker_runs` aggregates counters only; audit_logs record
  actor/action/resource — no payloads.

## Known limitations / unresolved risks

- **DNS-rebinding TOCTOU** on webhooks: delivery resolves DNS then fetches
  by hostname; a hostile DNS server could rebind between check and connect.
  Mitigation would require a custom dispatcher pinning the resolved IP —
  deferred; impact bounded by public-IP-only first resolution and 10s timeout.
- **Webhook secrets stored plaintext** (required to sign deliveries); they
  are unreadable via the API (column grants) but present in DB dumps.
  Rotation supported; envelope encryption is a future option.
- **Service-role key is all-powerful** within the project — standard
  Supabase trade-off; confined to server runtime.
- **Rate limits are per-instance-window fixed** — burst at window edges can
  exceed the nominal rate briefly.
- **No WAF/edge rules** configured; rely on app-layer limits.
- **Email channel**: per-user prefs + severity routing implemented; no
  digest batching yet.
- Beta feedback table stores user_id/org_id — minimal PII by design;
  retention follows org deletion (`on delete set null`).

## Regression coverage

- Unit: signing round-trip/tamper/stale/replay; SSRF IP+URL matrices.
- RLS: rate-limit counters, ingest→claim→alert→complete pipeline, webhook
  lifecycle + secret-never-listed, tenancy isolation, `occurred_at` clamp,
  `public_status` anon safety, purge dry-run/apply + alert preservation.
- Load test (`scripts/load-test.mjs`): real measured rps/latency/error rates.
