import fs from "fs";
import path from "path";
import crypto from "crypto";
import { cookies } from "next/headers";
import { log } from "./log";
import { adminEnabled } from "./settings";

// Admin authentication.
//
// The admin holds every credential the deployment has — API tokens, the SMTP
// password — so it must never be protected by network position alone. Whoever
// can open the page must present a password, whichever way the deployment is
// wired up.
//
// scrypt and HMAC come from Node's own crypto module: both are memory-hard /
// keyed primitives suitable for this, and neither adds a dependency. argon2 or
// bcrypt would each pull a native module into the Alpine image for no real
// gain at this scale.

const COOKIE_NAME = "portfolio_admin";
const SESSION_HOURS = 12;
const SCRYPT_KEYLEN = 64;

interface AuthState {
  passwordHash: string; // "scrypt:<saltHex>:<keyHex>"
  secret: string; // HMAC key for session tokens
}

function authFile(): string {
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "auth.json");
}

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16);
  const key = crypto.scryptSync(password, salt, SCRYPT_KEYLEN);
  return `scrypt:${salt.toString("hex")}:${key.toString("hex")}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  if (!stored) return false;
  const [scheme, saltHex, keyHex] = stored.split(":");
  if (scheme !== "scrypt" || !saltHex || !keyHex) return false;
  let expected: Buffer;
  let actual: Buffer;
  try {
    expected = Buffer.from(keyHex, "hex");
    actual = crypto.scryptSync(
      password,
      Buffer.from(saltHex, "hex"),
      expected.length
    );
  } catch {
    return false;
  }
  // Constant time: a length-dependent early return would leak information.
  return (
    expected.length === actual.length && crypto.timingSafeEqual(expected, actual)
  );
}

function readAuthFile(): AuthState | null {
  try {
    const raw = JSON.parse(fs.readFileSync(authFile(), "utf8"));
    if (typeof raw?.passwordHash === "string" && typeof raw?.secret === "string") {
      return raw as AuthState;
    }
  } catch {
    // not provisioned yet
  }
  return null;
}

function writeAuthFile(state: AuthState): void {
  const file = authFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
  // The password hash is not readable by other users on the host.
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

// Resolved once per process. Session checks run on every admin request, and
// scrypt is deliberately expensive — deriving it per call would make the login
// cookie check a denial-of-service lever.
let cached: AuthState | null = null;

// Resolution order: an explicit hash, then a plaintext password (hashed in
// memory, never written to disk), then the provisioned file. If none exist and
// the admin is switched on, generate one and say so loudly — the alternative
// is an unprotected admin, which this must never silently allow.
export function getAuthState(): AuthState {
  if (cached) return cached;

  const envHash = process.env.ADMIN_PASSWORD_HASH?.trim();
  const envSecret = process.env.ADMIN_SESSION_SECRET?.trim();
  const stored = readAuthFile();

  if (envHash) {
    cached = {
      passwordHash: envHash,
      secret: envSecret || stored?.secret || deriveSecretFrom(envHash),
    };
    return cached;
  }

  const envPassword = process.env.ADMIN_PASSWORD;
  if (envPassword) {
    cached = {
      passwordHash: hashPassword(envPassword),
      // Derived from the password rather than random, so sessions signed
      // before a restart stay valid after one.
      secret: envSecret || stored?.secret || deriveSecretFrom(envPassword),
    };
    return cached;
  }

  if (stored) {
    cached = stored;
    return cached;
  }

  // The public container shares this data volume but must never provision
  // credentials or write to it. Nothing can authenticate against this state.
  if (!adminEnabled()) {
    cached = {
      passwordHash: "",
      secret: crypto.randomBytes(32).toString("hex"),
    };
    return cached;
  }

  const generated = crypto.randomBytes(12).toString("base64url");
  const state: AuthState = {
    passwordHash: hashPassword(generated),
    secret: crypto.randomBytes(32).toString("hex"),
  };
  try {
    writeAuthFile(state);
    log.warn(
      "=".repeat(64) +
        `\nAdmin password generated on first start: ${generated}\n` +
        "Store it now — it is not shown again. Change it by setting\n" +
        "ADMIN_PASSWORD (or ADMIN_PASSWORD_HASH) and restarting.\n" +
        "=".repeat(64)
    );
  } catch (e) {
    log.error(`could not provision admin credentials: ${(e as Error).message}`);
  }
  cached = state;
  return state;
}

// A stable per-deployment key when the operator supplied only a password: the
// sessions it signs survive restarts without another environment variable.
function deriveSecretFrom(input: string): string {
  return crypto.createHash("sha256").update(`session:${input}`).digest("hex");
}

function sign(payload: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(payload).digest("base64url");
}

export function issueSessionToken(): { value: string; maxAge: number } {
  const { secret } = getAuthState();
  const maxAge = SESSION_HOURS * 3600;
  const payload = JSON.stringify({
    exp: Date.now() + maxAge * 1000,
    // Makes each token distinct, so one leaking does not match another.
    n: crypto.randomBytes(8).toString("base64url"),
  });
  const encoded = Buffer.from(payload).toString("base64url");
  return { value: `${encoded}.${sign(encoded, secret)}`, maxAge };
}

export function verifySessionToken(token: string | undefined): boolean {
  if (!token) return false;
  const [encoded, signature] = token.split(".");
  if (!encoded || !signature) return false;

  const { secret } = getAuthState();
  const expected = sign(encoded, secret);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

  try {
    const { exp } = JSON.parse(Buffer.from(encoded, "base64url").toString());
    return typeof exp === "number" && exp > Date.now();
  } catch {
    return false;
  }
}

export const SESSION_COOKIE = COOKIE_NAME;

export function sessionCookieOptions(secure: boolean, maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure,
    maxAge,
  };
}

// For server components and route handlers.
export async function isAuthenticated(): Promise<boolean> {
  const store = await cookies();
  return verifySessionToken(store.get(COOKIE_NAME)?.value);
}

// The single gate for every admin route. Checks that the admin is switched on
// at all, then that the caller is signed in. Route handlers call this rather
// than trusting proxy.ts alone: a matcher change or a Server Function would
// otherwise silently remove the check.
export async function requireAdmin(): Promise<Response | null> {
  if (!adminEnabled()) return new Response("Not found", { status: 404 });
  if (await isAuthenticated()) return null;
  return Response.json({ error: "Authentication required" }, { status: 401 });
}

// Login throttling, per IP. Deliberately small and in-memory: it exists to
// make guessing slow, not to survive a restart.
const attempts = new Map<string, { count: number; first: number }>();
const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 5;

export function loginBlocked(ip: string): boolean {
  const rec = attempts.get(ip);
  if (!rec) return false;
  if (Date.now() - rec.first > WINDOW_MS) {
    attempts.delete(ip);
    return false;
  }
  return rec.count >= MAX_ATTEMPTS;
}

export function recordLoginFailure(ip: string): void {
  const rec = attempts.get(ip);
  if (!rec || Date.now() - rec.first > WINDOW_MS) {
    attempts.set(ip, { count: 1, first: Date.now() });
    return;
  }
  rec.count++;
}

export function clearLoginFailures(ip: string): void {
  attempts.delete(ip);
}
