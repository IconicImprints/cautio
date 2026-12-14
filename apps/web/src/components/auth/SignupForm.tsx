"use client";

import { useActionState, useEffect, useRef } from "react";
import { signupAction } from "@/app/signup/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";
import { PasswordInput } from "@/components/auth/PasswordInput";

export function SignupForm() {
  const [state, formAction, pending] = useActionState(
    signupAction,
    idleState,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
  }, [state]);

  const fe = state.fieldErrors ?? {};

  return (
    <form action={formAction} className="flex flex-col gap-4" noValidate>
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
      <Input
        id="email"
        name="email"
        type="email"
        label="Email"
        autoComplete="email"
        required
        error={fe.email}
      />
      <PasswordInput
        id="password"
        name="password"
        label="Password"
        hint="At least 10 characters with a letter and a digit."
        autoComplete="new-password"
        required
        error={fe.password}
      />
      <PasswordInput
        id="confirmPassword"
        name="confirmPassword"
        label="Confirm password"
        autoComplete="new-password"
        required
        error={fe.confirmPassword}
      />
      <Button type="submit" loading={pending} aria-busy={pending}>
        Create account
      </Button>
    </form>
  );
}
