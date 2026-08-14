"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { GitHubIcon, GitLabIcon, StarIcon } from "./Icons";

// One card per project. Everything shown here comes from the cache the
// background job writes — the component does no fetching and holds no state
// beyond the current filter.

export interface ProjectCard {
  slug: string;
  name: string;
  description: string;
  language: string | null;
  languageColor: string;
  stars: number;
  topics: string[];
  updatedLabel: string;
  updatedAt: string;
  sources: { github: boolean; gitlab: boolean; selfHostedGitlab: boolean };
  release: { tag: string; url: string; isNew: boolean } | null;
}

// The filter only earns its space once the list is long enough to be worth
// narrowing; below that it is noise.
const FILTER_THRESHOLD = 6;

export default function ProjectGrid({ cards }: { cards: ProjectCard[] }) {
  const [active, setActive] = useState<string | null>(null);

  const filters = useMemo(() => {
    const counts = new Map<string, number>();
    for (const c of cards) {
      const terms = new Set<string>();
      if (c.language) terms.add(c.language);
      for (const t of c.topics) terms.add(t);
      for (const t of terms) counts.set(t, (counts.get(t) || 0) + 1);
    }
    // Anything shared by at least two projects; a filter that matches one card
    // is just a slower way of reading the list.
    return [...counts.entries()]
      .filter(([, n]) => n > 1)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([term]) => term);
  }, [cards]);

  const shown = active
    ? cards.filter(
        (c) => c.language === active || c.topics.includes(active)
      )
    : cards;

  const showFilters = cards.length > FILTER_THRESHOLD && filters.length > 0;

  return (
    <>
      {showFilters && (
        <div className="project-filters" role="group" aria-label="Filter projects">
          <button
            type="button"
            className={`filter-chip${active === null ? " is-active" : ""}`}
            aria-pressed={active === null}
            onClick={() => setActive(null)}
          >
            All {cards.length}
          </button>
          {filters.map((term) => (
            <button
              key={term}
              type="button"
              className={`filter-chip${active === term ? " is-active" : ""}`}
              aria-pressed={active === term}
              onClick={() => setActive(active === term ? null : term)}
            >
              {term}
            </button>
          ))}
        </div>
      )}

      <div className="project-grid">
        {shown.map((p) => (
          // A container, not a link: the release tag is its own anchor to a
          // different destination, and anchors cannot nest. The project link
          // stretches over the card instead, so clicking anywhere still works.
          <article key={p.slug} className="project-card">
            <Link href={`/projects/${p.slug}`} className="project-card-link">
              <span className="project-card-name">
                {p.name.replace(/[-_]/g, " ")}
              </span>
              {p.description && (
                <span className="project-card-desc">{p.description}</span>
              )}
            </Link>

            {p.topics.length > 0 && (
              <span className="project-card-topics">
                {p.topics.slice(0, 4).map((t) => (
                  <span className="topic-tag" key={t}>
                    {t}
                  </span>
                ))}
              </span>
            )}

            <span className="project-card-meta">
              {p.language && (
                <span className="project-card-lang">
                  <span
                    className="lang-dot"
                    style={{ background: p.languageColor }}
                    aria-hidden="true"
                  />
                  {p.language}
                </span>
              )}
              {p.stars > 0 && (
                <span className="project-card-stars">
                  <StarIcon />
                  {p.stars}
                </span>
              )}
              <time className="project-card-updated" dateTime={p.updatedAt}>
                {p.updatedLabel}
              </time>
              {p.release && (
                <a
                  className="project-card-release"
                  href={p.release.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  title={`Release ${p.release.tag} — opens in a new tab`}
                >
                  <span className="project-card-tag">{p.release.tag}</span>
                  {p.release.isNew && <span className="release-badge">NEW</span>}
                </a>
              )}
              <span className="project-card-icons">
                {p.sources.github && (
                  <span className="source-chip" title="Hosted on GitHub">
                    <GitHubIcon />
                  </span>
                )}
                {p.sources.gitlab && (
                  <span
                    className={`source-chip${
                      p.sources.selfHostedGitlab ? " is-self-hosted" : ""
                    }`}
                    title={
                      p.sources.selfHostedGitlab
                        ? "Hosted on my own GitLab server"
                        : "Hosted on GitLab"
                    }
                  >
                    <GitLabIcon />
                    {p.sources.selfHostedGitlab && (
                      <span className="source-chip-label">self-hosted</span>
                    )}
                  </span>
                )}
              </span>
            </span>
          </article>
        ))}
      </div>

      {shown.length === 0 && (
        <p className="section-sub">No projects match that filter.</p>
      )}
    </>
  );
}
