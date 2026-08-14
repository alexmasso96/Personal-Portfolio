import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { verifySessionToken, SESSION_COOKIE } from "@/lib/auth";

// First gate in front of the admin. Every admin route also checks for itself
// (see requireAdmin in lib/auth.ts) — this runs before rendering and keeps
// unauthenticated requests from reaching page code at all, but it is not the
// only thing standing there. A matcher change must not be able to silently
// unlock the panel.

export function proxy(request: NextRequest) {
  // Where the admin is switched off the routes 404 on their own, and this
  // container has no business consulting credentials.
  if (process.env.ADMIN_ENABLED !== "true") return NextResponse.next();

  const { pathname } = request.nextUrl;

  // Logging in is what you do when you have no session.
  if (pathname === "/api/admin/login") return NextResponse.next();

  if (verifySessionToken(request.cookies.get(SESSION_COOKIE)?.value)) {
    return NextResponse.next();
  }

  // The page renders its own login form; the API must not, or a fetch from a
  // logged-out tab would get HTML where it expects JSON.
  if (pathname.startsWith("/api/admin")) {
    return Response.json({ error: "Authentication required" }, { status: 401 });
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/admin/:path*", "/admin", "/api/admin/:path*"],
};
