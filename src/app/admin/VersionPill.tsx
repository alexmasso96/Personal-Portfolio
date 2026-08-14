"use client";

import { useCallback, useEffect, useState } from "react";
import Markdown from "@/components/Markdown";

// The running version, always visible in the corner of the admin, and the
// dialog behind it: what is upstream, how to install it, and what changed.
//
// This reads a cache the background poll fills, so opening the admin never
// waits on a network call. "Check now" is the one path that fetches, and it is
// an explicit click.

interface UpdateStatus {
  current: string;
  latest: string;
  source: string;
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

function formatDay(iso: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export default function VersionPill() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [open, setOpen] = useState(false);
  const [checking, setChecking] = useState(false);

  const load = useCallback(async (force: boolean) => {
    if (force) setChecking(true);
    try {
      const res = await fetch("/api/admin/update", {
        method: force ? "POST" : "GET",
      });
      if (!res.ok) return;
      setStatus((await res.json()) as UpdateStatus);
    } catch {
      // Leave whatever is on screen: a failed status read is not worth an
      // error state in the corner of an otherwise working page.
    } finally {
      if (force) setChecking(false);
    }
  }, []);

  useEffect(() => {
    void load(false);
  }, [load]);

  // Escape closes the dialog, like the other admin popups.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  if (!status) return null;

  const available = status.updateAvailable;
  // Grey covers every case where the upstream version is simply not known:
  // checks switched off, no source, a failed check, or a source with nothing
  // published. Green is only claimed once a release has actually been read.
  const known = status.enabled && status.configured && !status.error && !!status.latest;
  const state = !known ? "unknown" : available ? "update" : "current";

  return (
    <>
      <button
        type="button"
        className={`version-pill ${state}`}
        onClick={() => setOpen(true)}
        aria-haspopup="dialog"
        title={
          state === "update"
            ? `Version ${status.current} — ${status.latest} is available`
            : state === "current"
              ? `Version ${status.current} — up to date`
              : `Version ${status.current} — no update information`
        }
      >
        <span className="version-pill-dot" aria-hidden="true" />
        v{status.current}
        {state === "update" && (
          <span className="version-pill-badge">{status.latest} available</span>
        )}
        {state === "unknown" && (
          <span className="version-pill-badge">unknown</span>
        )}
      </button>

      {open && (
        <div
          className="admin-modal-overlay"
          onClick={() => setOpen(false)}
          role="presentation"
        >
          <div
            className="admin-modal version-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="version-modal-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="admin-modal-head">
              <h3 id="version-modal-title">
                {available ? "Update available" : "Version"}
              </h3>
              <div className="admin-modal-head-actions">
                <button
                  className="btn"
                  onClick={() => void load(true)}
                  disabled={checking || !status.configured}
                >
                  {checking ? "Checking…" : "Check now"}
                </button>
                <button className="btn" onClick={() => setOpen(false)}>
                  Close
                </button>
              </div>
            </div>

            <div className="admin-modal-body">
              <div className="version-facts">
                <div>
                  <span className="version-fact-label">Running</span>
                  <strong>{status.current}</strong>
                </div>
                <div>
                  <span className="version-fact-label">Latest</span>
                  <strong className={available ? "version-fact-new" : undefined}>
                    {status.latest || "—"}
                  </strong>
                </div>
                {status.publishedAt && (
                  <div>
                    <span className="version-fact-label">Published</span>
                    <strong>{formatDay(status.publishedAt)}</strong>
                  </div>
                )}
              </div>

              {!status.enabled && (
                <p className="version-note">
                  Update checks are switched off. Turn them back on under{" "}
                  <strong>Updates</strong> below.
                </p>
              )}
              {status.enabled && !status.configured && (
                <p className="version-note">
                  No update source is set. Add the repository this deployment
                  tracks under <strong>Updates</strong> below.
                </p>
              )}
              {status.error && (
                <p className="version-note err">
                  Last check failed: {status.error}
                </p>
              )}
              {status.enabled &&
                status.configured &&
                !status.error &&
                !available &&
                status.latest && (
                  <p className="version-note">
                    This is the newest published release.
                  </p>
                )}
              {/* An em dash under Latest with nothing to explain it reads as a
                  bug. Say which source was read and that it has no release. */}
              {status.enabled &&
                status.configured &&
                !status.error &&
                !status.latest && (
                  <p className="version-note">
                    No published release found at the source below. If you
                    expected one, check that the URL points at the repository
                    this deployment tracks.
                  </p>
                )}
              {status.configured && (
                <p className="version-source">
                  Checking{" "}
                  <span className="version-source-name">
                    {status.platform === "github" ? "GitHub" : "GitLab"}
                  </span>{" "}
                  <code>{status.source}</code>
                </p>
              )}

              {available && (
                <>
                  <h4 className="version-h4">How to update</h4>
                  <p className="version-note">
                    On the host, in the directory you deployed from:
                  </p>
                  <pre className="version-steps">
                    <code>
                      {"git pull\ndocker compose up -d --build"}
                    </code>
                  </pre>
                  <p className="version-note">
                    The image rebuilds and both containers restart on it. Your{" "}
                    <code>data/</code> directory is untouched, so settings,
                    messages and images survive the upgrade — but read the notes
                    below first: a release that needs manual steps says so.
                  </p>
                </>
              )}

              {status.notes && (
                <>
                  <h4 className="version-h4">
                    {status.name || status.tag} release notes
                  </h4>
                  <div className="version-notes">
                    <Markdown>{status.notes}</Markdown>
                  </div>
                </>
              )}

              <p className="version-foot">
                {status.url && (
                  <a href={status.url} target="_blank" rel="noreferrer">
                    View the release
                  </a>
                )}
                {status.checkedAt && (
                  <span className="version-checked">
                    Last checked {formatDay(status.checkedAt)}
                  </span>
                )}
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
