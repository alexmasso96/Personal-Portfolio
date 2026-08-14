import Link from "next/link";
import type { Metadata } from "next";
import { getPortfolioData } from "@/lib/gitdata";
import { getSettings } from "@/lib/settings";
import { findAvatar } from "@/lib/avatar";
import { getPublishedPosts } from "@/lib/blog";
import { formatPostDate, formatRelative, isWithinDays } from "@/lib/dates";
import { readReleaseCache, pickRelease } from "@/lib/releases";
import { languageColor } from "@/lib/languageColors";
import { issueFormToken } from "@/lib/formGuard";
import Heatmap from "@/components/Heatmap";
import ActivityFeed from "@/components/ActivityFeed";
import ContactForm from "@/components/ContactForm";
import ProjectGrid, { type ProjectCard } from "@/components/ProjectGrid";
import SiteImage from "@/components/SiteImage";
import { GitHubIcon, GitLabIcon, LinkedInIcon } from "@/components/Icons";

export const dynamic = "force-dynamic";

function hostOf(url: string | undefined): string {
  try {
    return new URL(url || "").host;
  } catch {
    return "";
  }
}

// Declared here rather than in the layout: metadata is inherited, so a
// canonical set once at the root would make every page claim to be the home
// page. Each page states its own.
export async function generateMetadata(): Promise<Metadata> {
  const { og, siteTitle } = getSettings();
  if (!og.siteUrl) return {};
  // Page metadata replaces the layout's `alternates` wholesale, so the feed
  // link has to be repeated here rather than inherited.
  return {
    alternates: {
      canonical: "/",
      types: {
        "application/rss+xml": [{ url: "/feed.xml", title: siteTitle }],
      },
    },
  };
}

export default async function Home() {
  const data = await getPortfolioData();
  const settings = getSettings();
  const profile = settings.profile;
  const avatar = findAvatar();
  const aboutParagraphs = profile.about
    .split(/\r?\n\s*\r?\n/)
    .map((p) => p.trim())
    .filter(Boolean);
  const posts = getPublishedPosts();
  // Read once for the whole grid. This is a local file written by the
  // background job — no API call happens while rendering.
  const releaseRecords = settings.releases.enabled
    ? readReleaseCache().records
    : {};
  // A GitLab that is not gitlab.com is someone's own server — worth saying so
  // on the card, since running one is the point rather than a footnote.
  const cards: ProjectCard[] = data.projects.map((p) => {
    const release = pickRelease(releaseRecords, p);
    return {
      slug: p.slug,
      name: p.name,
      description: p.description,
      language: p.language,
      languageColor: languageColor(p.language),
      stars: p.stars,
      topics: p.topics ?? [],
      updatedLabel: `updated ${formatRelative(p.updatedAt)}`,
      updatedAt: p.updatedAt,
      sources: {
        github: Boolean(p.githubUrl),
        gitlab: Boolean(p.gitlabUrl),
        selfHostedGitlab:
          Boolean(p.gitlabUrl) && !/(^|\.)gitlab\.com$/i.test(hostOf(p.gitlabUrl)),
      },
      release: release
        ? {
            tag: release.tag,
            url: release.url,
            isNew: isWithinDays(
              release.publishedAt,
              settings.releases.newBadgeDays
            ),
          }
        : null,
    };
  });

  const githubAccounts = settings.githubAccounts.filter((a) => a.username);
  const gitlabAccounts = settings.gitlabAccounts.filter(
    (a) => a.publicUrl || a.url
  );

  // Person schema, built from the same profile the page renders. JSON.stringify
  // escapes quotes; the < replacement stops any value from closing this script
  // tag early.
  const personLd = {
    "@context": "https://schema.org",
    "@type": "Person",
    name: profile.name,
    ...(profile.headline ? { jobTitle: profile.headline } : {}),
    ...(profile.about ? { description: aboutParagraphs[0] || profile.about } : {}),
    ...(profile.location ? { address: profile.location } : {}),
    ...(settings.og.siteUrl ? { url: settings.og.siteUrl } : {}),
    ...(settings.og.siteUrl && avatar
      ? { image: `${settings.og.siteUrl}/api/avatar` }
      : {}),
    sameAs: [
      ...githubAccounts.map((a) => `https://github.com/${a.username}`),
      ...(settings.linkedinUrl ? [settings.linkedinUrl] : []),
    ],
    knowsAbout: profile.skills.slice(0, 20),
  };

  return (
    <main>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(personLd).replace(/</g, "\\u003c"),
        }}
      />
      <header className="hero">
        <div className="hero-top">
          <div className="hero-intro">
            <h1>{profile.name}</h1>
            <p className="hero-headline">{profile.headline}</p>
            {aboutParagraphs.map((text, i) => (
              <p className="tagline" key={i}>
                {text}
              </p>
            ))}
          </div>
          {avatar && (
            <SiteImage
              kind="avatar"
              className="hero-avatar"
              alt={`Portrait of ${profile.name}`}
              width={132}
              height={132}
              // Rendered at 132 CSS px, so 256w covers 2x displays and 512w
              // covers 3x; the browser picks, and never gets the original.
              sizes="132px"
            />
          )}
        </div>
        <div className="hero-links">
          {githubAccounts.length > 0 && (
            <span className="hero-link-group">
              {githubAccounts.map((a) => (
                <a
                  key={`gh-${a.username}`}
                  className="btn"
                  href={`https://github.com/${a.username}`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <GitHubIcon />
                  {a.label || (githubAccounts.length > 1 ? a.username : "GitHub")}
                </a>
              ))}
            </span>
          )}
          {gitlabAccounts.length > 0 && (
            <span className="hero-link-group">
              {gitlabAccounts.map((a, i) => (
                <a
                  key={`gl-${a.url}`}
                  className="btn"
                  href={`${a.publicUrl || a.url}/root`}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <GitLabIcon />
                  {a.label ||
                    (gitlabAccounts.length > 1 ? `GitLab ${i + 1}` : "GitLab")}
                </a>
              ))}
            </span>
          )}
          <span className="hero-link-group">
            {settings.linkedinUrl && (
              <a
                className="btn"
                href={settings.linkedinUrl}
                target="_blank"
                rel="noopener noreferrer"
              >
                <LinkedInIcon /> LinkedIn
              </a>
            )}
            <a className="btn primary" href="#contact">
              Get in touch
            </a>
          </span>
        </div>
      </header>

      {(profile.experience.length > 0 ||
        profile.education.length > 0 ||
        profile.skills.length > 0) && (
        <section id="about">
          <h2>About</h2>
          {profile.experience.length > 0 && (
            <div className="about-block">
              <h3 className="about-subhead">Experience</h3>
              {profile.experience.map((x, i) => (
                <div className="about-entry" key={i}>
                  <div className="about-entry-head">
                    <strong>{x.role}</strong>
                    <span className="about-period">{x.period}</span>
                  </div>
                  <span className="about-company">{x.company}</span>
                  {x.description && <p>{x.description}</p>}
                </div>
              ))}
            </div>
          )}
          {profile.education.length > 0 && (
            <div className="about-block">
              <h3 className="about-subhead">Education</h3>
              {profile.education.map((x, i) => (
                <div className="about-entry" key={i}>
                  <div className="about-entry-head">
                    <strong>{x.school}</strong>
                    <span className="about-period">{x.period}</span>
                  </div>
                  <span className="about-company">{x.qualification}</span>
                </div>
              ))}
            </div>
          )}
          {profile.skills.length > 0 && (
            <div className="about-block">
              <h3 className="about-subhead">Skills</h3>
              <div className="skill-tags">
                {profile.skills.map((s) => (
                  <span className="skill-tag" key={s}>
                    {s}
                  </span>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      <section id="projects">
        <h2>Projects</h2>
        <p className="section-sub">
          Live from GitHub and my self-hosted GitLab — click a card for the
          README, latest release, and downloads.
        </p>
        <ProjectGrid cards={cards} />
      </section>

      <section id="activity">
        <h2>Contribution activity</h2>
        <p className="section-sub">
          Combined commit history from GitHub
          {data.sources.gitlab ? " and my self-hosted GitLab instance" : ""}.
        </p>
        <Heatmap activity={data.activity} totalCommits={data.totalCommits} />
      </section>

      <section id="feed">
        <h2>Recent activity</h2>
        <p className="section-sub">
          Latest commits and releases across all my repositories.
        </p>
        <ActivityFeed feed={data.feed} />
      </section>

      {posts.length > 0 && (
        <section id="blog">
          <div className="section-head">
            <h2>Blog</h2>
            {posts.length > 3 && <Link href="/blog">All posts →</Link>}
          </div>
          <p className="section-sub">Notes, write-ups, and project stories.</p>
          <div className="post-list">
            {posts.slice(0, 3).map((p) => (
              <Link key={p.slug} href={`/blog/${p.slug}`} className="post-item">
                <div className="post-item-head">
                  <span className="post-item-title">{p.title}</span>
                  <time className="post-date" dateTime={p.createdAt}>
                    {formatPostDate(p.createdAt)}
                  </time>
                </div>
                {p.summary && <p className="post-summary">{p.summary}</p>}
              </Link>
            ))}
          </div>
        </section>
      )}

      <section id="contact">
        <h2>Contact</h2>
        <p className="section-sub">
          Want to work together or ask about a project? Drop me a message.
        </p>
        <ContactForm
          retentionMonths={settings.retention.activeMonths}
          formToken={issueFormToken()}
          maxNameChars={settings.contact.maxNameChars}
          maxMessageChars={settings.contact.maxMessageChars}
        />
      </section>

      {/* No privacy link here: the contact form carries one at the point it
          is relevant, and two links to the same page read as two policies. */}
      <footer>
        <span>© {new Date().getFullYear()} {profile.name}</span>
        <span>Built without shame in my lab.</span>
      </footer>
    </main>
  );
}
