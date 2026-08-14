import fs from "fs";
import path from "path";
import nodemailer from "nodemailer";
import { ImapFlow } from "imapflow";
import type { Settings } from "./settings";

// Connection checks shared by /healthz and the admin's Test connection
// buttons. The admin gets the transport's own error text — a wrong password
// should read as EAUTH, not "failed" — while the public endpoint gets only a
// boolean, so an unauthenticated caller learns nothing about the mail setup.

export interface CheckResult {
  configured: boolean;
  ok: boolean | null; // null when there is nothing configured to check
  error?: string;
}

export async function checkSmtp(s: Settings): Promise<CheckResult> {
  if (!s.smtp.host) return { configured: false, ok: null };
  const transport = nodemailer.createTransport({
    host: s.smtp.host,
    port: s.smtp.port,
    secure: s.smtp.port === 465,
    auth: s.smtp.user ? { user: s.smtp.user, pass: s.smtp.pass } : undefined,
    connectionTimeout: 8000,
    greetingTimeout: 8000,
    socketTimeout: 8000,
  });
  try {
    await transport.verify();
    return { configured: true, ok: true };
  } catch (e) {
    return { configured: true, ok: false, error: describe(e) };
  } finally {
    transport.close();
  }
}

export async function checkImap(s: Settings): Promise<CheckResult> {
  if (!s.imap.host) return { configured: false, ok: null };
  const client = new ImapFlow({
    host: s.imap.host,
    port: s.imap.port,
    secure: s.imap.port === 993,
    auth: {
      user: s.imap.user || s.smtp.user,
      pass: s.imap.pass || s.smtp.pass,
    },
    logger: false,
    greetingTimeout: 8000,
    socketTimeout: 8000,
  });
  try {
    await client.connect();
    await client.logout().catch(() => {});
    return { configured: true, ok: true };
  } catch (e) {
    return { configured: true, ok: false, error: describe(e) };
  }
}

// Keep the transport's own vocabulary: EAUTH, ECONNREFUSED and friends are
// what the operator needs to see, and a generic "connection failed" would
// throw away the one useful part of the message.
function describe(e: unknown): string {
  const err = e as { code?: string; responseCode?: number; message?: string };
  const parts = [
    err?.code,
    err?.responseCode ? `SMTP ${err.responseCode}` : undefined,
    err?.message || String(e),
  ].filter(Boolean);
  return parts.join(": ").slice(0, 500);
}

export function dataDirWritable(): { ok: boolean; error?: string } {
  const dir = path.dirname(
    path.resolve(
      /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
        "./data/settings.json"
    )
  );
  const probe = path.join(dir, `.health-${process.pid}`);
  try {
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(probe, "");
    fs.unlinkSync(probe);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}
