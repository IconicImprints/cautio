# Cautio auth-events example

A minimal auth service that reports login outcomes to Cautio as security
events, end to end: failed logins → detection rule → alert.

## Run

1. In Cautio, create a project and generate an API key (`cau_…`).
2. Start the example against your Cautio deployment:

   ```sh
   CAUTIO_API_KEY=cau_xxx CAUTIO_API_URL=https://your-app.vercel.app node server.mjs
   ```

   `CAUTIO_API_URL` defaults to `http://localhost:3000`.

3. In the Cautio dashboard, create a detection rule on the project:
   - type: **event threshold**
   - event type: `auth.login_failed`
   - window: 5 minutes, threshold: 3, severity: warning

4. Trigger events:

   ```sh
   # success
   curl -X POST localhost:3100/login -H 'content-type: application/json' \
     -d '{"user":"demo","password":"hunter2"}'

   # failures (repeat 3+ times to trip the rule)
   curl -X POST localhost:3100/login -H 'content-type: application/json' \
     -d '{"user":"demo","password":"wrong"}'
   ```

5. Within ~5 minutes (worker cadence) the alert appears under **Alerts**.
   Optionally point a notification webhook at the project to get `alert.created`
   callbacks — verify them with `verifyWebhookSignature()` from `@cautio/sdk`.

## Notes

- Requests are HMAC-signed (`X-Cautio-Timestamp` / `X-Cautio-Signature`),
  matching the SDK's default `signRequests: true` behaviour.
- Ingestion is fire-and-forget: a Cautio outage never blocks logins.
- Users/passwords are synthetic demo values — do not reuse them.
