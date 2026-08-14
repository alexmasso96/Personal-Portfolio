import { ImapFlow } from "imapflow";
import { simpleParser } from "mailparser";
import type { Settings } from "./settings";
import { getMessages } from "./messages";

// Builds the full conversation with one correspondent: their contact-form
// submissions (from messages.json) plus every email to/from them found in
// the configured mailbox (INBOX and the sent folder).

export interface ThreadItem {
  direction: "in" | "out" | "form";
  subject: string;
  date: string; // ISO
  text: string;
  from: string;
}

function stripHtml(html: string): string {
  return html
    .replace(/<(br|\/p|\/div|\/li)\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function findSentMailbox(client: ImapFlow): Promise<string | null> {
  const boxes = await client.list();
  const special = boxes.find((b) => b.specialUse === "\\Sent");
  if (special) return special.path;
  // Fall back to the usual names when the server advertises no SPECIAL-USE
  const byName = boxes.find((b) =>
    /^(sent|sent items|sent mail|sent messages)$/i.test(b.name)
  );
  return byName ? byName.path : null;
}

function connectImap(s: Settings): ImapFlow {
  return new ImapFlow({
    host: s.imap.host,
    port: s.imap.port,
    secure: s.imap.port === 993,
    auth: {
      user: s.imap.user || s.smtp.user,
      pass: s.imap.pass || s.smtp.pass,
    },
    logger: false,
    greetingTimeout: 10000,
    socketTimeout: 20000,
  });
}

// Files a copy of an outgoing message in the mailbox's Sent folder. SMTP
// only transmits — without this the message exists nowhere in the mailbox,
// so neither this app's conversation view nor a normal mail client shows it.
// (Gmail is the exception: it archives SMTP sends automatically, so skip the
// append there to avoid a duplicate.)
export async function appendToSentMailbox(
  s: Settings,
  raw: Buffer
): Promise<void> {
  if (!s.imap.host) return;
  if (/(^|\.)gmail\.com$/i.test(s.imap.host.trim())) return;
  const client = connectImap(s);
  await client.connect();
  try {
    const sent = await findSentMailbox(client);
    if (sent) await client.append(sent, raw, ["\\Seen"]);
  } finally {
    await client.logout().catch(() => {});
  }
}

async function collect(
  client: ImapFlow,
  path: string,
  query: Record<string, string>,
  direction: "in" | "out",
  items: ThreadItem[]
): Promise<void> {
  const lock = await client.getMailboxLock(path);
  try {
    const uids = await client.search(query, { uid: true });
    if (!uids || uids.length === 0) return;
    // newest 30 per folder keeps a long history usable
    const recent = uids.slice(-30);
    for await (const msg of client.fetch(
      recent,
      { uid: true, source: true },
      { uid: true }
    )) {
      if (!msg.source) continue;
      const parsed = await simpleParser(msg.source);
      items.push({
        direction,
        subject: parsed.subject || "(no subject)",
        date: (parsed.date || new Date(0)).toISOString(),
        text:
          (parsed.text || "").trim() ||
          stripHtml(typeof parsed.html === "string" ? parsed.html : ""),
        from: parsed.from?.text || "",
      });
    }
  } finally {
    lock.release();
  }
}

export async function fetchThread(
  s: Settings,
  email: string
): Promise<ThreadItem[]> {
  const items: ThreadItem[] = [];

  // The stored form submissions are part of the conversation even when
  // IMAP isn't configured.
  for (const m of getMessages()) {
    if (m.email.toLowerCase() === email.toLowerCase()) {
      items.push({
        direction: "form",
        subject: "Contact form message",
        date: m.receivedAt,
        text: m.message,
        from: m.email,
      });
    }
  }

  if (s.imap.host) {
    const client = connectImap(s);
    await client.connect();
    try {
      await collect(client, "INBOX", { from: email }, "in", items);
      const sent = await findSentMailbox(client);
      if (sent) {
        await collect(client, sent, { to: email }, "out", items);
      }
    } finally {
      await client.logout().catch(() => {});
    }
  }

  items.sort(
    (a, b) => new Date(a.date).getTime() - new Date(b.date).getTime()
  );
  return items;
}
