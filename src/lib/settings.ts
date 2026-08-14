import fs from "fs";
import path from "path";
import { config } from "./config";
import { defaultProfile, type Profile } from "./profile";
import {
  DEFAULT_FEED_LIMIT,
  sanitizeTheme,
  sanitizeFeedLimit,
  type Theme,
} from "./themes";

export type { Profile } from "./profile";
export {
  THEMES,
  DEFAULT_FEED_LIMIT,
  MAX_FEED_LIMIT,
  sanitizeTheme,
  sanitizeFeedLimit,
  type Theme,
} from "./themes";

// Empty by default: a fresh deployment shows nothing until repos are picked
// in the admin or listed in FEATURED_PROJECTS. Shipping someone else's repo
// names as the default would be a strange first run.
export const DEFAULT_FEATURED: string[] = [];

export const MAX_ACCOUNTS = 10;

export interface GitHubAccount {
  label: string; // shown on the hero button; falls back to username
  username: string;
  token: string;
}

export interface GitLabAccount {
  label: string; // shown on the hero button; falls back to "GitLab"
  url: string; // API base URL (server-side)
  publicUrl: string; // visitor-facing URL for links
  token: string;
}

export interface SmtpConfig {
  host: string; // empty = email sending disabled
  port: number;
  user: string;
  pass: string;
  from: string; // falls back to user
}

// Reading conversations from the mailbox. user/pass fall back to the SMTP
// credentials at connect time (same account for most providers).
export interface ImapConfig {
  host: string; // empty = conversation view disabled
  port: number;
  user: string;
  pass: string;
}

// Which links the top navigation shows. `enabled` is the master switch;
// the per-section flags only matter while it is on.
export interface NavSettings {
  enabled: boolean;
  about: boolean;
  projects: boolean;
  activity: boolean;
  blog: boolean;
  contact: boolean;
}

// How the admin mailbox keeps itself up to date. New submissions arrive
// over a live stream; these timers control the periodic re-read that also
// refreshes the open conversation.
export interface InboxSettings {
  autoRefresh: boolean;
  fastIntervalSecs: number; // cadence right after a message arrives
  fastWindowMins: number; // how long the fast cadence lasts
  idleIntervalSecs: number; // background cadence after that
}

// Automatic acknowledgment sent to people who submit the contact form.
// {name} in subject or body is replaced with the sender's name.
export interface AutoReplySettings {
  enabled: boolean;
  subject: string;
  body: string;
}

// Abuse controls for the public contact form. Once the repo is public the
// form's exact shape is public too, so the honeypot alone is thin cover.
export interface CaptchaSettings {
  enabled: boolean;
  // Deliberately provider-agnostic: any service that accepts a POST of
  // {secret, response} and answers {"success": true} works, which covers the
  // common ones without naming any of them in the code.
  verifyUrl: string;
  secret: string;
  field: string; // the form field carrying the provider's token
}

export interface ContactSettings {
  perHour: number; // per IP; 0 disables
  perDay: number; // per IP; 0 disables
  minSubmitSeconds: number; // reject anything faster than a human
  maxMessageChars: number;
  maxNameChars: number;
  captcha: CaptchaSettings;
}

// How long contact messages are kept. A threshold of 0 disables that rule.
// Deleting means removing the message from messages.json — there is no
// soft-delete, because the privacy notice promises the data is gone.
export interface RetentionSettings {
  activeMonths: number; // conversations untouched for this long
  archivedMonths: number; // shorter window for archived conversations
  guardUnread: boolean; // keep conversations whose newest message is unread
  guardUnreadDays: number; // ...and newer than this
}

// Latest-release polling. The job runs in the background and writes
// releases.json; nothing here is read on the request path.
export interface ReleaseSettings {
  enabled: boolean;
  intervalMins: number; // how often the background job polls
  newBadgeDays: number; // a release younger than this shows a NEW badge
}

export const UPDATE_PLATFORMS = ["github", "gitlab"] as const;
export type UpdatePlatform = (typeof UPDATE_PLATFORMS)[number];

// Where this deployment looks for a newer version of itself. The default
// points at the repository this project is released from; a fork changes it to
// its own, and an operator who would rather not have the server talk to a
// forge at all turns it off.
export const DEFAULT_UPDATE_REPO_URL =
  "https://github.com/alexmasso96/Personal-Portfolio";

export interface UpdateSettings {
  enabled: boolean;
  platform: UpdatePlatform;
  repoUrl: string; // web URL of the repository, e.g. https://host/owner/name
  token: string; // only needed for a private or self-hosted source
  intervalHours: number;
}

export const OG_STYLES = ["large", "compact"] as const;
export type OgStyle = (typeof OG_STYLES)[number];

// How pasted links unfurl (Open Graph / Twitter cards).
export interface OgSettings {
  siteUrl: string; // public origin, e.g. https://example.com — needed for absolute image URLs
  title: string; // falls back to the site title
  description: string; // falls back to the profile-based description
  style: OgStyle; // large = big image card, compact = small thumbnail card
}

export interface Settings {
  siteTitle: string;
  githubAccounts: GitHubAccount[];
  gitlabAccounts: GitLabAccount[];
  linkedinUrl: string;
  featured: string[]; // checked projects, in display order
  theme: Theme;
  feedLimit: number;
  nav: NavSettings;
  og: OgSettings;
  contactTo: string; // destination for contact-form emails; empty = disabled
  smtp: SmtpConfig;
  imap: ImapConfig;
  autoReply: AutoReplySettings;
  inbox: InboxSettings;
  releases: ReleaseSettings;
  retention: RetentionSettings;
  contact: ContactSettings;
  updates: UpdateSettings;
  // Markdown shown on /privacy. Empty means the built-in notice, which
  // follows the configured retention thresholds — see lib/privacy.ts.
  privacyPolicy: string;
  profile: Profile;
}

// Long enough for a real policy, short enough that the settings file cannot
// be grown without bound from the panel.
export const MAX_PRIVACY_CHARS = 20_000;

function settingsFile(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
}

function defaults(): Settings {
  return {
    siteTitle: config.siteTitle || "Your Name — Portfolio",
    githubAccounts: [
      { label: "", username: config.githubUsername, token: config.githubToken },
    ],
    gitlabAccounts: [
      {
        label: "",
        url: config.gitlabUrl,
        publicUrl: config.gitlabPublicUrl,
        token: config.gitlabToken,
      },
    ],
    linkedinUrl: config.linkedinUrl,
    featured: config.featured.length ? config.featured : DEFAULT_FEATURED,
    theme: sanitizeTheme(config.theme) ?? "dark",
    feedLimit: DEFAULT_FEED_LIMIT,
    nav: {
      enabled: true,
      about: true,
      projects: true,
      activity: true,
      blog: true,
      contact: true,
    },
    og: {
      siteUrl: config.ogSiteUrl,
      title: "",
      description: "",
      style: "large",
    },
    contactTo: config.contactTo,
    smtp: {
      host: config.smtpHost,
      port: config.smtpPort,
      user: config.smtpUser,
      pass: config.smtpPass,
      from: config.smtpFrom,
    },
    imap: {
      host: config.imapHost,
      port: config.imapPort,
      user: config.imapUser,
      pass: config.imapPass,
    },
    inbox: {
      autoRefresh: true,
      fastIntervalSecs: 120,
      fastWindowMins: 15,
      idleIntervalSecs: 1800,
    },
    releases: {
      enabled: true,
      intervalMins: config.releaseIntervalMins,
      newBadgeDays: config.newBadgeDays,
    },
    contact: {
      perHour: config.contactPerHour,
      perDay: config.contactPerDay,
      minSubmitSeconds: 2,
      maxMessageChars: 5000,
      maxNameChars: 200,
      captcha: { enabled: false, verifyUrl: "", secret: "", field: "captchaToken" },
    },
    retention: {
      activeMonths: config.retentionActiveMonths,
      archivedMonths: config.retentionArchivedMonths,
      guardUnread: false,
      guardUnreadDays: 30,
    },
    privacyPolicy: "",
    updates: {
      enabled: true,
      platform:
        config.updatePlatform === "gitlab"
          ? "gitlab"
          : config.updatePlatform === "github"
            ? "github"
            : config.updateRepoUrl
              ? // A configured URL with no platform stated: gitlab.com and
                // self-hosted instances are both GitLab, github.com is not.
                /(^|\/\/)([^/]*\.)?github\.com\//.test(config.updateRepoUrl)
                ? "github"
                : "gitlab"
              : "github",
      repoUrl: config.updateRepoUrl || DEFAULT_UPDATE_REPO_URL,
      token: config.updateToken,
      intervalHours: 6,
    },
    autoReply: {
      enabled: false,
      subject: "Thanks for your message",
      body:
        "Hi {name},\n\nThanks for reaching out — your message arrived " +
        "safely and I'll get back to you as soon as I can.\n\n" +
        "This is an automatic confirmation.",
    },
    profile: {
      ...defaultProfile,
      ...(config.profileName ? { name: config.profileName } : {}),
      ...(config.profileHeadline ? { headline: config.profileHeadline } : {}),
      ...(config.profileLocation ? { location: config.profileLocation } : {}),
      ...(config.profileAbout ? { about: config.profileAbout } : {}),
    },
  };
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export function sanitizeGithubAccounts(v: unknown): GitHubAccount[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .map((x) => {
      const o = (x || {}) as Record<string, unknown>;
      return {
        label: str(o.label).trim().slice(0, 100),
        username: str(o.username).trim().slice(0, 100),
        token: str(o.token).trim().slice(0, 500),
      };
    })
    .filter((a) => a.username)
    .slice(0, MAX_ACCOUNTS);
}

export function sanitizeGitlabAccounts(v: unknown): GitLabAccount[] | null {
  if (!Array.isArray(v)) return null;
  return v
    .map((x) => {
      const o = (x || {}) as Record<string, unknown>;
      const url = str(o.url).trim().replace(/\/+$/, "").slice(0, 500);
      return {
        label: str(o.label).trim().slice(0, 100),
        url,
        publicUrl:
          str(o.publicUrl).trim().replace(/\/+$/, "").slice(0, 500) || url,
        token: str(o.token).trim().slice(0, 500),
      };
    })
    .filter((a) => a.url)
    .slice(0, MAX_ACCOUNTS);
}

function bool(v: unknown, fallback: boolean): boolean {
  return typeof v === "boolean" ? v : fallback;
}

export function sanitizeNav(v: unknown, base: NavSettings): NavSettings {
  const o = (v || {}) as Record<string, unknown>;
  return {
    enabled: bool(o.enabled, base.enabled),
    about: bool(o.about, base.about),
    projects: bool(o.projects, base.projects),
    activity: bool(o.activity, base.activity),
    blog: bool(o.blog, base.blog),
    contact: bool(o.contact, base.contact),
  };
}

export function sanitizeOg(v: unknown, base: OgSettings): OgSettings {
  const o = (v || {}) as Record<string, unknown>;
  let siteUrl = str(o.siteUrl).trim().replace(/\/+$/, "").slice(0, 500);
  // "example.com" is a valid intent but an invalid URL — give it a scheme
  // so metadataBase doesn't silently reject it.
  if (siteUrl && !/^https?:\/\//i.test(siteUrl)) {
    siteUrl = `https://${siteUrl}`;
  }
  return {
    siteUrl,
    title: str(o.title).trim().slice(0, 200),
    description: str(o.description).trim().slice(0, 500),
    style: OG_STYLES.includes(o.style as OgStyle)
      ? (o.style as OgStyle)
      : base.style,
  };
}

export function sanitizeImap(v: unknown, base: ImapConfig): ImapConfig {
  const o = (v || {}) as Record<string, unknown>;
  const port = Math.floor(Number(o.port));
  return {
    host: str(o.host).trim().slice(0, 200),
    port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : base.port,
    user: str(o.user).trim().slice(0, 200),
    pass: str(o.pass).slice(0, 500),
  };
}

function clampInt(v: unknown, min: number, max: number, base: number): number {
  const n = Math.floor(Number(v));
  if (!Number.isFinite(n)) return base;
  return Math.min(Math.max(n, min), max);
}

export function sanitizeInbox(v: unknown, base: InboxSettings): InboxSettings {
  const o = (v || {}) as Record<string, unknown>;
  return {
    autoRefresh: bool(o.autoRefresh, base.autoRefresh),
    // Floors keep a misconfigured value from hammering the server
    fastIntervalSecs: clampInt(o.fastIntervalSecs, 30, 3600, base.fastIntervalSecs),
    fastWindowMins: clampInt(o.fastWindowMins, 1, 240, base.fastWindowMins),
    idleIntervalSecs: clampInt(o.idleIntervalSecs, 300, 86400, base.idleIntervalSecs),
  };
}

export function sanitizeReleases(
  v: unknown,
  base: ReleaseSettings
): ReleaseSettings {
  const o = (v || {}) as Record<string, unknown>;
  return {
    enabled: bool(o.enabled, base.enabled),
    // Floor of 5 minutes: ETags make polling cheap, but not free.
    intervalMins: clampInt(o.intervalMins, 5, 1440, base.intervalMins),
    // 0 disables the badge without disabling the tag.
    newBadgeDays: clampInt(o.newBadgeDays, 0, 365, base.newBadgeDays),
  };
}

export function sanitizeUpdates(
  v: unknown,
  base: UpdateSettings
): UpdateSettings {
  const o = (v || {}) as Record<string, unknown>;
  const repoUrl = str(o.repoUrl).trim().replace(/\/+$/, "").slice(0, 500);
  return {
    enabled: bool(o.enabled, base.enabled),
    platform: UPDATE_PLATFORMS.includes(o.platform as UpdatePlatform)
      ? (o.platform as UpdatePlatform)
      : base.platform,
    // An empty URL is a valid choice: it switches the check off without
    // touching the enabled flag.
    repoUrl: o.repoUrl === undefined ? base.repoUrl : repoUrl,
    token: str(o.token).trim().slice(0, 500),
    // A floor of one hour; releases do not appear more often than that, and
    // this runs against someone else's rate limit.
    intervalHours: clampInt(o.intervalHours, 1, 168, base.intervalHours),
  };
}

export function sanitizeContact(
  v: unknown,
  base: ContactSettings
): ContactSettings {
  const o = (v || {}) as Record<string, unknown>;
  const c = (o.captcha || {}) as Record<string, unknown>;
  return {
    perHour: clampInt(o.perHour, 0, 10000, base.perHour),
    perDay: clampInt(o.perDay, 0, 100000, base.perDay),
    minSubmitSeconds: clampInt(o.minSubmitSeconds, 0, 3600, base.minSubmitSeconds),
    // A floor of 1 keeps a stray 0 from rejecting every message.
    maxMessageChars: clampInt(o.maxMessageChars, 1, 100000, base.maxMessageChars),
    maxNameChars: clampInt(o.maxNameChars, 1, 1000, base.maxNameChars),
    captcha: {
      enabled: bool(c.enabled, base.captcha.enabled),
      verifyUrl: str(c.verifyUrl).trim().slice(0, 500),
      secret: str(c.secret).slice(0, 500),
      field: str(c.field).trim().slice(0, 100) || base.captcha.field,
    },
  };
}

export function sanitizeRetention(
  v: unknown,
  base: RetentionSettings
): RetentionSettings {
  const o = (v || {}) as Record<string, unknown>;
  // A stored null arrives as 0 here, which is exactly the "rule disabled"
  // value; only an absent key falls back to the default.
  return {
    activeMonths: clampInt(o.activeMonths, 0, 1200, base.activeMonths),
    archivedMonths: clampInt(o.archivedMonths, 0, 1200, base.archivedMonths),
    guardUnread: bool(o.guardUnread, base.guardUnread),
    guardUnreadDays: clampInt(o.guardUnreadDays, 0, 3650, base.guardUnreadDays),
  };
}

export function sanitizeAutoReply(
  v: unknown,
  base: AutoReplySettings
): AutoReplySettings {
  const o = (v || {}) as Record<string, unknown>;
  return {
    enabled: bool(o.enabled, base.enabled),
    subject: str(o.subject).trim().slice(0, 200) || base.subject,
    body: str(o.body).slice(0, 4000) || base.body,
  };
}

export function sanitizeSmtp(v: unknown, base: SmtpConfig): SmtpConfig {
  const o = (v || {}) as Record<string, unknown>;
  const port = Math.floor(Number(o.port));
  return {
    host: str(o.host).trim().slice(0, 200),
    port: Number.isFinite(port) && port >= 1 && port <= 65535 ? port : base.port,
    user: str(o.user).trim().slice(0, 200),
    pass: str(o.pass).slice(0, 500),
    from: str(o.from).trim().slice(0, 320),
  };
}

// Settings saved before multi-account support carry flat fields; fold them
// into single-entry account arrays so an old settings.json keeps working.
function legacyGithubAccounts(
  saved: Record<string, unknown>,
  base: Settings
): GitHubAccount[] | null {
  if (saved.githubUsername === undefined && saved.githubToken === undefined) {
    return null;
  }
  return [
    {
      label: "",
      username:
        str(saved.githubUsername).trim() || base.githubAccounts[0].username,
      token:
        saved.githubToken === undefined
          ? base.githubAccounts[0].token
          : str(saved.githubToken),
    },
  ];
}

function legacyGitlabAccounts(
  saved: Record<string, unknown>,
  base: Settings
): GitLabAccount[] | null {
  if (
    saved.gitlabUrl === undefined &&
    saved.gitlabToken === undefined &&
    saved.gitlabPublicUrl === undefined
  ) {
    return null;
  }
  const url = str(saved.gitlabUrl).trim() || base.gitlabAccounts[0].url;
  return [
    {
      label: "",
      url,
      publicUrl: str(saved.gitlabPublicUrl).trim() || url,
      token:
        saved.gitlabToken === undefined
          ? base.gitlabAccounts[0].token
          : str(saved.gitlabToken),
    },
  ];
}

function mergeProfile(base: Profile, saved?: Partial<Profile>): Profile {
  if (!saved) return base;
  return {
    name: saved.name ?? base.name,
    headline: saved.headline ?? base.headline,
    location: saved.location ?? base.location,
    about: saved.about ?? base.about,
    experience: Array.isArray(saved.experience)
      ? saved.experience
      : base.experience,
    education: Array.isArray(saved.education)
      ? saved.education
      : base.education,
    skills: Array.isArray(saved.skills) ? saved.skills : base.skills,
  };
}

export function getSettings(): Settings {
  const base = defaults();
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(fs.readFileSync(settingsFile(), "utf8")) as Record<
      string,
      unknown
    >;
  } catch {
    return base;
  }
  return {
    siteTitle: str(saved.siteTitle).trim() || base.siteTitle,
    githubAccounts:
      sanitizeGithubAccounts(saved.githubAccounts) ??
      legacyGithubAccounts(saved, base) ??
      base.githubAccounts,
    gitlabAccounts:
      sanitizeGitlabAccounts(saved.gitlabAccounts) ??
      legacyGitlabAccounts(saved, base) ??
      base.gitlabAccounts,
    linkedinUrl: str(saved.linkedinUrl).trim() || base.linkedinUrl,
    featured: Array.isArray(saved.featured)
      ? (saved.featured as string[])
      : base.featured,
    theme: sanitizeTheme(saved.theme) ?? base.theme,
    feedLimit: sanitizeFeedLimit(saved.feedLimit) ?? base.feedLimit,
    nav: sanitizeNav(saved.nav, base.nav),
    og: sanitizeOg(saved.og, base.og),
    contactTo: str(saved.contactTo).trim(),
    smtp: sanitizeSmtp(saved.smtp, base.smtp),
    imap: sanitizeImap(saved.imap, base.imap),
    autoReply: sanitizeAutoReply(saved.autoReply, base.autoReply),
    inbox: sanitizeInbox(saved.inbox, base.inbox),
    releases: sanitizeReleases(saved.releases, base.releases),
    retention: sanitizeRetention(saved.retention, base.retention),
    contact: sanitizeContact(saved.contact, base.contact),
    updates: sanitizeUpdates(saved.updates, base.updates),
    privacyPolicy: str(saved.privacyPolicy).slice(0, MAX_PRIVACY_CHARS),
    profile: mergeProfile(base.profile, saved.profile as Partial<Profile>),
  };
}

export function saveSettings(next: Settings): void {
  const file = settingsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  // 0600: this file holds the API tokens and mail passwords.
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), { encoding: "utf8", mode: 0o600 });
  fs.chmodSync(tmp, 0o600);
  fs.renameSync(tmp, file);
}

// A stable fingerprint of the inputs that affect fetched git data. When any of
// these change, in-memory caches (even in the other container) must refetch.
export function settingsSignature(s: Settings): string {
  return JSON.stringify({
    gh: s.githubAccounts.map((a) => [a.username, a.token]),
    gl: s.gitlabAccounts.map((a) => [a.url, a.publicUrl, a.token]),
    f: [...s.featured].sort(),
    fl: s.feedLimit,
  });
}

export function adminEnabled(): boolean {
  return process.env.ADMIN_ENABLED === "true";
}

// Secrets are never sent to the browser. Each stored token or password is
// replaced by this sentinel; the admin form posts it back unchanged unless the
// operator actually typed a new value, and restoreSecrets swaps the stored
// value back in. An empty field still means "remove this credential".
export const SECRET_KEPT = "__KEEP_EXISTING__";

function maskSecret(value: string): string {
  return value ? SECRET_KEPT : "";
}

export function redactSettings(s: Settings): Settings {
  return {
    ...s,
    githubAccounts: s.githubAccounts.map((a) => ({
      ...a,
      token: maskSecret(a.token),
    })),
    gitlabAccounts: s.gitlabAccounts.map((a) => ({
      ...a,
      token: maskSecret(a.token),
    })),
    smtp: { ...s.smtp, pass: maskSecret(s.smtp.pass) },
    imap: { ...s.imap, pass: maskSecret(s.imap.pass) },
    contact: {
      ...s.contact,
      captcha: { ...s.contact.captcha, secret: maskSecret(s.contact.captcha.secret) },
    },
    updates: { ...s.updates, token: maskSecret(s.updates.token) },
  };
}

// Matched by identity (username / API URL) rather than position, so
// reordering or inserting an account cannot move a token onto the wrong one.
export function restoreSecrets(next: Settings, current: Settings): Settings {
  const gh = new Map(current.githubAccounts.map((a) => [a.username, a.token]));
  const gl = new Map(current.gitlabAccounts.map((a) => [a.url, a.token]));
  const keep = (incoming: string, stored: string | undefined) =>
    incoming === SECRET_KEPT ? stored ?? "" : incoming;

  return {
    ...next,
    githubAccounts: next.githubAccounts.map((a) => ({
      ...a,
      token: keep(a.token, gh.get(a.username)),
    })),
    gitlabAccounts: next.gitlabAccounts.map((a) => ({
      ...a,
      token: keep(a.token, gl.get(a.url)),
    })),
    smtp: { ...next.smtp, pass: keep(next.smtp.pass, current.smtp.pass) },
    imap: { ...next.imap, pass: keep(next.imap.pass, current.imap.pass) },
    contact: {
      ...next.contact,
      captcha: {
        ...next.contact.captcha,
        secret: keep(next.contact.captcha.secret, current.contact.captcha.secret),
      },
    },
    updates: {
      ...next.updates,
      token: keep(next.updates.token, current.updates.token),
    },
  };
}
