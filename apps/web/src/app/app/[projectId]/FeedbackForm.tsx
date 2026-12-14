"use client";

import { useActionState, useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import { submitFeedbackAction } from "./actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { Select, Textarea } from "@/components/ui/inputs";

export function FeedbackForm({ projectId }: { projectId: string }) {
  const [state, formAction, pending] = useActionState(
    submitFeedbackAction,
    idleState,
  );
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const alertRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (state.status === "error") alertRef.current?.focus();
  }, [state]);

  if (state.status === "success") {
    return <p className="text-sm text-ok">{state.message}</p>;
  }

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        Send feedback
      </Button>
    );
  }

  return (
    <form action={formAction} className="flex flex-col gap-3" noValidate>
      <input type="hidden" name="project_id" value={projectId} />
      <input type="hidden" name="page" value={pathname} />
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
      <Select id="kind" name="kind" label="What's this about?" defaultValue="bug">
        <option value="bug">Bug</option>
        <option value="false_positive">False positive alert</option>
        <option value="integration">Integration difficulty</option>
        <option value="feature">Missing feature</option>
        <option value="other">Other</option>
      </Select>
      <Textarea
        id="message"
        name="message"
        label="Details"
        hint="No secrets, API keys or personal data please."
        required
        maxLength={4000}
        rows={3}
        error={state.fieldErrors?.message}
      />
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={pending}>
          {pending ? "Sending…" : "Submit"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Cancel
        </Button>
      </div>
    </form>
  );
}
