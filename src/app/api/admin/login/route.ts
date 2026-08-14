import { cookies } from "next/headers";
import { adminEnabled } from "@/lib/settings";
import { log } from "@/lib/log";
import {
  SESSION_COOKIE,
  clearLoginFailures,
  getAuthState,
  issueSessionToken,
  loginBlocked,
  recordLoginFailure,
  sessionCookieOptions,
  verifyPassword,
} from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "local"
  );
}

// Whether to mark the session cookie Secure. The documented deployment puts a
// reverse proxy or tunnel in front, which terminates TLS and forwards plain
// http — so reading request.url alone would drop the flag on exactly the
// setups that need it. The forwarded protocol comes from that proxy, which the
// operator put there; where there is none, fall back to how we were reached.
function isSecureRequest(request: Request): boolean {
  const forwarded = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    .trim()
    .toLowerCase();
  if (forwarded) return forwarded === "https";
  return new URL(request.url).protocol === "https:";
}

export async function POST(request: Request) {
  if (!adminEnabled()) return new Response("Not found", { status: 404 });

  const ip = clientIp(request);
  if (loginBlocked(ip)) {
    return Response.json(
      { error: "Too many attempts. Try again later." },
      { status: 429 }
    );
  }

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const password = typeof body.password === "string" ? body.password : "";
  if (!password || !verifyPassword(password, getAuthState().passwordHash)) {
    recordLoginFailure(ip);
    log.warn(`admin login failed from ${ip}`);
    // One message for both wrong-password and empty: nothing to enumerate.
    return Response.json({ error: "Incorrect password." }, { status: 401 });
  }

  clearLoginFailures(ip);
  const { value, maxAge } = issueSessionToken();
  const store = await cookies();
  store.set(
    SESSION_COOKIE,
    value,
    sessionCookieOptions(isSecureRequest(request), maxAge)
  );
  log.info(`admin login succeeded from ${ip}`);
  return Response.json({ ok: true });
}

export async function DELETE() {
  const store = await cookies();
  store.delete(SESSION_COOKIE);
  return Response.json({ ok: true });
}
