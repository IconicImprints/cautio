import "server-only";

import { z } from "zod";
import { apiError, methodNotAllowed } from "@/lib/api/errors";
import { authenticateApiKey } from "@/lib/api/key-auth";
import { syncAppUser } from "@/lib/api/users";
import { IngestRpcError } from "@/lib/api/events";

const syncSchema = z.object({
  external_id: z.string().trim().min(1).max(200),
  email: z.string().trim().min(3).max(320).optional(),
});

function mapRpcError(e: unknown): Response {
  if (e instanceof IngestRpcError) {
    const msg = e.message;
    if (msg.includes("insufficient_scope")) {
      return apiError(403, "insufficient_scope", "API key lacks the ingest scope.");
    }
    if (msg.includes("invalid_external_id") || msg.includes("invalid_email")) {
      return apiError(400, "bad_request", "Invalid user payload.");
    }
  }
  return apiError(500, "internal_error", "User sync failed.");
}

export async function POST(request: Request) {
  const auth = await authenticateApiKey(request, "users");
  if (auth instanceof Response) return auth;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError(400, "bad_request", "Request body must be JSON.");
  }
  const parsed = syncSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(400, "bad_request", "Invalid user payload.");
  }

  let result;
  try {
    result = await syncAppUser(
      auth.prefix,
      auth.secret,
      parsed.data.external_id,
      parsed.data.email ?? null,
    );
  } catch (e) {
    return mapRpcError(e);
  }
  if (result.unauthorized || !result.status) {
    return apiError(401, "unauthorized", "Invalid API key.");
  }

  return Response.json(result.status, {
    status: 200,
    headers: { "Cache-Control": "no-store" },
  });
}

const notAllowed = () => methodNotAllowed("POST");

export {
  notAllowed as GET,
  notAllowed as PUT,
  notAllowed as PATCH,
  notAllowed as DELETE,
  notAllowed as OPTIONS,
};
