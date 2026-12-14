import { methodNotAllowed } from "@/lib/api/errors";

export function GET() {
  return Response.json(
    { status: "ok" },
    {
      status: 200,
      headers: { "Cache-Control": "no-store" },
    },
  );
}

const notAllowed = () => methodNotAllowed("GET");

export {
  notAllowed as POST,
  notAllowed as PUT,
  notAllowed as PATCH,
  notAllowed as DELETE,
  notAllowed as OPTIONS,
};
