import fs from "fs";
import path from "path";
import { log } from "./log";
import {
  getSettings,
  type Settings,
  type GitHubAccount,
  type GitLabAccount,
} from "./settings";
import {
  getPortfolioData,
  refreshPortfolioData,
  type Project,
} from "./gitdata";

// Latest-release data for the project cards, kept in a file on the data volume
// and refreshed by a background job. Nothing here may be called while rendering
// a page: the site reads the cache, the job fills it.
//
// Every request carries If-None-Match with the stored ETag. A 304 costs no
// rate-limit quota, which is what makes polling on a short interval affordable
// against GitHub's 60/hour unauthenticated budget.

export interface ReleaseRecord {
  repoKey: string; // "github:owner/name" | "gitlab:host/id"
  tag: string;
  name: string;
  publishedAt: string; // ISO; "" when the source is a bare tag with no date
  url: string;
  etag: string;
  fetchedAt: string;
}

interface ReleaseCache {
  lastRunAt: string;
  records: Record<string, ReleaseRecord>;
}

const EMPTY: ReleaseCache = { lastRunAt: "", records: {} };

function releasesFile(): string {
  const override = process.env.RELEASES_FILE;
  if (override) return path.resolve(override);
  // Sits beside settings.json so it lands on the same volume without any
  // deployment needing a new environment variable.
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "releases.json");
}

export function readReleaseCache(): ReleaseCache {
  let raw: unknown;
  try {
    raw = JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ releasesFile(), "utf8"));
  } catch {
    return EMPTY;
  }
  if (!raw || typeof raw !== "object") return EMPTY;
  const o = raw as Record<string, unknown>;
  const records = (o.records || {}) as Record<string, ReleaseRecord>;
  return {
    lastRunAt: typeof o.lastRunAt === "string" ? o.lastRunAt : "",
    records: records && typeof records === "object" ? records : {},
  };
}

function writeReleaseCache(cache: ReleaseCache): void {
  const file = releasesFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(cache, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

export function githubKey(repo: string): string {
  return `github:${repo}`;
}

export function gitlabKey(apiUrl: string, id: number): string {
  let host = apiUrl;
  try {
    host = new URL(apiUrl).host;
  } catch {
    // not a parseable URL — the raw value still keys consistently
  }
  return `gitlab:${host}/${id}`;
}

// The card shows one release per project. A project mirrored on both platforms
// prefers GitHub, matching how getProjectDetail picks its release.
export function releaseKeysFor(project: Project): string[] {
  const keys: string[] = [];
  if (project.githubRepo) keys.push(githubKey(project.githubRepo));
  if (project.gitlabId !== undefined && project.gitlabApiUrl) {
    keys.push(gitlabKey(project.gitlabApiUrl, project.gitlabId));
  }
  return keys;
}

export function pickRelease(
  cache: Record<string, ReleaseRecord>,
  project: Project
): ReleaseRecord | null {
  for (const key of releaseKeysFor(project)) {
    const rec = cache[key];
    if (rec && rec.tag) return rec;
  }
  return null;
}

// --- fetching -------------------------------------------------------------

type FetchOutcome =
  | { status: "ok"; record: Omit<ReleaseRecord, "repoKey" | "fetchedAt"> }
  | { status: "unchanged" }
  | { status: "none" };

function logRateLimit(platform: string, res: Response): void {
  const remaining =
    res.headers.get("x-ratelimit-remaining") ??
    res.headers.get("ratelimit-remaining");
  if (remaining !== null) {
    log.debug(`${platform} rate limit remaining: ${remaining}`);
  }
}

async function conditionalGet(
  url: string,
  headers: Record<string, string>,
  etag: string | undefined,
  platform: string
): Promise<Response> {
  const res = await fetch(url, {
    headers: etag ? { ...headers, "If-None-Match": etag } : headers,
    cache: "no-store",
    signal: AbortSignal.timeout(10000),
  });
  logRateLimit(platform, res);
  return res;
}

interface GhRelease {
  tag_name: string;
  name: string | null;
  published_at: string;
  html_url: string;
  draft: boolean;
}

interface GhTag {
  name: string;
}

async function fetchGithubRelease(
  account: GitHubAccount | undefined,
  repo: string,
  etag: string | undefined
): Promise<FetchOutcome> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "portfolio-site",
  };
  if (account?.token) headers.Authorization = `Bearer ${account.token}`;

  const res = await conditionalGet(
    `https://api.github.com/repos/${repo}/releases/latest`,
    headers,
    etag,
    "github"
  );

  if (res.status === 304) return { status: "unchanged" };

  if (res.status === 404) {
    // No published release. Fall back to the newest tag, which carries no
    // date of its own — the card then shows the tag without a NEW badge.
    const tagRes = await fetch(
      `https://api.github.com/repos/${repo}/tags?per_page=1`,
      { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }
    );
    logRateLimit("github", tagRes);
    if (!tagRes.ok) throw new Error(`${tagRes.status} tags ${repo}`);
    const tags = (await tagRes.json()) as GhTag[];
    if (!tags.length) return { status: "none" };
    return {
      status: "ok",
      record: {
        tag: tags[0].name,
        name: tags[0].name,
        publishedAt: "",
        url: `https://github.com/${repo}/releases/tag/${tags[0].name}`,
        etag: "",
      },
    };
  }

  if (!res.ok) throw new Error(`${res.status} releases/latest ${repo}`);

  const r = (await res.json()) as GhRelease;
  if (r.draft) return { status: "none" };
  return {
    status: "ok",
    record: {
      tag: r.tag_name,
      name: r.name || r.tag_name,
      publishedAt: r.published_at,
      url: r.html_url,
      etag: res.headers.get("etag") || "",
    },
  };
}

interface GlRelease {
  tag_name: string;
  name: string | null;
  released_at: string;
}

interface GlTag {
  name: string;
  commit?: { created_at?: string };
}

async function fetchGitlabRelease(
  account: GitLabAccount,
  project: Project,
  etag: string | undefined
): Promise<FetchOutcome> {
  const apiUrl = project.gitlabApiUrl || account.url;
  const id = project.gitlabId!;
  const headers = { "PRIVATE-TOKEN": account.token };
  // Visitor-facing base for links; the API host may be LAN-only.
  const webBase = project.gitlabUrl || `${account.publicUrl}/${id}`;

  const res = await conditionalGet(
    `${apiUrl}/api/v4/projects/${id}/releases?per_page=1`,
    headers,
    etag,
    "gitlab"
  );

  if (res.status === 304) return { status: "unchanged" };
  if (!res.ok) throw new Error(`${res.status} releases ${id}`);

  const releases = (await res.json()) as GlRelease[];
  if (releases.length) {
    const r = releases[0]; // GitLab returns newest first
    return {
      status: "ok",
      record: {
        tag: r.tag_name,
        name: r.name || r.tag_name,
        publishedAt: r.released_at,
        url: `${webBase}/-/releases/${r.tag_name}`,
        etag: res.headers.get("etag") || "",
      },
    };
  }

  const tagRes = await fetch(
    `${apiUrl}/api/v4/projects/${id}/repository/tags?per_page=1`,
    { headers, cache: "no-store", signal: AbortSignal.timeout(10000) }
  );
  logRateLimit("gitlab", tagRes);
  if (!tagRes.ok) throw new Error(`${tagRes.status} tags ${id}`);
  const tags = (await tagRes.json()) as GlTag[];
  if (!tags.length) return { status: "none" };
  return {
    status: "ok",
    record: {
      tag: tags[0].name,
      name: tags[0].name,
      publishedAt: tags[0].commit?.created_at || "",
      url: `${webBase}/-/tags/${tags[0].name}`,
      etag: "",
    },
  };
}

function ghAccountFor(
  project: Project,
  s: Settings
): GitHubAccount | undefined {
  const owner = project.githubRepo?.split("/")[0];
  return (
    s.githubAccounts.find((a) => a.username === owner) ?? s.githubAccounts[0]
  );
}

function glAccountFor(
  project: Project,
  s: Settings
): GitLabAccount | undefined {
  return (
    s.gitlabAccounts.find((a) => a.url === project.gitlabApiUrl) ??
    s.gitlabAccounts[0]
  );
}

// --- the job --------------------------------------------------------------

export interface RefreshResult {
  updated: number;
  unchanged: number;
  failed: number;
  skipped: boolean;
}

// The whole background pass: refresh the project list and, unless release tags
// are switched off, the latest release for each project. This is the only code
// in the app that talks to GitHub or GitLab outside an explicit admin action.
export async function runBackgroundRefresh(
  opts: { force?: boolean } = {}
): Promise<RefreshResult> {
  const idle: RefreshResult = {
    updated: 0,
    unchanged: 0,
    failed: 0,
    skipped: true,
  };
  const s = getSettings();
  const cache = readReleaseCache();

  // Both the public and the admin container run this job against one shared
  // file. Claiming the interval before fetching means the second one sees a
  // fresh lastRunAt and stands down, so upstream sees one poll, not two.
  if (!opts.force && cache.lastRunAt) {
    const age = Date.now() - new Date(cache.lastRunAt).getTime();
    if (Number.isFinite(age) && age < s.releases.intervalMins * 60_000 * 0.9) {
      return idle;
    }
  }
  cache.lastRunAt = new Date().toISOString();
  writeReleaseCache(cache);

  // Refresh the project list in the same pass — it is the only place either
  // API is called, and the release lookups below need the project identities.
  // Falls back to the cached list when the refresh itself fails.
  const data = (await refreshPortfolioData()) ?? (await getPortfolioData());
  const now = () => new Date().toISOString();
  let updated = 0;
  let unchanged = 0;
  let failed = 0;

  if (!s.releases.enabled) {
    writeReleaseCache(cache);
    return { updated, unchanged, failed, skipped: false };
  }

  for (const project of data.projects) {
    const key = releaseKeysFor(project)[0];
    if (!key) continue;
    const prev = cache.records[key];
    try {
      const outcome = key.startsWith("github:")
        ? await fetchGithubRelease(
            ghAccountFor(project, s),
            project.githubRepo!,
            prev?.etag || undefined
          )
        : await fetchGitlabRelease(
            glAccountFor(project, s)!,
            project,
            prev?.etag || undefined
          );

      if (outcome.status === "unchanged") {
        // 304: nothing about the release changed, only when we last looked.
        if (prev) cache.records[key] = { ...prev, fetchedAt: now() };
        unchanged++;
      } else if (outcome.status === "ok") {
        cache.records[key] = {
          repoKey: key,
          ...outcome.record,
          fetchedAt: now(),
        };
        updated++;
      } else if (!prev) {
        // Nothing published and nothing cached — leave the key absent so the
        // card renders no tag element at all.
        unchanged++;
      }
    } catch (e) {
      // Keep whatever was cached: a bad minute upstream must not blank the
      // site's release tags.
      failed++;
      log.warn(
        `release refresh failed for ${key}: ${(e as Error).message}` +
          (prev ? ` (serving cached ${prev.tag})` : "")
      );
    }
  }

  writeReleaseCache(cache);
  log.info(
    `release refresh: ${updated} updated, ${unchanged} unchanged, ${failed} failed`
  );
  return { updated, unchanged, failed, skipped: false };
}

async function backfillImageDerivatives(): Promise<void> {
  try {
    const { findSiteImage } = await import("./avatar");
    const { findDerivatives, generateDerivatives } = await import(
      "./imageDerivatives"
    );
    const fs = await import("fs");
    for (const kind of ["avatar", "og-image"] as const) {
      const original = findSiteImage(kind);
      if (!original) continue;
      if (findDerivatives(kind).length > 0) continue;
      await generateDerivatives(kind, fs.readFileSync(original.path));
    }
  } catch (e) {
    log.warn(`image derivative backfill failed: ${(e as Error).message}`);
  }
}

let started = false;

// Called from instrumentation.ts once per server process. The first run is
// deferred a few seconds so server startup is never blocked on network I/O,
// and each tick re-reads the interval so an admin change takes effect without
// a restart.
export function startReleasePolling(): void {
  if (started) return;
  started = true;

  const tick = async () => {
    try {
      await runBackgroundRefresh();
    } catch (e) {
      log.error(`background refresh crashed: ${(e as Error).message}`);
    }
    schedule(getSettings().releases.intervalMins * 60_000);
  };

  const schedule = (ms: number) => {
    const t = setTimeout(tick, ms);
    // Never hold the process open for a timer.
    if (typeof t.unref === "function") t.unref();
  };

  // Images uploaded before derivatives existed have none; top them up once at
  // startup so an existing deployment does not have to re-upload anything.
  void backfillImageDerivatives();

  log.info("release polling started");
  schedule(5_000);
}
