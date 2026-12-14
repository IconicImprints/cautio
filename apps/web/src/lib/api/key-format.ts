// API key format helpers. Keys are generated inside Postgres
// (public.create_api_key) as `cau_` + 43 base64url chars (256 bits of
// entropy). The first 12 chars are the public prefix used for lookup;
// the remainder is the secret verified against the stored bcrypt hash.

export const API_KEY_PREFIX_LENGTH = 12;
export const API_KEY_PATTERN = /^cau_[A-Za-z0-9_-]{43}$/;

export interface ParsedApiKey {
  /** First 12 chars — safe to log and store. */
  prefix: string;
  /** The full key, used as the bcrypt input. Never log or store. */
  secret: string;
}

export function parseApiKey(raw: string | null | undefined): ParsedApiKey | null {
  if (!raw) return null;
  const key = raw.trim();
  if (!API_KEY_PATTERN.test(key)) return null;
  return { prefix: key.slice(0, API_KEY_PREFIX_LENGTH), secret: key };
}
