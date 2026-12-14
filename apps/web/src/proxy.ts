import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";
import { publicEnv } from "./lib/env.public";
import { sanitizeNext } from "./lib/auth/safe-redirect";

const PROTECTED_PREFIXES = ["/app", "/onboarding"];
const REDIRECT_IF_AUTHED = ["/login", "/signup", "/forgot-password"];

function isPath(pathname: string, prefixes: string[]): boolean {
  return prefixes.some(
    (p) => pathname === p || pathname.startsWith(`${p}/`),
  );
}

// Gate for the /design showcase: real 404 before the page renders.
// notFound() inside a cacheComponents page returns 200 (Next.js bug), so the
// status decision must happen here, before streaming starts.
function designGate(): NextResponse | null {
  const enabled =
    process.env.NODE_ENV !== "production" ||
    process.env.DESIGN_PAGE_ENABLED === "true";
  if (!enabled) {
    return new NextResponse("Not Found", {
      status: 404,
      headers: { "Content-Type": "text/plain; charset=utf-8" },
    });
  }
  return null;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname === "/design" || pathname.startsWith("/design/")) {
    return designGate() ?? NextResponse.next();
  }

  const { NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY } =
    publicEnv();

  // Refresh the session and validate the user. Cookie writes are collected
  // and applied to whichever response we return.
  const pendingCookies: {
    name: string;
    value: string;
    options?: Record<string, unknown>;
  }[] = [];
  const supabase = createServerClient(
    NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    {
      cookieOptions: { secure: process.env.NODE_ENV === "production" },
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          for (const c of cookiesToSet) {
            pendingCookies.push(c);
            request.cookies.set(c.name, c.value);
          }
        },
      },
    },
  );
  const {
    data: { user },
  } = await supabase.auth.getUser();

  const applyCookies = (res: NextResponse) => {
    for (const c of pendingCookies) {
      res.cookies.set(c.name, c.value, c.options as never);
    }
    return res;
  };

  const redirect = (url: URL) => applyCookies(NextResponse.redirect(url));
  const authed = user !== null;

  if (isPath(pathname, PROTECTED_PREFIXES) && !authed) {
    const next = sanitizeNext(`${pathname}${request.nextUrl.search}`);
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = `?next=${encodeURIComponent(next)}`;
    return redirect(url);
  }

  if (isPath(pathname, REDIRECT_IF_AUTHED) && authed) {
    const url = request.nextUrl.clone();
    url.pathname = "/app";
    url.search = "";
    return redirect(url);
  }

  if (pathname === "/reset-password" && !authed) {
    const url = request.nextUrl.clone();
    url.pathname = "/forgot-password";
    url.search = "";
    return redirect(url);
  }

  const response = applyCookies(NextResponse.next({ request }));
  // Authenticated and auth surfaces are never cached or indexed. /auth/*
  // links carry one-time tokens, so they must not leak via Referer.
  response.headers.set("Cache-Control", "private, no-store");
  response.headers.set("X-Robots-Tag", "noindex");
  if (pathname.startsWith("/auth/")) {
    response.headers.set("Referrer-Policy", "no-referrer");
  }
  return response;
}

export const config = {
  matcher: [
    "/design",
    "/app/:path*",
    "/onboarding",
    "/login",
    "/signup",
    "/forgot-password",
    "/reset-password",
    "/verify-email",
    "/auth/:path*",
  ],
};
