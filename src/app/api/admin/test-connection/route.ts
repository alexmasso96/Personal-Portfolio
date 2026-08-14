import {
  getSettings,
  sanitizeSmtp,
  sanitizeImap,
  restoreSecrets,
  type Settings,
} from "@/lib/settings";
import { requireAdmin } from "@/lib/auth";
import { checkSmtp, checkImap } from "@/lib/health";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Tests what is currently in the admin form rather than what was last saved,
// so you can check a password before committing to it. Masked fields come
// back as the sentinel and are resolved against the stored values.
export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid request" }, { status: 400 });
  }

  const target = body.target === "imap" ? "imap" : "smtp";
  const current = getSettings();
  // Only override what the caller actually sent: the sanitizers fall back to
  // the base for numeric fields but not for strings, so passing an absent
  // object through would silently blank the host.
  const candidate: Settings = restoreSecrets(
    {
      ...current,
      smtp: body.smtp ? sanitizeSmtp(body.smtp, current.smtp) : current.smtp,
      imap: body.imap ? sanitizeImap(body.imap, current.imap) : current.imap,
    },
    current
  );

  const result =
    target === "imap" ? await checkImap(candidate) : await checkSmtp(candidate);

  if (!result.configured) {
    return Response.json({
      ok: false,
      message:
        target === "imap"
          ? "No IMAP host set, so the conversation view is disabled."
          : "No SMTP host set, so sending is disabled.",
    });
  }
  if (result.ok) {
    return Response.json({
      ok: true,
      message:
        target === "imap"
          ? "Connected and signed in to the mailbox."
          : "Connected and signed in to the mail server.",
    });
  }
  // Verbatim: the transport's own error is the useful part.
  return Response.json({ ok: false, message: result.error });
}
