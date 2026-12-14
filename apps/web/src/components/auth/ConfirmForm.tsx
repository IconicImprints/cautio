"use client";

import { useActionState, useEffect, useRef } from "react";
import { confirmAction } from "@/app/auth/confirm/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";

/**
 * GET renders this form but never consumes the token — email scanners
 * prefetch links. The token is only consumed by the POST server action.
 */
export function ConfirmForm({
  tokenHash,
  type,
  next,
}: {
  tokenHash: string;
  type: string;
  next: string;
}) {
  const [state, formAction, pending] = useActionState(
    confirmAction,
    idleState,
  );
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
  }, [state]);

  return (
    <form action={formAction} className="flex flex-col gap-4">
      <input type="hidden" name="token_hash" value={tokenHash} />
      <input type="hidden" name="type" value={type} />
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
      <Button type="submit" loading={pending} aria-busy={pending}>
        Confirm
      </Button>
    </form>
  );
}
