"use client";

import { useActionState, useEffect, useRef, useState, useTransition } from "react";
import { deleteProjectAction, renameProjectAction } from "./actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/inputs";
import { useToast } from "@/components/ui/Toast";
import type { FormState } from "@/lib/auth/form-state";
import { idleState } from "@/lib/auth/form-state";

function fmtDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export function SettingsManager({
  projectId,
  name,
  environment,
  createdAt,
}: {
  projectId: string;
  name: string;
  environment: string;
  createdAt: string;
}) {
  const toast = useToast();
  const [renameState, renameAction, renamePending] = useActionState<
    FormState,
    FormData
  >((prev, fd) => renameProjectAction(projectId, prev, fd), idleState);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (confirmOpen && !el.open) {
      el.showModal();
      setTyped("");
    } else if (!confirmOpen && el.open) {
      el.close();
    }
  }, [confirmOpen]);

  return (
    <div className="space-y-8">
      <Card>
        <h2 className="text-base font-medium text-fg">Project</h2>
        <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
          <div>
            <dt className="text-muted">Environment</dt>
            <dd className="text-fg">{environment}</dd>
          </div>
          <div>
            <dt className="text-muted">Created</dt>
            <dd className="text-fg">{fmtDate(createdAt)}</dd>
          </div>
        </dl>
        <form action={renameAction} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Field label="Project name" htmlFor="project-name">
              <Input
                id="project-name"
                name="name"
                defaultValue={name}
                maxLength={60}
                required
              />
            </Field>
          </div>
          <Button type="submit" loading={renamePending} disabled={renamePending}>
            Rename
          </Button>
        </form>
        {renameState.status === "success" && (
          <p className="mt-2 text-sm text-success">{renameState.message}</p>
        )}
        {renameState.status === "error" && (
          <p className="mt-2 text-sm text-critical" role="alert">
            {renameState.message}
          </p>
        )}
      </Card>

      <Card>
        <h2 className="text-base font-medium text-critical">Danger zone</h2>
        <p className="mt-1 text-sm text-muted">
          Deleting this project permanently removes its events, API keys,
          detection rules, webhooks, alerts and notification history. This
          cannot be undone.
        </p>
        <div className="mt-4">
          <Button variant="danger" onClick={() => setConfirmOpen(true)}>
            Delete project
          </Button>
        </div>
      </Card>

      <dialog
        ref={dialogRef}
        onClose={() => setConfirmOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setConfirmOpen(false);
        }}
        aria-labelledby="delete-project-title"
        className="w-full max-w-md rounded-lg border border-line bg-panel p-0 text-fg backdrop:bg-black/60"
      >
        <div className="px-6 py-5">
          <h2 id="delete-project-title" className="text-base font-medium text-fg">
            Delete {name}?
          </h2>
          <p className="mt-2 text-sm text-muted">
            This permanently deletes the project and everything in it. Type{" "}
            <span className="font-mono text-fg">{name}</span> to confirm.
          </p>
          <div className="mt-4">
            <Field label={`Type "${name}"`} htmlFor="delete-confirm">
              <Input
                id="delete-confirm"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
              />
            </Field>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busy}
              disabled={typed !== name || busy}
              onClick={() => {
                startTransition(async () => {
                  const r = await deleteProjectAction(projectId);
                  if (r.status === "error") {
                    toast(r.message ?? "Could not delete the project.");
                    setConfirmOpen(false);
                  }
                  // success redirects to /app
                });
              }}
            >
              Delete project
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}
