"use client";

import { signOutAction } from "@/lib/auth/sign-out";

export function SignOutButton() {
  return (
    <form action={signOutAction}>
      <button
        type="submit"
        className="rounded-md px-3 py-1.5 text-sm text-muted transition-colors hover:bg-raised hover:text-fg"
      >
        Sign out
      </button>
    </form>
  );
}
