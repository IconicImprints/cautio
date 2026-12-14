"use client";

import { useActionState, useEffect, useRef } from "react";
import { resetPasswordAction } from "@/app/reset-password/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { PasswordInput } from "@/components/auth/PasswordInput";

export function ResetPasswordForm() {
  const [state, formAction, pending] = useActionState(
    resetPasswordAction,
    idleState,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
  }, [state]);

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
      <PasswordInput
        id="password"
        name="password"
        label="New password"
        hint="At least 10 characters with a letter and a digit."
        autoComplete="new-password"
        required
        error={state.fieldErrors?.password}
      />
      <PasswordInput
        id="confirmPassword"
        name="confirmPassword"
        label="Confirm new password"
        autoComplete="new-password"
        required
        error={state.fieldErrors?.confirmPassword}
      />
      <Button type="submit" loading={pending} aria-busy={pending}>
        Update password
      </Button>
    </form>
  );
}
