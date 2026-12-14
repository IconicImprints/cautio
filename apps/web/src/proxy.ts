import { NextResponse, type NextRequest } from "next/server";

// Gate for the /design showcase: real 404 before the page renders.
// notFound() inside a cacheComponents page returns 200 (Next.js bug), so the
// status decision must happen here, before streaming starts.
export function proxy(request: NextRequest) {
  const enabled =
    process.env.NODE_ENV !== "production" ||
    process.env.DESIGN_PAGE_ENABLED === "true";
  if (!enabled) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return NextResponse.next();
}

export const config = {
  matcher: "/design",
};
