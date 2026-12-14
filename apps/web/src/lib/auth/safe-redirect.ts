const FALLBACK = "/app";
const ALLOWED_PREFIXES = ["/app", "/onboarding", "/reset-password"];
const MAX_LENGTH = 200;

// Reject anything that could escape the origin or the allowlist, including
// encoded variants. Control characters are rejected outright.
const CONTROL_CHARS = /[\u0000-\u001f\u007f]/;

export function sanitizeNext(next: string | null | undefined): string {
  if (!next || next.length > MAX_LENGTH) return FALLBACK;
  if (CONTROL_CHARS.test(next)) return FALLBACK;

  let decoded = next;
  // Decode repeatedly to catch double-encoding; bail if it stops changing.
  for (let i = 0; i < 3; i++) {
    try {
      const d = decodeURIComponent(decoded);
      if (d === decoded) break;
      decoded = d;
    } catch {
      return FALLBACK;
    }
  }
  if (CONTROL_CHARS.test(decoded)) return FALLBACK;

  // Must be a same-origin relative path.
  if (!decoded.startsWith("/")) return FALLBACK;
  if (decoded.startsWith("//")) return FALLBACK;
  if (decoded.includes("\\")) return FALLBACK;
  if (decoded.includes("://") || decoded.startsWith("javascript:")) {
    return FALLBACK;
  }
  // No scheme at all: reject things like "https:evil.com" reaching here via
  // unusual encodings by requiring a clean path character set up to query.
  if (!/^\/[\w\-./~%?&=+#]*$/.test(decoded)) return FALLBACK;

  const path = decoded.split(/[?#]/, 1)[0] ?? "";
  const allowed = ALLOWED_PREFIXES.some(
    (p) => path === p || path.startsWith(`${p}/`),
  );
  return allowed ? decoded : FALLBACK;
}
