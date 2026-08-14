import fs from "fs";
import path from "path";
import { config } from "./config";

// Contact-form submissions, stored append-only by /api/contact in
// messages.json on the shared data volume. Read (and pruned) here for the
// admin inbox.

export interface ContactMessage {
  name: string;
  email: string;
  message: string;
  receivedAt: string;
  archived?: boolean;
  // Set when the conversation is opened in the admin. Only the retention
  // guard reads it — the mailbox itself shows everything either way.
  read?: boolean;
  // Email threading state, so replies attach to the conversation already in
  // the sender's mailbox instead of arriving as a fresh message.
  threadSubject?: string; // subject of the first mail we sent them
  threadRefs?: string[]; // Message-IDs in the thread, oldest first
}

function messagesFile(): string {
  return path.resolve(config.messagesFile);
}

export function getMessages(): ContactMessage[] {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(messagesFile(), "utf8"));
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((m): m is Record<string, unknown> => !!m && typeof m === "object")
    .map((m) => ({
      name: String(m.name ?? ""),
      email: String(m.email ?? ""),
      message: String(m.message ?? ""),
      receivedAt: String(m.receivedAt ?? ""),
      ...(m.archived === true ? { archived: true } : {}),
      ...(m.read === true ? { read: true } : {}),
      ...(typeof m.threadSubject === "string"
        ? { threadSubject: m.threadSubject }
        : {}),
      ...(Array.isArray(m.threadRefs)
        ? { threadRefs: m.threadRefs.filter((r) => typeof r === "string") }
        : {}),
    }))
    .sort(
      (a, b) =>
        new Date(b.receivedAt).getTime() - new Date(a.receivedAt).getTime()
    );
}

// Write to a temp file and rename, so a crash mid-write cannot truncate the
// only copy of someone's message.
function writeAll(file: string, list: unknown[]): void {
  const tmp = `${file}.${process.pid}.tmp`;
  // 0600: this file holds other people's names, addresses and messages, and
  // nothing outside the app account has any business reading it.
  fs.writeFileSync(tmp, JSON.stringify(list, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

// Raw read/replace pair for callers that must preserve fields this module
// does not model (the retention purge rewrites whole entries).
export function readRawMessages(): unknown[] {
  try {
    const raw = JSON.parse(fs.readFileSync(messagesFile(), "utf8"));
    return Array.isArray(raw) ? raw : [];
  } catch {
    return [];
  }
}

export function replaceMessages(list: unknown[]): void {
  writeAll(messagesFile(), list);
}

// Opening a conversation in the admin marks it read. Used only by the
// retention guard, which can keep an unread enquiry from being purged.
export function markConversationRead(email: string): number {
  const file = messagesFile();
  const raw = readRawMessages();
  if (!raw.length) return 0;
  const target = email.toLowerCase();
  let changed = 0;
  const next = raw.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const m = entry as Record<string, unknown>;
    if (String(m.email ?? "").toLowerCase() !== target) return entry;
    if (m.read === true) return entry;
    changed++;
    return { ...m, read: true };
  });
  if (changed > 0) writeAll(file, next);
  return changed;
}

// Records the thread state after we send mail to a correspondent. Applies to
// every stored message from that address so replying to any of them
// continues the same email thread.
export function recordThreadState(
  email: string,
  messageId: string,
  subject?: string
): void {
  const file = messagesFile();
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return;
  }
  if (!Array.isArray(raw)) return;
  const target = email.toLowerCase();
  let changed = false;
  const next = raw.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const m = entry as Record<string, unknown>;
    if (String(m.email ?? "").toLowerCase() !== target) return entry;
    changed = true;
    const refs = Array.isArray(m.threadRefs)
      ? (m.threadRefs as string[]).filter((r) => typeof r === "string")
      : [];
    if (!refs.includes(messageId)) refs.push(messageId);
    return {
      ...m,
      threadRefs: refs.slice(-20),
      threadSubject: m.threadSubject || subject || undefined,
    };
  });
  if (changed) writeAll(file, next);
}

// Cheap change token for polling and the live stream: the file's mtime plus
// size, so no message content is read.
export function messagesStamp(): string {
  try {
    const st = fs.statSync(messagesFile());
    return `${Math.round(st.mtimeMs)}-${st.size}`;
  } catch {
    return "0-0";
  }
}

// Archives or restores every message from one correspondent.
export function setConversationArchived(
  email: string,
  archived: boolean
): number {
  const file = messagesFile();
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return 0;
  }
  if (!Array.isArray(raw)) return 0;
  const target = email.toLowerCase();
  let changed = 0;
  const next = raw.map((entry) => {
    if (!entry || typeof entry !== "object") return entry;
    const m = entry as Record<string, unknown>;
    if (String(m.email ?? "").toLowerCase() !== target) return entry;
    changed++;
    const copy = { ...m };
    if (archived) copy.archived = true;
    else delete copy.archived;
    return copy;
  });
  if (changed > 0) writeAll(file, next);
  return changed;
}

// Message-IDs of everything already sent to an address, so a new mail can
// be threaded onto the conversation already in their mailbox.
export function threadStateFor(email: string): {
  refs: string[];
  subject?: string;
} {
  const target = email.toLowerCase();
  const refs: string[] = [];
  let subject: string | undefined;
  for (const m of getMessages()) {
    if (m.email.toLowerCase() !== target) continue;
    for (const r of m.threadRefs || []) {
      if (!refs.includes(r)) refs.push(r);
    }
    if (!subject && m.threadSubject) subject = m.threadSubject;
  }
  return { refs, subject };
}

// receivedAt is an ISO timestamp with millisecond precision — unique in
// practice for a personal site's contact volume.
export function deleteMessage(receivedAt: string): boolean {
  const file = messagesFile();
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return false;
  }
  if (!Array.isArray(raw)) return false;
  const next = raw.filter(
    (m) =>
      !(
        m &&
        typeof m === "object" &&
        (m as Record<string, unknown>).receivedAt === receivedAt
      )
  );
  if (next.length === raw.length) return false;
  writeAll(file, next);
  return true;
}

// Removes every message from one correspondent (the inbox deletes whole
// conversations, not individual cards).
export function deleteConversation(email: string): number {
  const file = messagesFile();
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return 0;
  }
  if (!Array.isArray(raw)) return 0;
  const target = email.toLowerCase();
  const next = raw.filter(
    (m) =>
      !(
        m &&
        typeof m === "object" &&
        String((m as Record<string, unknown>).email ?? "").toLowerCase() ===
          target
      )
  );
  const removed = raw.length - next.length;
  if (removed > 0) writeAll(file, next);
  return removed;
}
