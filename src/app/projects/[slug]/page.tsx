import { notFound } from "next/navigation";
import Link from "next/link";
import type { Metadata } from "next";
import { getPortfolioData, getProjectDetail } from "@/lib/gitdata";
import { getSettings } from "@/lib/settings";
import Markdown from "@/components/Markdown";
import ReleaseCard from "@/components/ReleaseCard";
import { GitHubIcon, GitLabIcon, StarIcon } from "@/components/Icons";

export const dynamic = "force-dynamic";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  // getPortfolioData is memoized, so this doesn't refetch READMEs like
  // getProjectDetail would.
  const data = await getPortfolioData();
  const project = data.projects.find((p) => p.slug === slug);
  if (!project) return {};
  const title = project.name.replace(/[-_]/g, " ");
  const description = project.description || undefined;
  // Explicit og/twitter description always — an absent key would inherit
  // the layout's profile-based page description into the link preview.
  const cardDescription =
    project.description || "Project details, README, and releases.";
  return {
    title,
    description,
    openGraph: {
      type: "website",
      title,
      description: cardDescription,
      ...(getSettings().og.siteUrl ? { url: `/projects/${slug}` } : {}),
    },
    twitter: { card: "summary", title, description: cardDescription },
  };
}

export default async function ProjectPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = await getProjectDetail(slug);
  if (!detail) notFound();

  const { project, readme, readmeSource, latestRelease } = detail;

  let baseRaw: string | undefined;
  let baseBlob: string | undefined;
  if (readmeSource === "github" && project.githubRepo) {
    const branch = project.githubBranch || "main";
    baseRaw = `https://raw.githubusercontent.com/${project.githubRepo}/${branch}/`;
    baseBlob = `https://github.com/${project.githubRepo}/blob/${branch}/`;
  } else if (readmeSource === "gitlab" && project.gitlabUrl) {
    const branch = project.gitlabBranch || "main";
    baseRaw = `${project.gitlabUrl}/-/raw/${branch}/`;
    baseBlob = `${project.gitlabUrl}/-/blob/${branch}/`;
  }

  return (
    <main className="project-page">
      <Link href="/" className="back-link">
        ← Back
      </Link>

      <header className="project-header">
        <h1>{project.name.replace(/[-_]/g, " ")}</h1>
        {project.description && (
          <p className="tagline">{project.description}</p>
        )}
        <div className="project-meta">
          {project.language && <span>{project.language}</span>}
          {project.stars > 0 && (
            <span>
              <StarIcon />
              {project.stars}
            </span>
          )}
          {project.isFork && <span>fork</span>}
        </div>
        <div className="project-links">
          {project.githubUrl && (
            <a
              className="tag"
              href={project.githubUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GitHubIcon /> View on GitHub
            </a>
          )}
          {project.gitlabUrl && (
            <a
              className="tag"
              href={project.gitlabUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              <GitLabIcon /> View on GitLab
            </a>
          )}
        </div>
      </header>

      {latestRelease && (
        <section className="project-section">
          <h2>Latest release</h2>
          <ReleaseCard release={latestRelease} />
        </section>
      )}

      <section className="project-section">
        <h2>README</h2>
        {readme ? (
          <div className="readme-panel">
            <Markdown baseRaw={baseRaw} baseBlob={baseBlob}>
              {readme}
            </Markdown>
          </div>
        ) : (
          <p className="section-sub">No README found for this project.</p>
        )}
      </section>
    </main>
  );
}
