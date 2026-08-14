import fs from "fs";
import path from "path";
import crypto from "crypto";
import { log } from "./log";
import type { Settings } from "./settings";

// Abuse controls for the public contact form: a signed render timestamp, a
// per-IP rate limit, and an optional CAPTCHA check.

// --- signed render token --------------------------------------------------
//
// The "too fast to be human" check needs to know when the form was rendered.
// An unsigned hidden field would be trivial to backdate, so the timestamp is
// HMAC'd with a per-deployment secret and verified on submit.

let secret: string | null = null;

function secretFile(): string {
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "form-secret.json");
}

function getSecret(): string {
  if (secret) return secret;
  const file = secretFile();
  try {
    const raw = JSON.parse(fs.readFileSync(file, "utf8"));
    if (typeof raw?.secret === "string" && raw.secret) {
      secret = raw.secret as string;
      return raw.secret as string;
    }
  } catch {
    // not provisioned yet
  }
  const generated = crypto.randomBytes(32).toString("hex");
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify({ secret: generated }), "utf8");
    fs.chmodSync(tmp, 0o600);
    fs.renameSync(tmp, file);
  } catch (e) {
    // Falls back to a process-local secret: forms still work, they just stop
    // validating across a restart.
    log.warn(`could not persist form secret: ${(e as Error).message}`);
  }
  secret = generated;
  return secret;
}

export function issueFormToken(now = Date.now()): string {
  const payload = String(now);
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export type TokenVerdict = "ok" | "invalid" | "too-fast";

// A token is only evidence that *a* page was rendered at that moment, so one
// harvested from a page load stays usable until it ages out. Twelve hours is
// far longer than anyone spends composing a message and short enough that a
// scraped token is not a standing pass. The rate limit remains the real
// control; this just stops the token from being reusable forever.
const MAX_TOKEN_AGE_MS = 12 * 3600_000;

export function verifyFormToken(
  token: unknown,
  minSeconds: number
): TokenVerdict {
  if (minSeconds <= 0) return "ok";
  if (typeof token !== "string" || !token.includes(".")) return "invalid";
  const [payload, sig] = token.split(".");
  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(payload)
    .digest("base64url");
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return "invalid";

  const rendered = Number(payload);
  if (!Number.isFinite(rendered)) return "invalid";
  const elapsed = Date.now() - rendered;
  // A negative age means a clock skew or a forged future timestamp; treat it
  // the same as too fast rather than letting it through.
  if (elapsed < minSeconds * 1000) return "too-fast";
  // Stale rather than wrong, so this gets the "reload the page" message.
  if (elapsed > MAX_TOKEN_AGE_MS) return "invalid";
  return "ok";
}

// --- per-IP rate limit ----------------------------------------------------
//
// In memory, so it resets on restart and is per container. That is the right
// trade for a personal site: no dependency, no shared store, and the honest
// limitation is documented rather than papered over.

const hits = new Map<string, number[]>();
const HOUR_MS = 3600_000;
const DAY_MS = 24 * HOUR_MS;

export interface RateVerdict {
  ok: boolean;
  retryAfterSecs: number;
}

// Checked without recording, so a rejected attempt — a typo, a missing field,
// a failed challenge — does not spend someone's quota. Only a message that is
// actually accepted counts, via recordSubmission below.
export function checkRateLimit(ip: string, s: Settings): RateVerdict {
  const { perHour, perDay } = s.contact;
  if (perHour <= 0 && perDay <= 0) return { ok: true, retryAfterSecs: 0 };

  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < DAY_MS);
  if (recent.length !== hits.get(ip)?.length) hits.set(ip, recent);

  if (perDay > 0 && recent.length >= perDay) {
    return {
      ok: false,
      retryAfterSecs: Math.ceil((DAY_MS - (now - recent[0])) / 1000),
    };
  }

  const lastHour = recent.filter((t) => now - t < HOUR_MS);
  if (perHour > 0 && lastHour.length >= perHour) {
    return {
      ok: false,
      retryAfterSecs: Math.ceil((HOUR_MS - (now - lastHour[0])) / 1000),
    };
  }

  return { ok: true, retryAfterSecs: 0 };
}

export function recordSubmission(ip: string): void {
  const now = Date.now();
  const recent = (hits.get(ip) || []).filter((t) => now - t < DAY_MS);
  recent.push(now);
  hits.set(ip, recent);

  // Opportunistic cleanup so the map cannot grow without bound.
  if (hits.size > 5000) {
    for (const [key, times] of hits) {
      if (times.every((t) => now - t >= DAY_MS)) hits.delete(key);
    }
  }
}

// --- optional CAPTCHA -----------------------------------------------------
//
// No provider is named anywhere: the deployer supplies a verify URL and a
// secret, and anything answering the conventional {"success": true} works.
// This is the one outbound call on a request path in the app, and it is
// inherent — a CAPTCHA cannot be checked from a cache — so it is off by
// default and short-timeout when on.

export async function verifyCaptcha(
  s: Settings,
  body: Record<string, unknown>
): Promise<{ ok: boolean; error?: string }> {
  const { captcha } = s.contact;
  if (!captcha.enabled || !captcha.verifyUrl) return { ok: true };

  const token = body[captcha.field];
  if (typeof token !== "string" || !token) {
    return { ok: false, error: "Please complete the anti-spam check." };
  }

  try {
    const res = await fetch(captcha.verifyUrl, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ secret: captcha.secret, response: token }),
      signal: AbortSignal.timeout(8000),
    });
    if (!res.ok) throw new Error(`verifier returned ${res.status}`);
    const data = (await res.json()) as { success?: boolean };
    if (data?.success === true) return { ok: true };
    return { ok: false, error: "Anti-spam check failed. Please try again." };
  } catch (e) {
    log.warn(`captcha verification failed: ${(e as Error).message}`);
    // Fail closed: an unverifiable challenge must not become a free pass.
    return { ok: false, error: "Could not verify the anti-spam check." };
  }
}
