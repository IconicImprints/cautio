export type ApiErrorCode =
  | "bad_request"
  | "unauthorized"
  | "forbidden"
  | "not_found"
  | "method_not_allowed"
  | "rate_limited"
  | "insufficient_scope"
  | "payload_too_large"
  | "internal_error";

export function apiError(
  status: number,
  code: ApiErrorCode,
  message: string,
): Response {
  return Response.json({ error: { code, message } }, { status });
}

export function methodNotAllowed(allow: string): Response {
  const res = apiError(
    405,
    "method_not_allowed",
    `Method not allowed. Allowed: ${allow}.`,
  );
  res.headers.set("Allow", allow);
  return res;
}
