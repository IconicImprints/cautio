import "server-only";

import { apiError, methodNotAllowed } from "@/lib/api/errors";
import { authenticateApiKey } from "@/lib/api/key-auth";
import { getUserStatus } from "@/lib/api/users";
import { IngestRpcError } from "@/lib/api/events";

function mapRpcError(e: unknown): Response {
  if (e instanceof IngestRpcError) {
    const msg = e.message;
    if (msg.includes("insufficient_scope")) {
      return apiError(403, "insufficient_scope", "API key lacks the ingest scope.");
    }
    if (msg.includes("invalid_external_id")) {
      return apiError(400, "bad_request", "Invalid user id.");
    }
  }
  return apiError(500, "internal_error", "Status lookup failed.");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ externalId: string }> },
) {
  // Enforcement checks are high-frequency by design: dedicated bucket at
  // 600/min per key + 3000/min per prefix, separate from users/sync.
  const auth = await authenticateApiKey(request, "users-status", {
    keyLimit: 600,
    prefixLimit: 3000,
  });
  if (auth instanceof Response) return auth;

  const { externalId } = await params;
  if (externalId.length < 1 || externalId.length > 200) {
    return apiError(400, "bad_request", "Invalid user id.");
  }

  let result;
  try {
    result = await getUserStatus(auth.prefix, auth.secret, externalId);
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

const notAllowed = () => methodNotAllowed("GET");

export {
  notAllowed as POST,
  notAllowed as PUT,
  notAllowed as PATCH,
  notAllowed as DELETE,
  notAllowed as OPTIONS,
};
