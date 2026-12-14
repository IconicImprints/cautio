"use client";

import { useActionState, useEffect, useRef } from "react";
import { forgotPasswordAction } from "@/app/forgot-password/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/inputs";

export function ForgotPasswordForm() {
  const [state, formAction, pending] = useActionState(
    forgotPasswordAction,
    idleState,
  );
  const alertRef = useRef<HTMLDivElement>(null);
  const noticeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
    if (state.status === "success") noticeRef.current?.focus();
  }, [state]);

  if (state.status === "success") {
    return (
      <div
        ref={noticeRef}
        role="status"
        tabIndex={-1}
        className="rounded-md border border-line bg-raised px-3 py-3 text-sm text-muted focus-visible:outline-2 focus-visible:outline-accent"
      >
        {state.message}
      </div>
    );
  }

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
        error={state.fieldErrors?.email}
      />
      <Button type="submit" loading={pending} aria-busy={pending}>
        Send reset link
      </Button>
    </form>
  );
}
