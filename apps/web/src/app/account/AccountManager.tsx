"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { deleteMyAccountAction } from "./actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Field, Input } from "@/components/ui/inputs";

export function AccountManager({ email }: { email: string }) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const el = dialogRef.current;
    if (!el) return;
    if (confirmOpen && !el.open) {
      el.showModal();
      setTyped("");
      setError(null);
    } else if (!confirmOpen && el.open) {
      el.close();
    }
  }, [confirmOpen]);

  return (
    <Card>
      <h2 className="text-base font-medium text-critical">Danger zone</h2>
      <p className="mt-1 text-sm text-muted">
        Permanently deletes your account, all projects you solely own, and
        every event, key, rule, alert and webhook inside them. This cannot be
        undone.
      </p>
      <div className="mt-4">
        <Button variant="danger" onClick={() => setConfirmOpen(true)}>
          Delete my account
        </Button>
      </div>

      <dialog
        ref={dialogRef}
        onClose={() => setConfirmOpen(false)}
        onClick={(e) => {
          if (e.target === dialogRef.current) setConfirmOpen(false);
        }}
        aria-labelledby="delete-account-title"
        className="w-full max-w-md rounded-lg border border-line bg-panel p-0 text-fg backdrop:bg-black/60"
      >
        <div className="px-6 py-5">
          <h2 id="delete-account-title" className="text-base font-medium text-fg">
            Delete your account?
          </h2>
          <p className="mt-2 text-sm text-muted">
            This permanently deletes your account and every project you
            solely own. Type{" "}
            <span className="font-mono text-fg">{email}</span> to confirm.
          </p>
          <div className="mt-4">
            <Field label={`Type "${email}"`} htmlFor="delete-account-confirm">
              <Input
                id="delete-account-confirm"
                value={typed}
                onChange={(e) => setTyped(e.target.value)}
                autoComplete="off"
              />
            </Field>
          </div>
          {error && (
            <p className="mt-2 text-sm text-critical" role="alert">
              {error}
            </p>
          )}
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="secondary" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={busy}
              disabled={typed !== email || busy}
              onClick={() => {
                setError(null);
                startTransition(async () => {
                  const r = await deleteMyAccountAction();
                  if (r.status === "error") {
                    setError(r.message ?? "Could not delete the account.");
                  }
                  // success redirects away
                });
              }}
            >
              Delete account
            </Button>
          </div>
        </div>
      </dialog>
    </Card>
  );
}
