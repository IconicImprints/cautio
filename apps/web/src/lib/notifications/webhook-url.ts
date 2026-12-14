// SSRF guard for outbound webhook URLs. Pure functions, unit-tested.
import { isIP } from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
]);

function isPublicIpv4(ip: string): boolean {
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => Number.isNaN(n) || n < 0 || n > 255)) return false;
  const a = p[0] ?? 0;
  const b = p[1] ?? 0;
  if (a === 0 || a === 10 || a === 127) return false;
  if (a === 169 && b === 254) return false; // link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return false;
  if (a === 192 && b === 168) return false;
  if (a === 100 && b >= 64 && b <= 127) return false; // CGNAT
  if (a === 192 && b === 0) return false; // 192.0.0.0/24 + 192.0.2.0/24 docs
  if (a === 198 && (b === 18 || b === 19)) return false; // benchmarking
  if (a === 198 && b === 51) return false; // 198.51.100.0/24 docs
  if (a === 203 && b === 0) return false; // 203.0.113.0/24 docs
  if (a >= 224) return false; // multicast + reserved
  return true;
}

function isPublicIpv6(ip: string): boolean {
  const lower = ip.toLowerCase();
  if (lower === "::1" || lower === "::") return false;
  if (lower.startsWith("fc") || lower.startsWith("fd")) return false; // ULA
  if (/^fe[89ab]/.test(lower)) return false; // link-local
  if (lower.startsWith("::ffff:")) {
    const v4 = lower.slice(7);
    return isIP(v4) === 4 ? isPublicIpv4(v4) : false;
  }
  // Documentation range 2001:db8::/32
  if (lower.startsWith("2001:db8")) return false;
  return true;
}

export function isPublicIp(ip: string): boolean {
  const v = isIP(ip);
  if (v === 4) return isPublicIpv4(ip);
  if (v === 6) return isPublicIpv6(ip);
  return false;
}

// Syntactic check (no DNS): scheme, no credentials, hostname not obviously
// internal. DNS resolution check happens at delivery time.
export function isAllowedWebhookUrl(raw: string): boolean {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return false;
  }
  if (u.protocol !== "https:" && u.protocol !== "http:") return false;
  if (u.username || u.password) return false;
  const host = u.hostname.toLowerCase();
  if (!host || host.length > 253) return false;
  if (BLOCKED_HOSTNAMES.has(host) || host.endsWith(".internal") || host.endsWith(".local")) {
    return false;
  }
  if (isIP(host)) return isPublicIp(host);
  // Bare single-label hostnames are internal by definition.
  if (!host.includes(".")) return false;
  return true;
}
