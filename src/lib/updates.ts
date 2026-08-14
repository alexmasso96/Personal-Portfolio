import fs from "fs";
import path from "path";
import { log } from "./log";
import { APP_VERSION } from "./appVersion";
import { getSettings, type UpdateSettings } from "./settings";

// "Is there a newer version of this app?" — answered from a file on the data
// volume, never from the request path. Only the admin container polls (see
// startUpdatePolling), so there is no lease to arbitrate here: the public site
// has no use for the answer and should not be talking to an upstream forge
// about it.
//
// The upstream is whatever the operator points at. A deployer who forked this
// repo points it at their own fork; someone tracking the original leaves the
// default alone. Nothing is checked until a URL is configured.

export interface UpdateRecord {
  checkedAt: string; // ISO; when the check last completed, ok or not
  tag: string; // upstream tag, verbatim ("v1.1.0")
  version: string; // tag with any leading v stripped ("1.1.0")
  name: string;
  notes: string; // release body, Markdown, truncated
  url: string;
  publishedAt: string;
  etag: string;
  error: string; // last failure, "" once a check succeeds
}

const EMPTY: UpdateRecord = {
  checkedAt: "",
  tag: "",
  version: "",
  name: "",
  notes: "",
  url: "",
  publishedAt: "",
  etag: "",
  error: "",
};

// Release bodies can be long. This is shown in a dialog, not archived, so a
// generous ceiling is enough to keep a pathological body out of the cache.
const MAX_NOTES = 20_000;

function updatesFile(): string {
  const override = process.env.UPDATES_FILE;
  if (override) return path.resolve(override);
  // Beside settings.json, like releases.json — lands on the same volume
  // without any deployment needing a new environment variable.
  const settingsPath = path.resolve(
    /*turbopackIgnore: true*/ process.env.SETTINGS_FILE ||
      "./data/settings.json"
  );
  return path.join(path.dirname(settingsPath), "updates.json");
}

export function readUpdateCache(): UpdateRecord {
  try {
    const raw = JSON.parse(
      fs.readFileSync(/*turbopackIgnore: true*/ updatesFile(), "utf8")
    ) as Record<string, unknown>;
    if (!raw || typeof raw !== "object") return EMPTY;
    const s = (k: string) => (typeof raw[k] === "string" ? (raw[k] as string) : "");
    return {
      checkedAt: s("checkedAt"),
      tag: s("tag"),
      version: s("version"),
      name: s("name"),
      notes: s("notes"),
      url: s("url"),
      publishedAt: s("publishedAt"),
      etag: s("etag"),
      error: s("error"),
    };
  } catch {
    return EMPTY;
  }
}

function writeUpdateCache(rec: UpdateRecord): void {
  const file = updatesFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(rec, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

// --- version comparison ---------------------------------------------------

// Tags in the wild are "1.2.3", "v1.2.3", "release-1.2.3", "1.2.3-rc1". Only
// the numeric core is compared; anything unparseable yields null, and a null
// on either side means "do not claim an update", because a false amber pill
// telling an operator to redeploy is worse than a missed notification.
export function parseVersion(value: string): number[] | null {
  const m = /(\d+)\.(\d+)(?:\.(\d+))?/.exec(value || "");
  if (!m) return null;
  return [Number(m[1]), Number(m[2]), Number(m[3] ?? 0)];
}

export function isNewer(candidate: string, current: string): boolean {
  const a = parseVersion(candidate);
  const b = parseVersion(current);
  if (!a || !b) return false;
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  // Equal cores. A pre-release ("1.2.0-rc1") is not newer than the release it
  // leads to, and an identical tag is obviously not newer either.
  return false;
}

export function stripTagPrefix(tag: string): string {
  return tag.replace(/^[^0-9]*/, "");
}

// --- fetching -------------------------------------------------------------

interface Parsed {
  api: string; // the "newest release" endpoint
  probe: string; // the repository itself, used to explain a 404
  headers: Record<string, string>;
  web: string;
}

// Turns the configured repository URL into the one API call that answers
// "what is the newest release?" for that platform.
function parseSource(s: UpdateSettings): Parsed | null {
  let u: URL;
  try {
    u = new URL(s.repoUrl);
  } catch {
    return null;
  }
  const repoPath = u.pathname.replace(/^\/+|\/+$/g, "").replace(/\.git$/, "");
  if (!repoPath) return null;

  if (s.platform === "github") {
    const headers: Record<string, string> = {
      Accept: "application/vnd.github+json",
      "User-Agent": "portfolio-site",
    };
    if (s.token) headers.Authorization = `Bearer ${s.token}`;
    return {
      api: `https://api.github.com/repos/${repoPath}/releases/latest`,
      probe: `https://api.github.com/repos/${repoPath}`,
      headers,
      web: `${u.origin}/${repoPath}`,
    };
  }

  // GitLab: the project is addressed by its URL-encoded full path, so no
  // numeric id has to be configured and a self-hosted instance works the same
  // as gitlab.com.
  const headers: Record<string, string> = {};
  if (s.token) headers["PRIVATE-TOKEN"] = s.token;
  const project = `${u.origin}/api/v4/projects/${encodeURIComponent(repoPath)}`;
  return {
    api: `${project}/releases?per_page=1`,
    probe: project,
    headers,
    web: `${u.origin}/${repoPath}`,
  };
}

interface GhRelease {
  tag_name: string;
  name: string | null;
  body: string | null;
  html_url: string;
  published_at: string;
  draft: boolean;
  prerelease: boolean;
}

interface GlRelease {
  tag_name: string;
  name: string | null;
  description: string | null;
  released_at: string;
  _links?: { self?: string };
}

// One conditional request. A 304 means the newest release is the one already
// cached, which costs no rate-limit quota — the same trick releases.ts uses.
export async function checkForUpdate(
  opts: { force?: boolean } = {}
): Promise<UpdateRecord> {
  const s = getSettings().updates;
  const cached = readUpdateCache();

  if (!s.enabled || !s.repoUrl) return cached;

  if (!opts.force && cached.checkedAt) {
    const age = Date.now() - new Date(cached.checkedAt).getTime();
    if (Number.isFinite(age) && age < s.intervalHours * 3_600_000) {
      return cached;
    }
  }

  const parsed = parseSource(s);
  if (!parsed) {
    const rec = {
      ...cached,
      checkedAt: new Date().toISOString(),
      error: "Update source is not a valid repository URL.",
    };
    writeUpdateCache(rec);
    return rec;
  }

  try {
    const headers = cached.etag
      ? { ...parsed.headers, "If-None-Match": cached.etag }
      : parsed.headers;
    const res = await fetch(parsed.api, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (res.status === 304) {
      const rec = { ...cached, checkedAt: new Date().toISOString(), error: "" };
      writeUpdateCache(rec);
      return rec;
    }

    // A 404 is ambiguous: the repository has no releases yet, or it is not
    // visible to us at all (wrong URL, private without a token, revoked
    // token). Those look identical here and must not: reporting "nothing
    // published" for a misconfigured source sends the operator hunting for a
    // release that was never being looked for. Ask after the repository
    // itself to tell the two apart — one extra request, only on this path.
    if (res.status === 404) {
      const probe = await fetch(parsed.probe, {
        headers: parsed.headers,
        cache: "no-store",
        signal: AbortSignal.timeout(10_000),
      });
      const rec: UpdateRecord = {
        ...EMPTY,
        checkedAt: new Date().toISOString(),
        error: probe.ok
          ? ""
          : `Cannot read ${s.repoUrl} (HTTP ${probe.status}). Check the URL, ` +
            `and the token if the repository is private.`,
      };
      writeUpdateCache(rec);
      return rec;
    }

    if (!res.ok) throw new Error(`${res.status} from ${parsed.api}`);

    let tag = "";
    let name = "";
    let notes = "";
    let url = "";
    let publishedAt = "";

    if (s.platform === "github") {
      const r = (await res.json()) as GhRelease;
      // /releases/latest does not return drafts, so this is belt and braces.
      // Stamp the check anyway: returning early without one would leave
      // checkedAt stale and re-poll on every tick instead of honouring the
      // configured interval.
      if (r.draft) {
        const rec = { ...cached, checkedAt: new Date().toISOString(), error: "" };
        writeUpdateCache(rec);
        return rec;
      }
      tag = r.tag_name || "";
      name = r.name || tag;
      notes = r.body || "";
      url = r.html_url || `${parsed.web}/releases/tag/${tag}`;
      publishedAt = r.published_at || "";
    } else {
      const list = (await res.json()) as GlRelease[];
      if (!Array.isArray(list) || !list.length) {
        const rec: UpdateRecord = {
          ...EMPTY,
          checkedAt: new Date().toISOString(),
        };
        writeUpdateCache(rec);
        return rec;
      }
      const r = list[0]; // newest first
      tag = r.tag_name || "";
      name = r.name || tag;
      notes = r.description || "";
      url = `${parsed.web}/-/releases/${encodeURIComponent(tag)}`;
      publishedAt = r.released_at || "";
    }

    const rec: UpdateRecord = {
      checkedAt: new Date().toISOString(),
      tag,
      version: stripTagPrefix(tag),
      name,
      notes: notes.slice(0, MAX_NOTES),
      url,
      publishedAt,
      etag: res.headers.get("etag") || "",
      error: "",
    };
    writeUpdateCache(rec);
    log.info(`update check: upstream is ${tag || "unreleased"}`);
    return rec;
  } catch (e) {
    // Keep whatever was cached. A bad minute upstream must not blank a
    // notification the operator has already been shown.
    const message = (e as Error).message;
    log.warn(`update check failed: ${message}`);
    const rec = {
      ...cached,
      checkedAt: new Date().toISOString(),
      error: message,
    };
    writeUpdateCache(rec);
    return rec;
  }
}

// What the admin UI needs in one object.
export interface UpdateStatus {
  current: string;
  latest: string;
  source: string; // where it is looking, so the dialog can say so
  platform: string;
  tag: string;
  name: string;
  notes: string;
  url: string;
  publishedAt: string;
  checkedAt: string;
  updateAvailable: boolean;
  configured: boolean;
  enabled: boolean;
  error: string;
}

export function getUpdateStatus(): UpdateStatus {
  const s = getSettings().updates;
  const rec = readUpdateCache();
  return {
    current: APP_VERSION,
    latest: rec.version,
    source: s.repoUrl,
    platform: s.platform,
    tag: rec.tag,
    name: rec.name,
    notes: rec.notes,
    url: rec.url,
    publishedAt: rec.publishedAt,
    checkedAt: rec.checkedAt,
    updateAvailable: s.enabled && isNewer(rec.version, APP_VERSION),
    configured: Boolean(s.repoUrl),
    enabled: s.enabled,
    error: rec.error,
  };
}

let started = false;

// Called from instrumentation.ts, and only in the admin container. The first
// run is deferred so startup never waits on network I/O, and each tick re-reads
// the interval so an admin change takes effect without a restart.
export function startUpdatePolling(): void {
  if (started) return;
  started = true;

  const tick = async () => {
    try {
      await checkForUpdate();
    } catch (e) {
      log.error(`update poll crashed: ${(e as Error).message}`);
    }
    schedule(Math.max(1, getSettings().updates.intervalHours) * 3_600_000);
  };

  const schedule = (ms: number) => {
    const t = setTimeout(tick, ms);
    if (typeof t.unref === "function") t.unref();
  };

  log.info("update polling started");
  schedule(20_000);
}
