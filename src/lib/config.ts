// Environment configuration.
//
// These values seed the settings the app runs on. Anything saved from the
// admin panel is written to data/settings.json and takes precedence from then
// on — so a deployment that never opens the admin can be driven entirely from
// the environment, and one that does use the admin keeps what it saved.

function num(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function list(value: string | undefined): string[] {
  return (value || "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

export const config = {
  // Git sources
  githubUsername: process.env.GITHUB_USERNAME || "",
  githubToken: process.env.GITHUB_TOKEN || "",
  gitlabUrl: process.env.GITLAB_URL || "",
  gitlabToken: process.env.GITLAB_TOKEN || "",
  gitlabPublicUrl:
    process.env.GITLAB_PUBLIC_URL || process.env.GITLAB_URL || "",
  linkedinUrl: process.env.LINKEDIN_URL || "",

  // Storage
  messagesFile: process.env.MESSAGES_FILE || "./data/messages.json",

  // Site
  siteTitle: process.env.SITE_TITLE || "",
  theme: process.env.THEME || "",
  featured: list(process.env.FEATURED_PROJECTS),
  ogSiteUrl: process.env.OG_SITE_URL || "",

  // Profile shown on the page
  profileName: process.env.PROFILE_NAME || "",
  profileHeadline: process.env.PROFILE_HEADLINE || "",
  profileLocation: process.env.PROFILE_LOCATION || "",
  profileAbout: process.env.PROFILE_ABOUT || "",

  // Mail
  contactTo: process.env.CONTACT_TO || "",
  smtpHost: process.env.SMTP_HOST || "",
  smtpPort: num(process.env.SMTP_PORT, 587),
  smtpUser: process.env.SMTP_USER || "",
  smtpPass: process.env.SMTP_PASS || "",
  smtpFrom: process.env.SMTP_FROM || "",
  imapHost: process.env.IMAP_HOST || "",
  imapPort: num(process.env.IMAP_PORT, 993),
  imapUser: process.env.IMAP_USER || "",
  imapPass: process.env.IMAP_PASS || "",

  // Update check. Empty values fall back to the upstream this project is
  // released from; a fork points these at its own repository.
  updatePlatform: process.env.UPDATE_PLATFORM || "",
  updateRepoUrl: process.env.UPDATE_REPO_URL || "",
  updateToken: process.env.UPDATE_TOKEN || "",

  // Behaviour
  retentionActiveMonths: num(process.env.RETENTION_ACTIVE_MONTHS, 24),
  retentionArchivedMonths: num(process.env.RETENTION_ARCHIVED_MONTHS, 12),
  releaseIntervalMins: num(process.env.RELEASE_INTERVAL_MINS, 30),
  newBadgeDays: num(process.env.NEW_BADGE_DAYS, 14),
  contactPerHour: num(process.env.CONTACT_PER_HOUR, 3),
  contactPerDay: num(process.env.CONTACT_PER_DAY, 10),
};
