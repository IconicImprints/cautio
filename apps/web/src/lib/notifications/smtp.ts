// Minimal SMTP sender for alert email notifications. Configured entirely via
// CAUTIO_SMTP_URL (smtp:// or smtps://user:pass@host:port) and CAUTIO_EMAIL_FROM.
// No STARTTLS upgrade support: use smtps:// (implicit TLS) or a relay that
// accepts plaintext on a trusted network. Keep this dependency-free.
import { connect as connectTcp, type Socket } from "node:net";
import { connect as connectTls } from "node:tls";

interface SmtpOptions {
  from: string;
  to: string;
  subject: string;
  text: string;
}

function encodeSubject(subject: string): string {
  return /[^\x20-\x7e]/.test(subject)
    ? `=?UTF-8?B?${Buffer.from(subject, "utf8").toString("base64")}?=`
    : subject;
}

export async function sendSmtpMail(smtpUrl: string, opts: SmtpOptions): Promise<void> {
  const u = new URL(smtpUrl);
  const secure = u.protocol === "smtps:";
  if (u.protocol !== "smtp:" && !secure) {
    throw new Error("unsupported_smtp_scheme");
  }
  const host = u.hostname;
  const port = Number(u.port) || (secure ? 465 : 587);
  const user = decodeURIComponent(u.username || "");
  const pass = decodeURIComponent(u.password || "");

  const socket: Socket = secure
    ? connectTls({ host, port, servername: host })
    : connectTcp({ host, port });

  try {
    await withTimeout(waitFor(socket), 15_000);

    const cmd = async (line: string, expect: number | number[]) => {
      socket.write(`${line}\r\n`);
      const code = await withTimeout(readReply(socket), 15_000);
      const ok = (Array.isArray(expect) ? expect : [expect]).includes(code);
      if (!ok) throw new Error(`smtp_${code}`);
      return code;
    };

    await cmd("EHLO cautio", 250);
    if (user) {
      await cmd("AUTH LOGIN", 334);
      socket.write(`${Buffer.from(user).toString("base64")}\r\n`);
      await expectCode(socket, 334);
      socket.write(`${Buffer.from(pass).toString("base64")}\r\n`);
      await expectCode(socket, 235);
    }
    await cmd(`MAIL FROM:<${opts.from}>`, 250);
    await cmd(`RCPT TO:<${opts.to}>`, [250, 251]);
    await cmd("DATA", 354);

    const body = [
      `From: ${opts.from}`,
      `To: ${opts.to}`,
      `Subject: ${encodeSubject(opts.subject)}`,
      "MIME-Version: 1.0",
      "Content-Type: text/plain; charset=utf-8",
      "",
      opts.text,
      ".",
      "",
    ].join("\r\n");
    socket.write(body);
    await expectCode(socket, 250);
    await cmd("QUIT", 221).catch(() => {});
  } finally {
    socket.destroy();
  }
}

function expectCode(socket: Socket, code: number): Promise<number> {
  return readReply(socket).then((c) => {
    if (c !== code) throw new Error(`smtp_${c}`);
    return c;
  });
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return Promise.race([
    p,
    new Promise<T>((_, rej) => setTimeout(() => rej(new Error("smtp_timeout")), ms)),
  ]);
}

// Reads one SMTP reply (handles multi-line "250-..." continuations).
function readReply(socket: Socket): Promise<number> {
  return new Promise((resolve, reject) => {
    let buf = "";
    const onData = (chunk: Buffer) => {
      buf += chunk.toString("utf8");
      const lines = buf.split("\r\n");
      // Last element may be partial; check all complete lines.
      for (let i = 0; i < lines.length - 1; i++) {
        const m = lines[i]!.match(/^(\d{3})([ -])/);
        if (m && m[2] === " ") {
          socket.off("data", onData);
          socket.off("error", onErr);
          resolve(Number(m[1]));
          return;
        }
      }
      if (lines.length > 1 && lines[lines.length - 1] === "") {
        // shouldn't happen with \r\n split; keep buffering
      }
    };
    const onErr = (e: Error) => {
      socket.off("data", onData);
      reject(e);
    };
    socket.on("data", onData);
    socket.once("error", onErr);
  });
}

function waitFor(socket: Socket): Promise<void> {
  return readReply(socket).then(() => undefined);
}
