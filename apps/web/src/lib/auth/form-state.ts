/** Shared state shape for auth server actions used with useActionState. */
export interface FormState {
  status: "idle" | "error" | "success";
  /** Form-level message (role="alert"). */
  message?: string;
  fieldErrors?: Record<string, string>;
}

export const idleState: FormState = { status: "idle" };

export function fieldErrorsFromZod(
  issues: { path: PropertyKey[]; message: string }[],
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of issues) {
    const key = String(issue.path[0] ?? "");
    if (key && !out[key]) out[key] = issue.message;
  }
  return out;
}
