"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { resendAction } from "@/app/verify-email/actions";
import { idleState } from "@/lib/auth/form-state";

export function VerifyEmailPanel() {
  const [state, formAction, pending] = useActionState(resendAction, idleState);
  const [cooldown, setCooldown] = useState(0);
  const noticeRef = useRef<HTMLDivElement>(null);
  const [seenState, setSeenState] = useState(state);

  // Start the resend cooldown when the action reports success. Adjusting
  // state during render is the React-endorsed alternative to an effect.
  if (state !== seenState) {
    setSeenState(state);
    if (state.status === "success") setCooldown(60);
  }

  useEffect(() => {
    if (state.status === "success") noticeRef.current?.focus();
  }, [state]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="flex flex-col gap-4">
      <form action={formAction}>
        <button
          type="submit"
          disabled={pending || cooldown > 0}
          className="w-full rounded-full border border-line-strong px-4 py-2 text-sm text-fg transition-colors duration-150 hover:border-fg/50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {cooldown > 0 ? `Resend in ${cooldown}s` : "Resend verification email"}
        </button>
      </form>
      {state.status !== "idle" && state.message && (
        <div
          ref={noticeRef}
          role="status"
          tabIndex={-1}
          className="rounded-md border border-line bg-raised px-3 py-2 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent"
        >
          {state.message}
        </div>
      )}
      <p className="text-center text-sm">
        <Link
          href="/signup"
          className="text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Use a different email
        </Link>
      </p>
    </div>
  );
}
