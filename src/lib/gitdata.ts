import fs from "fs";
import path from "path";
import { log } from "./log";
import {
  getSettings,
  settingsSignature,
  type Settings,
  type GitHubAccount,
  type GitLabAccount,
} from "./settings";
import { slugify } from "./slug";

export { slugify };

export interface Project {
  name: string;
  slug: string;
  description: string;
  language: string | null;
  stars: number;
  isFork: boolean;
  githubUrl?: string;
  gitlabUrl?: string;
  githubRepo?: string; // "owner/repo"
  githubBranch?: string;
  gitlabId?: number;
  gitlabBranch?: string;
  gitlabApiUrl?: string; // API base of the account this project came from
  topics: string[];
  updatedAt: string;
}

export interface DayActivity {
  date: string; // YYYY-MM-DD
  count: number;
}

export interface FeedEvent {
  type: "commit" | "release";
  date: string; // ISO
  platform: "github" | "gitlab";
  projectName: string;
  projectSlug: string;
  title: string;
  url: string;
}

export interface ReleaseAsset {
  name: string;
  url: string;
  size?: number;
}

export interface ReleaseInfo {
  tag: string;
  name: string;
  notes: string; // markdown
  publishedAt: string;
  platform: "github" | "gitlab";
  url: string;
  assets: ReleaseAsset[];
}

export interface ProjectDetail {
  project: Project;
  readme: string | null; // raw markdown
  readmeSource: "github" | "gitlab" | null;
  latestRelease: ReleaseInfo | null;
}

export interface PortfolioData {
  projects: Project[];
  activity: DayActivity[];
  feed: FeedEvent[];
  totalCommits: number;
  sources: { github: boolean; gitlab: boolean };
  fetchedAt: string;
}

// Rendering never fetches. The background job calls refreshPortfolioData() and
// writes this file; pages read it. That keeps GitHub/GitLab off the request
// path entirely, and means the site keeps rendering the last known data when
// the APIs are unreachable — even across a restart, which an in-memory cache
// could not survive.

interface DiskCache {
  sig: string;
  fetchedAt: string;
  data: PortfolioData;
  details?: Record<string, ProjectDetail>; // by project slug
}

const EMPTY_DATA: PortfolioData = {
  projects: [],
  activity: [],
  feed: [],
  totalCommits: 0,
  sources: { github: false, gitlab: false },
  fetchedAt: "",
};

function cacheFile(): string {
  const override = process.env.GIT_CACHE_FILE;
  if (override) return path.resolve(override);
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "gitcache.json");
}

// Keyed on mtime so the public container picks up a refresh written by the
// admin container without re-parsing the file on every render.
let memo: { mtimeMs: number; cache: DiskCache } | null = null;

function readDiskCache(): DiskCache | null {
  const file = cacheFile();
  try {
    const st = fs.statSync(/*turbopackIgnore: true*/ file);
    if (memo && memo.mtimeMs === st.mtimeMs) return memo.cache;
    const parsed = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ file, "utf8")
    ) as DiskCache;
    if (!parsed || !parsed.data || !Array.isArray(parsed.data.projects)) {
      return null;
    }
    memo = { mtimeMs: st.mtimeMs, cache: parsed };
    return parsed;
  } catch {
    return null;
  }
}

function writeDiskCache(entry: DiskCache): void {
  const file = cacheFile();
  try {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const tmp = `${file}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(entry), "utf8");
    fs.renameSync(tmp, file);
    memo = null;
  } catch (e) {
    log.warn(`could not write git cache: ${(e as Error).message}`);
  }
}

export interface AvailableProject {
  name: string;
  platforms: ("github" | "gitlab")[];
  featured: boolean;
}

function sinceDate(): Date {
  const d = new Date();
  d.setDate(d.getDate() - 371);
  d.setHours(0, 0, 0, 0);
  return d;
}

function ghHeaders(
  account: GitHubAccount | undefined,
  accept = "application/vnd.github+json"
): Record<string, string> {
  const h: Record<string, string> = {
    Accept: accept,
    "User-Agent": "portfolio-site",
  };
  if (account?.token) h.Authorization = `Bearer ${account.token}`;
  return h;
}

function glHeaders(account: GitLabAccount): Record<string, string> {
  return { "PRIVATE-TOKEN": account.token };
}

// Find the account a project was fetched through, for readme/release calls.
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

async function fetchJson<T>(
  url: string,
  headers: Record<string, string>
): Promise<T> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!res.ok) throw new Error(`${res.status} ${url}`);
  return res.json() as Promise<T>;
}

async function fetchText(
  url: string,
  headers: Record<string, string>
): Promise<string | null> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10000) });
  if (!res.ok) return null;
  return res.text();
}

async function fetchPaginated<T>(
  urlBase: string,
  headers: Record<string, string>,
  maxPages = 10
): Promise<T[]> {
  const all: T[] = [];
  for (let page = 1; page <= maxPages; page++) {
    const sep = urlBase.includes("?") ? "&" : "?";
    const items = await fetchJson<T[]>(
      `${urlBase}${sep}per_page=100&page=${page}`,
      headers
    );
    all.push(...items);
    if (items.length < 100) break;
  }
  return all;
}

interface CommitRec {
  sha: string;
  date: string;
  message: string;
  url: string;
  platform: "github" | "gitlab";
  projectName: string;
  projectSlug: string;
}

interface GhRepo {
  name: string;
  description: string | null;
  language: string | null;
  stargazers_count: number;
  topics?: string[];
  fork: boolean;
  html_url: string;
  pushed_at: string;
  default_branch: string;
}

interface GhCommit {
  sha: string;
  html_url: string;
  commit: { author: { date: string }; message: string };
}

interface GhRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  published_at: string;
  html_url: string;
  draft: boolean;
  prerelease: boolean;
  assets: { name: string; size: number; browser_download_url: string }[];
}

interface GlProject {
  id: number;
  name: string;
  path: string;
  description: string | null;
  web_url: string;
  last_activity_at: string;
  topics?: string[];
  tag_list?: string[];
  default_branch: string | null;
}

interface GlCommit {
  id: string;
  title: string;
  message: string;
  committed_date: string;
  web_url: string;
}

interface GlRelease {
  tag_name: string;
  name: string | null;
  description: string | null;
  released_at: string;
  _links?: { self?: string };
  assets?: {
    links?: { name: string; url: string }[];
    sources?: { format: string; url: string }[];
  };
}

async function fetchGitHub(
  account: GitHubAccount,
  featuredNames: string[]
): Promise<{
  projects: Project[];
  commits: CommitRec[];
  releases: FeedEvent[];
}> {
  const repos = await fetchJson<GhRepo[]>(
    `https://api.github.com/users/${account.username}/repos?per_page=100`,
    ghHeaders(account)
  );
  const featured = repos.filter((r) => featuredNames.includes(r.name));
  const since = sinceDate().toISOString();
  const commits: CommitRec[] = [];
  const releases: FeedEvent[] = [];

  for (const repo of featured) {
    const slug = slugify(repo.name);
    try {
      const repoCommits = await fetchPaginated<GhCommit>(
        `https://api.github.com/repos/${account.username}/${repo.name}/commits?author=${account.username}&since=${since}`,
        ghHeaders(account)
      );
      for (const c of repoCommits) {
        commits.push({
          sha: c.sha,
          date: c.commit.author.date,
          message: c.commit.message.split("\n")[0],
          url: c.html_url,
          platform: "github",
          projectName: repo.name,
          projectSlug: slug,
        });
      }
    } catch {
      // repo may be empty (409) or rate-limited; skip
    }
    try {
      const repoReleases = await fetchJson<GhRelease[]>(
        `https://api.github.com/repos/${account.username}/${repo.name}/releases?per_page=20`,
        ghHeaders(account)
      );
      for (const r of repoReleases) {
        if (r.draft) continue;
        releases.push({
          type: "release",
          date: r.published_at,
          platform: "github",
          projectName: repo.name,
          projectSlug: slug,
          title: r.name || r.tag_name,
          url: r.html_url,
        });
      }
    } catch {
      // no releases; skip
    }
  }

  const projects: Project[] = featured.map((r) => ({
    name: r.name,
    slug: slugify(r.name),
    description: r.description || "",
    language: r.language,
    stars: r.stargazers_count,
    isFork: r.fork,
    topics: r.topics ?? [],
    githubUrl: r.html_url,
    githubRepo: `${account.username}/${r.name}`,
    githubBranch: r.default_branch,
    updatedAt: r.pushed_at,
  }));

  return { projects, commits, releases };
}

async function fetchGitLab(
  account: GitLabAccount,
  featuredNames: string[]
): Promise<{
  projects: Project[];
  commits: CommitRec[];
  releases: FeedEvent[];
}> {
  const featuredSlugs = new Set(featuredNames.map(slugify));
  const allGlProjects = await fetchJson<GlProject[]>(
    `${account.url}/api/v4/projects?membership=true&per_page=100`,
    glHeaders(account)
  );
  const glProjects = allGlProjects.filter((p) =>
    featuredSlugs.has(slugify(p.name))
  );
  const since = sinceDate().toISOString();
  const commits: CommitRec[] = [];
  const releases: FeedEvent[] = [];

  for (const p of glProjects) {
    const slug = slugify(p.name);
    try {
      const projCommits = await fetchPaginated<GlCommit>(
        `${account.url}/api/v4/projects/${p.id}/repository/commits?since=${since}&all=true`,
        glHeaders(account)
      );
      for (const c of projCommits) {
        commits.push({
          sha: c.id,
          date: c.committed_date,
          message: (c.title || c.message || "").split("\n")[0],
          url: c.web_url.replace(account.url, account.publicUrl),
          platform: "gitlab",
          projectName: p.name,
          projectSlug: slug,
        });
      }
    } catch {
      // empty repo or unreachable; skip
    }
    try {
      const projReleases = await fetchJson<GlRelease[]>(
        `${account.url}/api/v4/projects/${p.id}/releases`,
        glHeaders(account)
      );
      for (const r of projReleases) {
        releases.push({
          type: "release",
          date: r.released_at,
          platform: "gitlab",
          projectName: p.name,
          projectSlug: slug,
          title: r.name || r.tag_name,
          url: `${account.publicUrl}/root/${p.path}/-/releases/${r.tag_name}`,
        });
      }
    } catch {
      // no releases; skip
    }
  }

  const projects: Project[] = glProjects.map((p) => ({
    name: p.name,
    slug: slugify(p.name),
    description: p.description || "",
    language: null,
    stars: 0,
    isFork: false,
    // GitLab renamed tag_list to topics; older instances still send the former.
    topics: p.topics ?? p.tag_list ?? [],
    gitlabUrl: p.web_url.replace(account.url, account.publicUrl),
    gitlabId: p.id,
    gitlabBranch: p.default_branch || "main",
    gitlabApiUrl: account.url,
    updatedAt: p.last_activity_at,
  }));

  return { projects, commits, releases };
}

// Merge projects from every account (both platforms) by slug: the same repo
// mirrored on GitHub and GitLab becomes one card carrying both links.
function mergeProjects(all: Project[]): Project[] {
  const merged: Project[] = [];
  for (const p of all) {
    const match = merged.find((m) => m.slug === p.slug);
    if (!match) {
      merged.push({ ...p });
      continue;
    }
    match.githubUrl = match.githubUrl || p.githubUrl;
    match.githubRepo = match.githubRepo || p.githubRepo;
    match.githubBranch = match.githubBranch || p.githubBranch;
    if (match.gitlabId === undefined && p.gitlabId !== undefined) {
      match.gitlabUrl = p.gitlabUrl;
      match.gitlabId = p.gitlabId;
      match.gitlabBranch = p.gitlabBranch;
      match.gitlabApiUrl = p.gitlabApiUrl;
    }
    if (!match.description && p.description) match.description = p.description;
    for (const t of p.topics) {
      if (!match.topics.includes(t)) match.topics.push(t);
    }
    if (!match.language && p.language) match.language = p.language;
    match.stars = Math.max(match.stars, p.stars);
    if (new Date(p.updatedAt) > new Date(match.updatedAt)) {
      match.updatedAt = p.updatedAt;
    }
  }
  return merged.sort(
    (a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime()
  );
}

function buildActivity(commits: CommitRec[]): {
  activity: DayActivity[];
  totalCommits: number;
} {
  const seen = new Set<string>();
  const counts = new Map<string, number>();
  const start = sinceDate();

  for (const c of commits) {
    if (seen.has(c.sha)) continue;
    seen.add(c.sha);
    const d = new Date(c.date);
    if (d < start) continue;
    const key = d.toISOString().slice(0, 10);
    counts.set(key, (counts.get(key) || 0) + 1);
  }

  const activity: DayActivity[] = [];
  const cursor = new Date(start);
  const today = new Date();
  while (cursor <= today) {
    const key = cursor.toISOString().slice(0, 10);
    activity.push({ date: key, count: counts.get(key) || 0 });
    cursor.setDate(cursor.getDate() + 1);
  }

  return { activity, totalCommits: seen.size };
}

function buildFeed(
  commits: CommitRec[],
  releases: FeedEvent[],
  limit: number
): FeedEvent[] {
  const seen = new Set<string>();
  const events: FeedEvent[] = [];
  for (const c of commits) {
    if (seen.has(c.sha)) continue;
    seen.add(c.sha);
    events.push({
      type: "commit",
      date: c.date,
      platform: c.platform,
      projectName: c.projectName,
      projectSlug: c.projectSlug,
      title: c.message,
      url: c.url,
    });
  }
  events.push(...releases);
  return events
    .sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime())
    .slice(0, limit);
}

// Display order: position in the admin's featured list wins; anything not
// listed falls back to most-recently-updated. Applied on every call (not
// cached) so reordering takes effect without a refetch.
function orderProjects(projects: Project[], featured: string[]): Project[] {
  const order = new Map(featured.map((name, i) => [slugify(name), i]));
  return [...projects].sort((a, b) => {
    const ia = order.get(a.slug);
    const ib = order.get(b.slug);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime();
  });
}

// Read-only, synchronous in practice: this is what pages call. It never
// touches the network — if the cache is empty the site renders without
// projects until the background job fills it, which beats blocking a render
// on an API that may be slow or down.
export async function getPortfolioData(): Promise<PortfolioData> {
  const s = getSettings();
  const cached = readDiskCache();
  if (!cached) return EMPTY_DATA;
  return {
    ...cached.data,
    // Applied on every read, so reordering in the admin takes effect without
    // waiting for a refetch.
    projects: orderProjects(cached.data.projects, s.featured),
  };
}

// The fetching half, called only from the background job and from an explicit
// admin save — never while rendering.
export async function refreshPortfolioData(): Promise<PortfolioData | null> {
  const s = getSettings();
  const sig = settingsSignature(s);

  const ghAccounts = s.githubAccounts.filter((a) => a.username);
  const glAccounts = s.gitlabAccounts.filter((a) => a.url && a.token);

  const [ghSettled, glSettled] = await Promise.all([
    Promise.allSettled(ghAccounts.map((a) => fetchGitHub(a, s.featured))),
    Promise.allSettled(glAccounts.map((a) => fetchGitLab(a, s.featured))),
  ]);

  const ghOk = ghSettled
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);
  const glOk = glSettled
    .filter((r) => r.status === "fulfilled")
    .map((r) => r.value);

  const allCommits = [
    ...ghOk.flatMap((r) => r.commits),
    ...glOk.flatMap((r) => r.commits),
  ];
  const { activity, totalCommits } = buildActivity(allCommits);

  const feed = buildFeed(
    allCommits,
    [...ghOk.flatMap((r) => r.releases), ...glOk.flatMap((r) => r.releases)],
    s.feedLimit
  );

  const data: PortfolioData = {
    projects: orderProjects(
      mergeProjects([
        ...ghOk.flatMap((r) => r.projects),
        ...glOk.flatMap((r) => r.projects),
      ]),
      s.featured
    ),
    activity,
    feed,
    totalCommits,
    sources: {
      github: ghOk.length > 0,
      gitlab: glOk.length > 0,
    },
    fetchedAt: new Date().toISOString(),
  };

  // Only overwrite the cache when something actually answered. A total
  // failure must leave the last known good data in place rather than
  // replacing the site's content with nothing.
  if (data.sources.github || data.sources.gitlab) {
    // Project pages read their README and release notes from here too, so the
    // detail view never fetches either.
    const details: Record<string, ProjectDetail> = {};
    for (const project of data.projects) {
      try {
        details[project.slug] = await buildProjectDetail(project, s);
      } catch (e) {
        log.warn(
          `detail refresh failed for ${project.slug}: ${(e as Error).message}`
        );
      }
    }
    writeDiskCache({ sig, fetchedAt: data.fetchedAt, data, details });
    log.info(
      `git data refreshed: ${data.projects.length} projects, ` +
        `${data.totalCommits} commits`
    );
    return data;
  }

  log.warn("git data refresh produced nothing; keeping the previous cache");
  return null;
}

async function fetchGithubReadme(
  project: Project,
  s: Settings
): Promise<string | null> {
  if (!project.githubRepo) return null;
  return fetchText(
    `https://api.github.com/repos/${project.githubRepo}/readme`,
    ghHeaders(ghAccountFor(project, s), "application/vnd.github.raw+json")
  );
}

async function fetchGitlabReadme(
  project: Project,
  s: Settings
): Promise<string | null> {
  const account = glAccountFor(project, s);
  if (!project.gitlabId || !account) return null;
  const apiUrl = project.gitlabApiUrl || account.url;
  const branch = project.gitlabBranch || "main";
  return fetchText(
    `${apiUrl}/api/v4/projects/${project.gitlabId}/repository/files/README.md/raw?ref=${branch}`,
    glHeaders(account)
  );
}

async function fetchGithubLatestRelease(
  project: Project,
  s: Settings
): Promise<ReleaseInfo | null> {
  if (!project.githubRepo) return null;
  try {
    const r = await fetchJson<GhRelease>(
      `https://api.github.com/repos/${project.githubRepo}/releases/latest`,
      ghHeaders(ghAccountFor(project, s))
    );
    return {
      tag: r.tag_name,
      name: r.name || r.tag_name,
      notes: r.body || "",
      publishedAt: r.published_at,
      platform: "github",
      url: r.html_url,
      assets: r.assets.map((a) => ({
        name: a.name,
        url: a.browser_download_url,
        size: a.size,
      })),
    };
  } catch {
    return null;
  }
}

async function fetchGitlabLatestRelease(
  project: Project,
  s: Settings
): Promise<ReleaseInfo | null> {
  const account = glAccountFor(project, s);
  if (!project.gitlabId || !account) return null;
  const apiUrl = project.gitlabApiUrl || account.url;
  try {
    const releases = await fetchJson<GlRelease[]>(
      `${apiUrl}/api/v4/projects/${project.gitlabId}/releases`,
      glHeaders(account)
    );
    if (!releases.length) return null;
    const r = releases[0]; // GitLab returns newest first
    const links = (r.assets?.links || []).map((l) => ({
      name: l.name,
      url: l.url.replace(apiUrl, account.publicUrl),
    }));
    const sources = (r.assets?.sources || []).map((src) => ({
      name: `Source code (${src.format})`,
      url: src.url.replace(apiUrl, account.publicUrl),
    }));
    return {
      tag: r.tag_name,
      name: r.name || r.tag_name,
      notes: r.description || "",
      publishedAt: r.released_at,
      platform: "gitlab",
      url: `${account.publicUrl}/-/releases/${r.tag_name}`,
      assets: [...links, ...sources],
    };
  } catch {
    return null;
  }
}

async function buildProjectDetail(
  project: Project,
  s: Settings
): Promise<ProjectDetail> {
  const [ghReadme, glReadme, ghRelease, glRelease] = await Promise.all([
    fetchGithubReadme(project, s).catch(() => null),
    fetchGitlabReadme(project, s).catch(() => null),
    fetchGithubLatestRelease(project, s),
    fetchGitlabLatestRelease(project, s),
  ]);

  let readme: string | null = null;
  let readmeSource: "github" | "gitlab" | null = null;
  if (ghReadme) {
    readme = ghReadme;
    readmeSource = "github";
  } else if (glReadme) {
    readme = glReadme;
    readmeSource = "gitlab";
  }

  const latestRelease = ghRelease || glRelease;

  return { project, readme, readmeSource, latestRelease };
}

// Cache read only — the background refresh populates the details map.
export async function getProjectDetail(
  slug: string
): Promise<ProjectDetail | null> {
  const cached = readDiskCache();
  if (!cached) return null;
  const project = cached.data.projects.find((p) => p.slug === slug);
  if (!project) return null;
  return (
    cached.details?.[slug] ?? {
      project,
      readme: null,
      readmeSource: null,
      latestRelease: null,
    }
  );
}

export async function getAvailableProjects(): Promise<AvailableProject[]> {
  const s = getSettings();
  const featuredSlugs = new Set(s.featured.map(slugify));
  const map = new Map<
    string,
    { name: string; platforms: Set<"github" | "gitlab"> }
  >();

  for (const account of s.githubAccounts.filter((a) => a.username)) {
    try {
      const repos = await fetchJson<GhRepo[]>(
        `https://api.github.com/users/${account.username}/repos?per_page=100&sort=updated`,
        ghHeaders(account)
      );
      for (const r of repos) {
        const key = slugify(r.name);
        if (!map.has(key)) map.set(key, { name: r.name, platforms: new Set() });
        map.get(key)!.platforms.add("github");
      }
    } catch {
      // GitHub unreachable or rate-limited; skip
    }
  }

  for (const account of s.gitlabAccounts.filter((a) => a.url && a.token)) {
    try {
      const projs = await fetchJson<GlProject[]>(
        `${account.url}/api/v4/projects?membership=true&per_page=100`,
        glHeaders(account)
      );
      for (const p of projs) {
        const key = slugify(p.name);
        if (!map.has(key)) map.set(key, { name: p.name, platforms: new Set() });
        map.get(key)!.platforms.add("gitlab");
      }
    } catch {
      // GitLab unreachable; skip
    }
  }

  // Featured names that weren't discovered (e.g. missing token) still show, checked.
  for (const name of s.featured) {
    const key = slugify(name);
    if (!map.has(key)) map.set(key, { name, platforms: new Set() });
  }

  return [...map.values()]
    .map((v) => ({
      name: v.name,
      platforms: [...v.platforms],
      featured: featuredSlugs.has(slugify(v.name)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}
