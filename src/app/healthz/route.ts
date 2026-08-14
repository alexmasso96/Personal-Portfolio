import { getSettings } from "@/lib/settings";
import { checkSmtp, checkImap, dataDirWritable } from "@/lib/health";
import { readReleaseCache } from "@/lib/releases";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Unauthenticated, so it answers in booleans only: whether a thing is
// configured and whether it responded. The verbatim transport error belongs to
// the admin's Test connection buttons, behind a login.
//
// Results are cached briefly so that polling this endpoint cannot be used to
// make the server open mail connections in a loop.

interface Cached {
  at: number;
  body: Record<string, unknown>;
  healthy: boolean;
}

const TTL_MS = 30_000;
let cached: Cached | null = null;

export async function GET() {
  if (cached && Date.now() - cached.at < TTL_MS) {
    return Response.json(cached.body, { status: cached.healthy ? 200 : 503 });
  }

  const settings = getSettings();
  const [smtp, imap] = await Promise.all([
    checkSmtp(settings).catch(() => ({ configured: true, ok: false })),
    checkImap(settings).catch(() => ({ configured: true, ok: false })),
  ]);
  const data = dataDirWritable();
  const releases = readReleaseCache();
  const lastRun = releases.lastRunAt ? new Date(releases.lastRunAt) : null;

  // A mail service that is configured but unreachable is degraded, not down:
  // the site still serves, and messages are still stored.
  const healthy = data.ok;
  const degraded = smtp.ok === false || imap.ok === false;

  const body = {
    status: !healthy ? "unhealthy" : degraded ? "degraded" : "ok",
    uptimeSecs: Math.round(process.uptime()),
    checks: {
      dataDirWritable: data.ok,
      smtp: { configured: smtp.configured, ok: smtp.ok },
      imap: { configured: imap.configured, ok: imap.ok },
      backgroundRefresh: {
        lastRunAt: releases.lastRunAt || null,
        ageMins: lastRun
          ? Math.round((Date.now() - lastRun.getTime()) / 60000)
          : null,
      },
    },
  };

  cached = { at: Date.now(), body, healthy };
  return Response.json(body, { status: healthy ? 200 : 503 });
}
