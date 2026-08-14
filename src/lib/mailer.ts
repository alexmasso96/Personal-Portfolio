import nodemailer from "nodemailer";
import type SMTPTransport from "nodemailer/lib/smtp-transport";
import { randomUUID } from "crypto";
import type { Settings } from "./settings";
import { formatEmailHtml, emailHtmlDocument } from "./emailFormat";
import { buildInviteIcs } from "./ics";
import { appendToSentMailbox } from "./imapThread";
import { log } from "./log";

function buildTransport(s: Settings) {
  return nodemailer.createTransport({
    host: s.smtp.host,
    port: s.smtp.port,
    secure: s.smtp.port === 465,
    auth: s.smtp.user ? { user: s.smtp.user, pass: s.smtp.pass } : undefined,
  });
}

export interface SentInfo {
  messageId: string;
  subject: string;
}

// The From address must be a real, deliverable mailbox: recipients reply to
// it whenever no Reply-To applies, and a bare display name or a typo there
// produces "address not found" bounces. Anything that isn't a plain address
// or "Name <address>" falls back to the authenticated SMTP user.
export function fromAddress(s: Settings): string {
  const configured = s.smtp.from.trim();
  const plain = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/;
  const withName = /^[^<>]*<\s*([^\s@<>]+@[^\s@<>]+\.[^\s@<>]+)\s*>$/;
  if (plain.test(configured) || withName.test(configured)) return configured;
  return s.smtp.user;
}

// Composes the message once, sends that exact byte stream over SMTP, then
// files the same bytes in the mailbox's Sent folder. Sending through SMTP
// alone leaves no trace in the mailbox for most providers, which is why
// admin replies never showed up in the conversation view.
async function deliver(
  s: Settings,
  mail: nodemailer.SendMailOptions
): Promise<SentInfo> {
  if (!s.smtp.host) {
    throw new Error(
      "SMTP is not configured — fill in the Contact email section first."
    );
  }

  const composer = nodemailer.createTransport({
    streamTransport: true,
    buffer: true,
    newline: "windows",
  });
  const composed = await composer.sendMail(mail);
  const raw = composed.message as Buffer;
  const messageId = composed.messageId;
  const envelope = composed.envelope as SMTPTransport.MailOptions["envelope"];

  await buildTransport(s).sendMail({ envelope, raw });

  // Archiving is best-effort: a delivered mail must not report failure just
  // because the mailbox copy could not be written.
  try {
    await appendToSentMailbox(s, raw);
  } catch (e) {
    log.error(`could not archive sent mail: ${(e as Error).message}`);
  }

  return { messageId, subject: String(mail.subject || "") };
}

function threadHeaders(refs?: string[]): {
  inReplyTo?: string;
  references?: string[];
} {
  if (!refs || refs.length === 0) return {};
  return { inReplyTo: refs[refs.length - 1], references: refs };
}

// Sends an email composed in the admin inbox from the configured SMTP
// account. Throws with a readable message on config or transport errors.
export async function sendAdminEmail(
  s: Settings,
  mail: {
    to: string;
    subject: string;
    text: string;
    html?: string;
    threadRefs?: string[];
    // When present the reply itself carries the calendar invite, so the
    // recipient gets one message with both the note and accept/decline.
    meeting?: {
      title: string;
      start: Date;
      durationMins: number;
      location: string;
      description: string;
      startDisplay: string;
    };
  }
): Promise<SentInfo> {
  const m = mail.meeting;
  let text = mail.text;
  let html = mail.html ?? formatEmailHtml(mail.text);
  let ical: { method: string; content: string } | undefined;

  if (m) {
    const organizerEmail = fromAddress(s);
    ical = {
      method: "REQUEST",
      content: buildInviteIcs({
        uid: `${randomUUID()}@portfolio-admin`,
        title: m.title,
        start: m.start,
        durationMins: m.durationMins,
        description: m.description,
        location: m.location,
        organizerName: s.profile.name || s.siteTitle,
        organizerEmail,
        attendeeEmail: mail.to,
      }),
    };
    const summary = [
      `Meeting: ${m.title}`,
      `When: ${m.startDisplay} (${m.durationMins} minutes)`,
      ...(m.location ? [`Where: ${m.location}`] : []),
    ].join("\n");
    text = `${text}\n\n${summary}`.trim();
    html = `${html}\n${formatEmailHtml(summary)}`;
  }

  return deliver(s, {
    from: fromAddress(s),
    to: mail.to,
    // The organiser needs the event in their own calendar too
    ...(m && s.contactTo && s.contactTo.toLowerCase() !== mail.to.toLowerCase()
      ? { cc: s.contactTo }
      : {}),
    subject: mail.subject,
    text,
    html: emailHtmlDocument(html),
    ...(ical ? { icalEvent: ical } : {}),
    ...threadHeaders(mail.threadRefs),
  });
}

// Sends the automatic acknowledgment to the person who submitted the
// contact form. Returns null when disabled or SMTP is not configured.
export async function sendAutoReply(
  s: Settings,
  msg: { name: string; email: string; message: string }
): Promise<SentInfo | null> {
  if (!s.autoReply.enabled || !s.smtp.host) return null;
  const fill = (t: string) => t.split("{name}").join(msg.name);
  const body = fill(s.autoReply.body);
  return deliver(s, {
    from: fromAddress(s),
    to: msg.email,
    // Replies to the confirmation should reach the owner's real inbox
    ...(s.contactTo ? { replyTo: s.contactTo } : {}),
    subject: fill(s.autoReply.subject) || "Thanks for your message",
    text: body,
    html: emailHtmlDocument(formatEmailHtml(body)),
  });
}

// Sends the contact-form message to the configured address. Returns null if
// email is not configured; throws on transport errors so callers can log.
export async function sendContactEmail(
  s: Settings,
  msg: { name: string; email: string; message: string }
): Promise<SentInfo | null> {
  if (!s.smtp.host || !s.contactTo) return null;

  const safeName = msg.name.replace(/["\r\n]/g, "");
  return deliver(s, {
    from: fromAddress(s),
    to: s.contactTo,
    replyTo: `"${safeName}" <${msg.email}>`,
    subject: `Portfolio contact from ${safeName}`,
    // Labeled lines, not a leading "From:" header-lookalike — mail clients
    // (notably Gmail) collapse header-style blocks as quoted content, which
    // hid the sender's email from the notification.
    text:
      `New message from the portfolio contact form.\n\n` +
      `Name: ${safeName}\n` +
      `Email: ${msg.email}\n\n` +
      `Message:\n${msg.message}\n\n` +
      `Replying to this email goes directly to ${msg.email}.`,
  });
}
