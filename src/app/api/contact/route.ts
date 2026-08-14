import { mkdir, readFile, writeFile, rename, chmod } from "fs/promises";
import path from "path";
import { config } from "@/lib/config";
import { getSettings } from "@/lib/settings";
import { sendContactEmail, sendAutoReply } from "@/lib/mailer";
import { recordThreadState } from "@/lib/messages";
import {
  checkRateLimit,
  recordSubmission,
  verifyCaptcha,
  verifyFormToken,
} from "@/lib/formGuard";
import { log } from "@/lib/log";

interface ContactMessage {
  name: string;
  email: string;
  message: string;
  receivedAt: string;
}

function clientIp(request: Request): string {
  return (
    request.headers.get("cf-connecting-ip") ||
    request.headers.get("x-forwarded-for")?.split(",")[0].trim() ||
    "unknown"
  );
}

export async function POST(request: Request) {
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  // Honeypot: bots fill every field; real users never see this one. Answering
  // with the success shape keeps the trap from being detectable.
  if (typeof body.website === "string" && body.website.length > 0) {
    return Response.json({ ok: true });
  }

  const settings = getSettings();
  const ip = clientIp(request);

  // Peeked, not spent: the quota is only charged once a message is accepted.
  const limit = checkRateLimit(ip, settings);
  if (!limit.ok) {
    return Response.json(
      { error: "Too many messages, please try again later." },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSecs) } }
    );
  }

  // Bots submit instantly; the token carries a signed render timestamp.
  const verdict = verifyFormToken(
    body.formToken,
    settings.contact.minSubmitSeconds
  );
  if (verdict === "too-fast") {
    return Response.json(
      { error: "That was quick — please try sending again." },
      { status: 400 }
    );
  }
  if (verdict === "invalid") {
    return Response.json(
      { error: "This form expired. Please reload the page and try again." },
      { status: 400 }
    );
  }

  const captcha = await verifyCaptcha(settings, body);
  if (!captcha.ok) {
    return Response.json({ error: captcha.error }, { status: 400 });
  }

  const { maxNameChars, maxMessageChars } = settings.contact;
  const name = typeof body.name === "string" ? body.name.trim() : "";
  const email = typeof body.email === "string" ? body.email.trim() : "";
  const message = typeof body.message === "string" ? body.message.trim() : "";

  if (!name || name.length > maxNameChars) {
    return Response.json(
      { error: `Please provide your name (max ${maxNameChars} characters).` },
      { status: 400 }
    );
  }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 320) {
    return Response.json({ error: "Please provide a valid email." }, { status: 400 });
  }
  if (!message || message.length > maxMessageChars) {
    return Response.json(
      { error: `Message must be between 1 and ${maxMessageChars} characters.` },
      { status: 400 }
    );
  }

  recordSubmission(ip);

  const entry: ContactMessage = {
    name,
    email,
    message,
    receivedAt: new Date().toISOString(),
  };

  const file = path.resolve(config.messagesFile);
  await mkdir(path.dirname(file), { recursive: true });
  let messages: ContactMessage[] = [];
  try {
    messages = JSON.parse(await readFile(file, "utf8"));
    if (!Array.isArray(messages)) messages = [];
  } catch {
    // first message or unreadable file; start fresh
  }
  messages.push(entry);
  // Temp file then rename, matching every other writer of this file: a crash
  // mid-write must not truncate the only copy of someone's message.
  // 0600: nothing outside the app account should be able to read other
  // people's messages off the volume.
  const tmp = `${file}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(messages, null, 2), {
    encoding: "utf8",
    mode: 0o600,
  });
  await chmod(tmp, 0o600);
  await rename(tmp, file);

  // The message is stored either way; email delivery is best-effort.
  try {
    await sendContactEmail(settings, entry);
  } catch (e) {
    log.error(`contact email delivery failed: ${(e as Error).message}`);
  }
  try {
    const sent = await sendAutoReply(settings, entry);
    // Remember the acknowledgment so later admin replies continue this
    // thread in the sender's mailbox instead of starting a new one.
    if (sent) recordThreadState(entry.email, sent.messageId, sent.subject);
  } catch (e) {
    log.error(`auto-reply delivery failed: ${(e as Error).message}`);
  }

  return Response.json({ ok: true });
}
