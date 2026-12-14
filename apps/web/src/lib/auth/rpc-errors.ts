// Maps Postgres/RPC error messages raised by public.create_project to
// user-facing strings. Anything unrecognized gets a generic message.
const MESSAGES: Record<string, string> = {
  not_authenticated: "Please sign in to continue.",
  email_not_confirmed: "Please verify your email address first.",
  invalid_project_name: "Project name must be 1-60 characters.",
  invalid_environment:
    "Choose a valid environment: production, staging, or development.",
  project_limit_reached: "Your workspace already has 5 projects.",
  project_name_taken: "A project with that name already exists.",
};

export function friendlyRpcError(message: string | undefined): string {
  if (!message) return "Something went wrong. Please try again.";
  for (const [code, text] of Object.entries(MESSAGES)) {
    if (message.includes(code)) return text;
  }
  return "Something went wrong. Please try again.";
}
