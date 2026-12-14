"use server";

import { revalidatePath } from "next/cache";
import { setAlertStatus, type AlertStatus } from "@/lib/api/alerts";
import { requireUser } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/auth/schemas";

export async function setAlertStatusAction(
  alertId: string,
  projectId: string,
  status: AlertStatus,
): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (
    !uuidSchema.safeParse(alertId).success ||
    !uuidSchema.safeParse(projectId).success ||
    !["open", "acknowledged", "resolved"].includes(status)
  ) {
    return { status: "error", message: "Invalid request." };
  }
  try {
    await setAlertStatus(alertId, status);
    revalidatePath(`/app/${projectId}/alerts`);
    revalidatePath(`/app/${projectId}/alerts/${alertId}`);
    return { status: "success" };
  } catch {
    return { status: "error", message: "Could not update the alert." };
  }
}
