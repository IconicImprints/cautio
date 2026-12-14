"use server";

import { revalidatePath } from "next/cache";
import {
  createDetectionRule,
  deleteDetectionRule,
  ruleInputSchema,
  updateDetectionRule,
} from "@/lib/api/rules";
import { requireUser } from "@/lib/auth/session";
import { uuidSchema } from "@/lib/auth/schemas";
import {
  fieldErrorsFromZod,
  type FormState,
} from "@/lib/auth/form-state";

function parseConfig(raw: FormDataEntryValue | null): unknown {
  if (typeof raw !== "string" || !raw.trim()) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return { __invalid: true };
  }
}

function ruleFromForm(formData: FormData) {
  return ruleInputSchema.safeParse({
    name: formData.get("name"),
    type: formData.get("type"),
    config: parseConfig(formData.get("config")),
    enabled: formData.get("enabled") === "on" || formData.get("enabled") === "true",
  });
}

function rpcError(e: unknown): string {
  const msg = e instanceof Error ? e.message : "";
  if (msg.includes("invalid_rule")) return "Invalid rule: check name, type and config.";
  if (msg.includes("not_org_member")) return "You do not have access to this project.";
  if (msg.includes("project_not_found") || msg.includes("rule_not_found"))
    return "Not found.";
  return "Something went wrong. Please try again.";
}

export async function saveRuleAction(
  _prev: FormState,
  formData: FormData,
): Promise<FormState> {
  await requireUser();
  const ruleId = formData.get("rule_id");
  const projectId = String(formData.get("project_id") ?? "");
  if (!uuidSchema.safeParse(projectId).success) {
    return { status: "error", message: "Invalid project." };
  }

  const parsed = ruleFromForm(formData);
  if (!parsed.success || (parsed.data.config as { __invalid?: boolean }).__invalid) {
    return {
      status: "error",
      message:
        (parsed.data?.config as { __invalid?: boolean } | undefined)?.__invalid === true
          ? "Config must be valid JSON."
          : "Please fix the highlighted fields.",
      fieldErrors: parsed.success
        ? { config: "Config must be valid JSON." }
        : fieldErrorsFromZod(parsed.error.issues),
    };
  }

  try {
    if (typeof ruleId === "string" && uuidSchema.safeParse(ruleId).success) {
      await updateDetectionRule(ruleId, parsed.data);
    } else {
      await createDetectionRule(projectId, parsed.data);
    }
    revalidatePath(`/app/${projectId}/rules`);
    return { status: "success", message: "Rule saved." };
  } catch (e) {
    return { status: "error", message: rpcError(e) };
  }
}

export async function deleteRuleAction(
  ruleId: string,
  projectId: string,
): Promise<{ status: "error" | "success"; message?: string }> {
  await requireUser();
  if (
    !uuidSchema.safeParse(ruleId).success ||
    !uuidSchema.safeParse(projectId).success
  ) {
    return { status: "error", message: "Invalid request." };
  }
  try {
    await deleteDetectionRule(ruleId);
    revalidatePath(`/app/${projectId}/rules`);
    return { status: "success" };
  } catch (e) {
    return { status: "error", message: rpcError(e) };
  }
}
