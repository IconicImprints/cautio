"use client";

import { useActionState, useEffect, useRef } from "react";
import { createProjectAction } from "@/app/onboarding/actions";
import { idleState } from "@/lib/auth/form-state";
import { Button } from "@/components/ui/Button";
import { Input, Select } from "@/components/ui/inputs";

export function OnboardingForm() {
  const [state, formAction, pending] = useActionState(
    createProjectAction,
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
      <Input
        id="name"
        name="name"
        label="Project name"
        hint="1-60 characters."
        autoComplete="off"
        required
        maxLength={60}
        error={state.fieldErrors?.name}
      />
      <Select
        id="environment"
        name="environment"
        label="Environment"
        defaultValue="development"
        error={state.fieldErrors?.environment}
      >
        <option value="development">Development</option>
        <option value="staging">Staging</option>
        <option value="production">Production</option>
      </Select>
      <Button type="submit" loading={pending} aria-busy={pending}>
        Create project
      </Button>
    </form>
  );
}
