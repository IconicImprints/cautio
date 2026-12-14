// Cautio integration example — a tiny auth service that reports security
// events (successful/failed logins) to Cautio.
//
// Run:
//   CAUTIO_API_KEY=cau_... CAUTIO_API_URL=https://your-app.vercel.app node server.mjs
//   then: curl -X POST localhost:3000/login -d '{"user":"demo","password":"..."}'
//
// Synthetic accounts only — this is a demo, not a real auth system.

import { createHmac } from "node:crypto";
import { createServer } from "node:http";

const API_URL = process.env.CAUTIO_API_URL ?? "http://localhost:3000";
const API_KEY = process.env.CAUTIO_API_KEY;
if (!API_KEY) {
  console.error("Set CAUTIO_API_KEY (cau_...) and optionally CAUTIO_API_URL.");
  process.exit(1);
}
const PORT = Number(process.env.PORT ?? 3100);

// Synthetic user store — demo passwords only.
const USERS = {
  demo: { password: "hunter2", role: "user" },
  admin: { password: "correct-horse", role: "admin" },
};

async function ingest(event) {
  const body = JSON.stringify(event);
  const ts = Math.floor(Date.now() / 1000).toString();
  const hash = createHmac("sha256", API_KEY)
    .update(`POST\n/v1/events\n${ts}\n${await sha256hex(body)}`)
    .digest("hex");
  const res = await fetch(`${API_URL}/v1/events`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${API_KEY}`,
      "Content-Type": "application/json",
      "X-Cautio-Timestamp": ts,
      "X-Cautio-Signature": hash,
    },
    body,
    signal: AbortSignal.timeout(10_000),
  });
  return res.status;
}

async function sha256hex(s) {
  const { createHash } = await import("node:crypto");
  return createHash("sha256").update(s).digest("hex");
}

const server = createServer(async (req, res) => {
  if (req.method === "POST" && req.url === "/login") {
    let raw = "";
    for await (const chunk of req) raw += chunk;
    let body;
    try {
      body = JSON.parse(raw || "{}");
    } catch {
      res.writeHead(400).end("bad json");
      return;
    }
    const { user, password } = body ?? {};
    const account = typeof user === "string" ? USERS[user] : undefined;
    const ok = !!account && account.password === password;

    // Report the auth outcome to Cautio — fire-and-forget so a Cautio outage
    // never blocks logins.
    ingest({
      type: ok ? "auth.login_success" : "auth.login_failed",
      severity: ok ? "info" : "warning",
      source: { provider: "example-auth", ip: req.socket.remoteAddress },
      payload: { username: typeof user === "string" ? user.slice(0, 64) : null, reason: ok ? null : "invalid_credentials" },
      occurred_at: new Date().toISOString(),
    }).catch((e) => console.error("cautio ingest failed:", e.message));

    res.writeHead(ok ? 200 : 401, { "Content-Type": "application/json" });
    res.end(JSON.stringify(ok ? { ok: true, role: account.role } : { ok: false, error: "invalid_credentials" }));
    return;
  }
  res.writeHead(404).end();
});

server.listen(PORT, () => {
  console.log(`example auth service on http://localhost:${PORT}`);
  console.log(`ingesting to ${API_URL}/v1/events`);
});
