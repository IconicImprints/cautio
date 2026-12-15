"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { moderateUserAction, setUserNoteAction } from "./actions";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/inputs";
import { useToast } from "@/components/ui/Toast";

type Mode = "ban" | "temp_ban" | "unban" | null;

const DURATIONS = [
  { value: "1h", label: "1 hour", ms: 60 * 60 * 1000 },
  { value: "1d", label: "1 day", ms: 24 * 60 * 60 * 1000 },
  { value: "7d", label: "7 days", ms: 7 * 24 * 60 * 60 * 1000 },
  { value: "30d", label: "30 days", ms: 30 * 24 * 60 * 60 * 1000 },
];

export function ModerationManager({
  projectId,
  externalId,
  isBanned,
}: {
  projectId: string;
  externalId: string;
  isBanned: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const [mode, setMode] = useState<Mode>(null);
  const [reason, setReason] = useState("");
  const [duration, setDuration] = useState("7d");
  const [note, setNote] = useState("");
  const [pending, startTransition] = useTransition();
  const banDialogRef = useRef<HTMLDialogElement>(null);

  const needsFields = mode === "ban" || mode === "temp_ban";

  useEffect(() => {
    const el = banDialogRef.current;
    if (!el) return;
    if (needsFields && !el.open) {
      el.showModal();
      setReason("");
    } else if (!needsFields && el.open) {
      el.close();
    }
  }, [needsFields]);

  const closeMode = () => setMode(null);

  const submit = () => {
    if (!mode) return;
    const expiresAt =
      mode === "temp_ban"
        ? new Date(
            Date.now() +
              DURATIONS.find((d) => d.value === duration)!.ms,
          ).toISOString()
        : null;
    startTransition(async () => {
      const r = await moderateUserAction(
        projectId,
        externalId,
        mode,
        reason.trim() || null,
        expiresAt,
      );
      if (r.status === "error") {
        toast(r.message ?? "Action failed.");
      } else {
        toast(mode === "unban" ? "User unbanned." : "Ban recorded.");
        setMode(null);
        setReason("");
        router.refresh();
      }
    });
  };

  const canSubmit =
    !pending &&
    (mode === "unban" || (reason.trim().length >= 1 && reason.trim().length <= 500));

  return (
    <Card title="Moderation">
      <div className="flex flex-wrap gap-2">
        {!isBanned ? (
          <>
            <Button
              size="sm"
              variant="secondary"
              onClick={() => setMode("temp_ban")}
            >
              Temporary ban
            </Button>
            <Button
              size="sm"
              variant="danger"
              onClick={() => setMode("ban")}
            >
              Ban
            </Button>
          </>
        ) : (
          <Button
            size="sm"
            variant="secondary"
            onClick={() => setMode("unban")}
          >
            Unban
          </Button>
        )}
      </div>
      <p className="mt-3 text-[13px] text-muted">
        Cautio records bans. Your app must call the status endpoint to
        enforce them — Cautio cannot block users itself.
      </p>

      <form
        className="mt-4 flex flex-col gap-3 border-t border-line pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          startTransition(async () => {
            const r = await setUserNoteAction(projectId, externalId, note);
            if (r.status === "error") {
              toast(r.message ?? "Could not save the note.");
            } else {
              toast("Note saved.");
              setNote("");
              router.refresh();
            }
          });
        }}
      >
        <Field
          label="Moderation note"
          htmlFor="mod-note"
          hint="Kept in the moderation history for your team."
        >
          <Textarea
            id="mod-note"
            value={note}
            onChange={(e) => setNote(e.target.value)}
            maxLength={500}
            rows={2}
            placeholder="e.g. Confirmed credential stuffing from this account."
          />
        </Field>
        <div>
          <Button
            type="submit"
            variant="secondary"
            size="sm"
            loading={pending}
            disabled={pending || note.trim().length < 1}
          >
            Save note
          </Button>
        </div>
      </form>

      {/* Ban / temp-ban dialog: reason + duration inside one native dialog. */}
      <dialog
        ref={banDialogRef}
        onClose={closeMode}
        onClick={(e) => {
          if (e.target === banDialogRef.current) closeMode();
        }}
        aria-labelledby="ban-dialog-title"
        className="w-full max-w-md rounded-lg border border-line bg-panel p-0 text-fg backdrop:bg-black/60"
      >
        <div className="px-6 py-5">
          <h2 id="ban-dialog-title" className="text-base font-medium text-fg">
            {mode === "ban"
              ? `Ban ${externalId}?`
              : `Temporarily ban ${externalId}?`}
          </h2>
          <p className="mt-2 text-sm text-muted">
            Cautio records this ban. Your app must call the status endpoint
            to enforce it.
          </p>
          <div className="mt-4 flex flex-col gap-3">
            {mode === "temp_ban" && (
              <Field label="Duration" htmlFor="ban-duration">
                <Select
                  id="ban-duration"
                  value={duration}
                  onChange={(e) => setDuration(e.target.value)}
                >
                  {DURATIONS.map((d) => (
                    <option key={d.value} value={d.value}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              </Field>
            )}
            <Field
              label="Reason"
              htmlFor="ban-reason"
              hint="Required. Kept in the audit log and moderation history."
            >
              <Input
                id="ban-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                maxLength={500}
                required
                placeholder="e.g. Repeated credential stuffing"
              />
            </Field>
          </div>
          <div className="mt-6 flex justify-end gap-3">
            <Button variant="secondary" size="sm" onClick={closeMode}>
              Cancel
            </Button>
            <Button
              variant="danger"
              size="sm"
              loading={pending}
              disabled={!canSubmit}
              onClick={submit}
            >
              {mode === "ban" ? "Ban user" : "Temp ban"}
            </Button>
          </div>
        </div>
      </dialog>

      <ConfirmDialog
        open={mode === "unban"}
        onClose={closeMode}
        onConfirm={submit}
        title={`Unban ${externalId}?`}
        description="The user will read as active on the status endpoint."
        confirmLabel="Unban"
        loading={pending}
      />
    </Card>
  );
}
