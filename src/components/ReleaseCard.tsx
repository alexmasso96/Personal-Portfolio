"use client";

import { useState } from "react";
import type { ReleaseInfo } from "@/lib/gitdata";
import { GitHubIcon, GitLabIcon } from "./Icons";
import Markdown from "./Markdown";

function formatBytes(bytes?: number): string {
  if (!bytes) return "";
  const units = ["B", "KB", "MB", "GB"];
  let n = bytes;
  let u = 0;
  while (n >= 1024 && u < units.length - 1) {
    n /= 1024;
    u++;
  }
  return `${n.toFixed(n >= 10 || u === 0 ? 0 : 1)} ${units[u]}`;
}

export default function ReleaseCard({ release }: { release: ReleaseInfo }) {
  const [open, setOpen] = useState(false);
  const released = new Date(release.publishedAt).toLocaleDateString("en-GB", {
    year: "numeric",
    month: "long",
    day: "numeric",
  });

  return (
    <div className={`release-card${open ? " open" : ""}`}>
      <button
        className="release-toggle"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
      >
        <span className="release-toggle-main">
          <span className="release-tag">{release.tag}</span>
          <span className="release-name">{release.name}</span>
        </span>
        <span className="release-toggle-meta">
          <span className="release-date">{released}</span>
          {release.platform === "github" ? <GitHubIcon /> : <GitLabIcon />}
          <span className="release-chevron" aria-hidden>
            ▾
          </span>
        </span>
      </button>

      {open && (
        <div className="release-body">
          {release.notes ? (
            <div className="release-notes">
              <h4>Changelog</h4>
              <Markdown>{release.notes}</Markdown>
            </div>
          ) : (
            <p className="release-empty">No release notes.</p>
          )}

          {release.assets.length > 0 && (
            <div className="release-assets">
              <h4>Downloads</h4>
              <ul>
                {release.assets.map((a) => (
                  <li key={a.url}>
                    <a href={a.url} target="_blank" rel="noopener noreferrer">
                      <span className="asset-name">{a.name}</span>
                      {a.size ? (
                        <span className="asset-size">
                          {formatBytes(a.size)}
                        </span>
                      ) : null}
                    </a>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <a
            className="release-permalink"
            href={release.url}
            target="_blank"
            rel="noopener noreferrer"
          >
            View release on {release.platform === "github" ? "GitHub" : "GitLab"}
          </a>
        </div>
      )}
    </div>
  );
}
