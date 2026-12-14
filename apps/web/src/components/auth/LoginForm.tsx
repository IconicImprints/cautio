"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { loginAction } from "@/app/login/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { PasswordInput } from "@/components/auth/PasswordInput";

export function LoginForm({ next }: { next: string }) {
  const [state, formAction, pending] = useActionState(
    loginAction,
    idleState,
  );
  const [cooldown, setCooldown] = useState(0);
  const alertRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  const isResend = state.status === "success";
  const [seenState, setSeenState] = useState(state);

  // Start the resend cooldown when the action reports success.
  if (state !== seenState) {
    setSeenState(state);
    if (state.status === "success") setCooldown(60);
  }

  useEffect(() => {
    if (isResend) noticeRef.current?.focus();
    else if (state.status === "error") alertRef.current?.focus();
  }, [state, isResend]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setInterval(() => setCooldown((c) => Math.max(0, c - 1)), 1000);
    return () => clearInterval(t);
  }, [cooldown > 0]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
      <input type="hidden" name="next" value={next} />
      {state.status === "error" && state.message && (
        <div
          ref={alertRef}
          role="alert"
          tabIndex={-1}
          className="rounded-md border border-crit/30 bg-crit/5 px-3 py-2 text-sm text-crit focus-visible:outline-2 focus-visible:outline-accent"
        >
          {state.message}
        </div>
      )}
      {isResend && state.message && (
        <div
          ref={noticeRef}
          role="status"
          tabIndex={-1}
          className="rounded-md border border-line bg-raised px-3 py-2 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent"
        >
          {state.message}
        </div>
      )}
      <Input
        id="email"
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        required
        error={state.fieldErrors?.email}
      />
      <PasswordInput
        id="password"
        name="password"
        label="Password"
        autoComplete="current-password"
        required
        error={state.fieldErrors?.password}
      />
      <Button type="submit" loading={pending && !isResend} aria-busy={pending}>
        Sign in
      </Button>
      <button
        type="submit"
        name="intent"
        value="resend"
        disabled={pending || cooldown > 0}
        className="self-center text-sm text-muted underline-offset-4 hover:text-fg hover:underline disabled:opacity-50"
      >
        {cooldown > 0
          ? `Resend verification in ${cooldown}s`
          : "Didn't get a verification email? Resend"}
      </button>
      <p className="text-center text-sm">
        <Link
          href="/forgot-password"
          className="text-muted underline-offset-4 hover:text-fg hover:underline"
        >
          Forgot your password?
        </Link>
      </p>
    </form>
  );
}
