import "server-only";

import { cookies } from "next/headers";

const COOKIE = "cautio_pending_email";
const MAX_AGE = 15 * 60; // 15 minutes

export async function setPendingEmail(email: string): Promise<void> {
  const store = await cookies();
  store.set(COOKIE, email, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: MAX_AGE,
  });
}

export async function getPendingEmail(): Promise<string | null> {
  const store = await cookies();
  const value = store.get(COOKIE)?.value;
  return value ?? null;
}

export async function clearPendingEmail(): Promise<void> {
  const store = await cookies();
  store.delete(COOKIE);
}

/** j***@example.com — never exposes the full local part. */
export function maskEmail(email: string): string {
  const at = email.lastIndexOf("@");
  if (at <= 0) return "***";
  const local = email.slice(0, at);
  const domain = email.slice(at + 1);
  const first = local[0] ?? "*";
  return `${first}***@${domain}`;
}
