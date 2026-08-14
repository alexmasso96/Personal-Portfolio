import {
  getSettings,
  saveSettings,
  adminEnabled,
  sanitizeTheme,
  sanitizeFeedLimit,
  sanitizeGithubAccounts,
  sanitizeGitlabAccounts,
  sanitizeNav,
  sanitizeOg,
  sanitizeSmtp,
  sanitizeImap,
  sanitizeInbox,
  sanitizeAutoReply,
  sanitizeReleases,
  sanitizeRetention,
  sanitizeContact,
  sanitizeUpdates,
  MAX_PRIVACY_CHARS,
  redactSettings,
  restoreSecrets,
  type Settings,
} from "@/lib/settings";
import type {
  Profile,
  ExperienceItem,
  EducationItem,
} from "@/lib/profile";
import { runBackgroundRefresh } from "@/lib/releases";
import { log } from "@/lib/log";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function str(v: unknown, max = 2000): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

function strArray(v: unknown, max = 60): string[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => str(x, 120).trim())
    .filter(Boolean)
    .slice(0, max);
}

function experience(v: unknown): ExperienceItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => {
      const o = (x || {}) as Record<string, unknown>;
      return {
        role: str(o.role, 200).trim(),
        company: str(o.company, 200).trim(),
        period: str(o.period, 100).trim(),
        description: str(o.description, 1000).trim() || undefined,
      };
    })
    .filter((e) => e.role || e.company)
    .slice(0, 30);
}

function education(v: unknown): EducationItem[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((x) => {
      const o = (x || {}) as Record<string, unknown>;
      return {
        school: str(o.school, 200).trim(),
        qualification: str(o.qualification, 200).trim(),
        period: str(o.period, 100).trim(),
      };
    })
    .filter((e) => e.school || e.qualification)
    .slice(0, 30);
}

function profile(v: unknown): Profile {
  const o = (v || {}) as Record<string, unknown>;
  return {
    name: str(o.name, 200).trim(),
    headline: str(o.headline, 300).trim(),
    location: str(o.location, 200).trim(),
    about: str(o.about, 4000),
    experience: experience(o.experience),
    education: education(o.education),
    skills: strArray(o.skills),
  };
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  // Never hand the browser a token or a password.
  return Response.json(redactSettings(getSettings()));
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

  const current = getSettings();
  const submitted: Settings = {
    siteTitle: str(body.siteTitle, 200).trim() || current.siteTitle,
    githubAccounts:
      sanitizeGithubAccounts(body.githubAccounts) ?? current.githubAccounts,
    gitlabAccounts:
      sanitizeGitlabAccounts(body.gitlabAccounts) ?? current.gitlabAccounts,
    linkedinUrl: str(body.linkedinUrl, 500).trim(),
    featured: strArray(body.featured, 100),
    theme: sanitizeTheme(body.theme) ?? current.theme,
    feedLimit: sanitizeFeedLimit(body.feedLimit) ?? current.feedLimit,
    nav: sanitizeNav(body.nav, current.nav),
    og: sanitizeOg(body.og, current.og),
    contactTo: str(body.contactTo, 320).trim(),
    smtp: sanitizeSmtp(body.smtp, current.smtp),
    imap: sanitizeImap(body.imap, current.imap),
    inbox: sanitizeInbox(body.inbox, current.inbox),
    releases: sanitizeReleases(body.releases, current.releases),
    retention: sanitizeRetention(body.retention, current.retention),
    contact: sanitizeContact(body.contact, current.contact),
    updates: sanitizeUpdates(body.updates, current.updates),
    // Empty is meaningful — it restores the built-in notice — so this is not
    // defaulted back to the stored value the way a title would be.
    privacyPolicy: str(body.privacyPolicy, MAX_PRIVACY_CHARS),
    autoReply: sanitizeAutoReply(body.autoReply, current.autoReply),
    profile: profile(body.profile),
  };

  // Fields the operator did not touch come back as a sentinel; swap the
  // stored credentials back in before writing.
  const next = restoreSecrets(submitted, current);

  try {
    saveSettings(next);
  } catch (e) {
    return Response.json(
      { error: `Could not save settings: ${(e as Error).message}` },
      { status: 500 }
    );
  }

  // Accounts, tokens or the featured list may have changed, so the cached
  // project data is now stale. Kick a refresh but do not wait for it: this is
  // an explicit admin action, and the save must not hang on a slow API.
  void runBackgroundRefresh({ force: true }).catch((e) => {
    log.warn(`refresh after settings save failed: ${(e as Error).message}`);
  });

  return Response.json({ ok: true, settings: redactSettings(next) });
}
