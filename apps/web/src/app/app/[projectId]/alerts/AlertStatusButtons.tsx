"use client";

import { useTransition } from "react";
import { setAlertStatusAction } from "./actions";
import type { AlertStatus } from "@/lib/api/alerts";
import { Button } from "@/components/ui/Button";

export function AlertStatusButtons({
  alertId,
  projectId,
  status,
}: {
  alertId: string;
  projectId: string;
  status: AlertStatus;
}) {
  const [pending, start] = useTransition();
  const run = (next: AlertStatus) =>
    start(async () => {
      await setAlertStatusAction(alertId, projectId, next);
    });

  return (
    <span className="inline-flex flex-wrap gap-2">
      {status === "open" && (
        <Button
          variant="secondary"
          size="sm"
          loading={pending}
          onClick={() => run("acknowledged")}
        >
          Acknowledge
        </Button>
      )}
      {status !== "resolved" && (
        <Button
          variant="secondary"
          size="sm"
          loading={pending}
          onClick={() => run("resolved")}
        >
          Resolve
        </Button>
      )}
      {status !== "open" && (
        <Button variant="ghost" size="sm" loading={pending} onClick={() => run("open")}>
          Reopen
        </Button>
      )}
    </span>
  );
}
