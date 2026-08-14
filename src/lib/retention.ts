import fs from "fs";
import path from "path";
import { log } from "./log";
import { getSettings } from "./settings";
import { readRawMessages, replaceMessages } from "./messages";

// Automatic deletion of old contact messages. "Deleted" means removed from
// messages.json — never a hidden flag — because the privacy notice on the
// contact form promises the data is gone, and a soft delete would make that
// untrue.

export interface PurgeResult {
  deleted: number;
  at: string;
  skipped?: boolean;
}

interface RetentionState {
  lastPurgeAt: string;
}

function stateFile(): string {
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "retention.json");
}

function readState(): RetentionState {
  try {
    const raw = JSON.parse(fs.readFileSync(stateFile(), "utf8"));
    if (raw && typeof raw.lastPurgeAt === "string") return raw;
  } catch {
    // no state yet
  }
  return { lastPurgeAt: "" };
}

function writeState(state: RetentionState): void {
  const file = stateFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(state, null, 2), "utf8");
    fs.renameSync(tmp, file);
  } catch (e) {
    log.warn(`could not write retention state: ${(e as Error).message}`);
  }
}

// Calendar months, not 30-day blocks: "24 months" should mean the same date
// two years earlier.
function monthsAgo(months: number): number {
  const d = new Date();
  d.setMonth(d.getMonth() - months);
  return d.getTime();
}

// null, not 0, for anything unreadable. Zero is a real instant that is older
// than every cutoff, so returning it would make a message with a missing or
// malformed receivedAt look ancient and take its whole conversation with it.
function timeOf(value: unknown): number | null {
  const t = new Date(String(value ?? "")).getTime();
  return Number.isFinite(t) ? t : null;
}

export function purgeExpiredMessages(): PurgeResult {
  const at = new Date().toISOString();
  const { retention } = getSettings();
  const raw = readRawMessages();
  if (!raw.length) return { deleted: 0, at };

  // Group by correspondent: retention applies to a conversation, not to
  // individual messages, so one recent reply keeps the whole history.
  const conversations = new Map<string, Record<string, unknown>[]>();
  for (const entry of raw) {
    if (!entry || typeof entry !== "object") continue;
    const m = entry as Record<string, unknown>;
    const key = String(m.email ?? "").toLowerCase();
    const list = conversations.get(key);
    if (list) list.push(m);
    else conversations.set(key, [m]);
  }

  const guardCutoff = Date.now() - retention.guardUnreadDays * 86400_000;
  const expired = new Set<string>();

  for (const [, messages] of conversations) {
    // Archiving stamps every message in the conversation, so a later arrival
    // makes it active again — which is the behaviour you want.
    const archived = messages.every((m) => m.archived === true);
    const months = archived
      ? retention.archivedMonths
      : retention.activeMonths;
    if (!months || months <= 0) continue; // this rule is disabled

    // A conversation nobody can date cannot be judged expired. Keeping it
    // costs a little storage; deleting it destroys someone's message on the
    // strength of a corrupt field.
    let newest: number | null = null;
    for (const m of messages) {
      const t = timeOf(m.receivedAt);
      if (t !== null && (newest === null || t > newest)) newest = t;
    }
    if (newest === null) {
      log.warn("retention: conversation has no readable date, keeping it");
      continue;
    }
    if (newest >= monthsAgo(months)) continue; // still within the window

    if (retention.guardUnread) {
      const newestMsg = messages.find((m) => timeOf(m.receivedAt) === newest);
      const unread = newestMsg?.read !== true;
      if (unread && newest > guardCutoff) {
        log.debug("retention: keeping an expired conversation, still unread");
        continue;
      }
    }

    expired.add(String(messages[0].email ?? "").toLowerCase());
  }

  if (expired.size === 0) return { deleted: 0, at };

  const next = raw.filter((entry) => {
    if (!entry || typeof entry !== "object") return true;
    const m = entry as Record<string, unknown>;
    return !expired.has(String(m.email ?? "").toLowerCase());
  });
  const deleted = raw.length - next.length;
  replaceMessages(next);

  // Count and timestamp only. Logging any part of a message would defeat the
  // point of deleting it.
  log.info(JSON.stringify({ deleted, at }));
  return { deleted, at };
}

const DAY_MS = 24 * 60 * 60 * 1000;
let started = false;

// Once shortly after startup, then daily. The lease keeps the public and the
// admin container from rewriting messages.json at the same moment.
export function startRetentionSchedule(): void {
  if (started) return;
  started = true;

  const tick = () => {
    try {
      const state = readState();
      const age = state.lastPurgeAt
        ? Date.now() - new Date(state.lastPurgeAt).getTime()
        : Infinity;
      if (age >= DAY_MS * 0.9) {
        writeState({ lastPurgeAt: new Date().toISOString() });
        purgeExpiredMessages();
      }
    } catch (e) {
      log.error(`retention purge failed: ${(e as Error).message}`);
    }
    const t = setTimeout(tick, DAY_MS);
    if (typeof t.unref === "function") t.unref();
  };

  const first = setTimeout(tick, 10_000);
  if (typeof first.unref === "function") first.unref();
  log.info("retention schedule started");
}
