import Link from "next/link";
import type { FeedEvent } from "@/lib/gitdata";
import { GitHubIcon, GitLabIcon } from "./Icons";

function relativeTime(iso: string): string {
  const then = new Date(iso).getTime();
  const diff = Date.now() - then;
  const day = 86400000;
  const days = Math.floor(diff / day);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 30) return `${days} days ago`;
  const months = Math.floor(days / 30);
  if (months === 1) return "a month ago";
  if (months < 12) return `${months} months ago`;
  const years = Math.floor(days / 365);
  return years === 1 ? "a year ago" : `${years} years ago`;
}

function CommitGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M11.93 8.5a4.002 4.002 0 0 1-7.86 0H.75a.75.75 0 0 1 0-1.5h3.32a4.002 4.002 0 0 1 7.86 0h3.32a.75.75 0 0 1 0 1.5Zm-1.43-.75a2.5 2.5 0 1 0-5 0 2.5 2.5 0 0 0 5 0Z" />
    </svg>
  );
}

function TagGlyph() {
  return (
    <svg viewBox="0 0 16 16" width="14" height="14" fill="currentColor" aria-hidden="true">
      <path d="M1 7.775V2.75C1 1.784 1.784 1 2.75 1h5.025c.464 0 .91.184 1.238.513l6.25 6.25a1.75 1.75 0 0 1 0 2.474l-5.026 5.026a1.75 1.75 0 0 1-2.474 0l-6.25-6.25A1.752 1.752 0 0 1 1 7.775Zm3.75-3.025a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />
    </svg>
  );
}

export default function ActivityFeed({ feed }: { feed: FeedEvent[] }) {
  if (!feed.length) {
    return <p className="section-sub">No recent activity to show yet.</p>;
  }
  return (
    <ol className="feed">
      {feed.map((e, i) => (
        <li key={`${e.url}-${i}`} className="feed-item">
          <span className={`feed-glyph ${e.type}`}>
            {e.type === "release" ? <TagGlyph /> : <CommitGlyph />}
          </span>
          <div className="feed-body">
            <div className="feed-line">
              <span className="feed-verb">
                {e.type === "release" ? "Released" : "Committed to"}
              </span>{" "}
              <Link href={`/projects/${e.projectSlug}`} className="feed-project">
                {e.projectName.replace(/[-_]/g, " ")}
              </Link>
              <span className="feed-platform" title={e.platform}>
                {e.platform === "github" ? <GitHubIcon /> : <GitLabIcon />}
              </span>
            </div>
            <a
              className="feed-title"
              href={e.url}
              target="_blank"
              rel="noopener noreferrer"
            >
              {e.title}
            </a>
          </div>
          <time className="feed-time" dateTime={e.date}>
            {relativeTime(e.date)}
          </time>
        </li>
      ))}
    </ol>
  );
}
