import { getSettings } from "@/lib/settings";
import { sendAdminEmail } from "@/lib/mailer";
import { recordThreadState, threadStateFor } from "@/lib/messages";
import { sanitizeEmailHtml, htmlToText } from "@/lib/htmlSanitize";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const to = str(body.to, 320).trim();
  const rawHtml = str(body.html, 100000);
  const html = rawHtml ? sanitizeEmailHtml(rawHtml) : "";
  const text = html ? htmlToText(html) : str(body.body, 10000);

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) {
    return Response.json(
      { error: "Please provide a valid recipient address." },
      { status: 400 }
    );
  }
  if (!text.trim() && !body.meeting) {
    return Response.json({ error: "The message is empty." }, { status: 400 });
  }

  // A meeting attached in the composer rides along with this same reply
  let meeting:
    | {
        title: string;
        start: Date;
        durationMins: number;
        location: string;
        description: string;
        startDisplay: string;
      }
    | undefined;
  const rawMeeting = (body.meeting || null) as Record<string, unknown> | null;
  if (rawMeeting) {
    const start = new Date(str(rawMeeting.startIso, 40));
    const durationMins = Math.floor(Number(rawMeeting.durationMins));
    const title = str(rawMeeting.title, 200).trim();
    if (!title) {
      return Response.json(
        { error: "The meeting needs a title." },
        { status: 400 }
      );
    }
    if (Number.isNaN(start.getTime())) {
      return Response.json(
        { error: "Please pick a valid meeting date and time." },
        { status: 400 }
      );
    }
    if (!Number.isFinite(durationMins) || durationMins < 15 || durationMins > 480) {
      return Response.json(
        { error: "Meeting duration must be between 15 minutes and 8 hours." },
        { status: 400 }
      );
    }
    meeting = {
      title,
      start,
      durationMins,
      location: str(rawMeeting.location, 500).trim(),
      description: str(rawMeeting.description, 2000),
      startDisplay: str(rawMeeting.startDisplay, 100).trim() || start.toUTCString(),
    };
  }

  const thread = threadStateFor(to);
  // Continuing an existing thread keeps its subject; mail clients group by
  // References but still display the subject line.
  const explicit = str(body.subject, 300).trim();
  const base = thread.subject || explicit || "(no subject)";
  const subject =
    thread.refs.length > 0
      ? /^re:/i.test(base)
        ? base
        : `Re: ${base}`
      : explicit || base;

  try {
    const sent = await sendAdminEmail(getSettings(), {
      to,
      subject,
      text,
      html: html || undefined,
      threadRefs: thread.refs,
      meeting,
    });
    recordThreadState(to, sent.messageId, thread.subject || subject);
    const summary = meeting
      ? `\n\nMeeting: ${meeting.title}\nWhen: ${meeting.startDisplay} ` +
        `(${meeting.durationMins} minutes)` +
        (meeting.location ? `\nWhere: ${meeting.location}` : "")
      : "";
    return Response.json({
      ok: true,
      sent: {
        subject,
        text: `${text}${summary}`.trim(),
        date: new Date().toISOString(),
      },
    });
  } catch (e) {
    return Response.json(
      { error: `Could not send: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}
