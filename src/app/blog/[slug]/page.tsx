import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getPost } from "@/lib/blog";
import { getSettings } from "@/lib/settings";
import { formatPostDate } from "@/lib/dates";
import Markdown from "@/components/Markdown";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post || !post.published) return {};
  const description = post.summary || undefined;
  // Explicit og/twitter description always — an absent key would inherit
  // the layout's profile-based page description into the link preview.
  const cardDescription = post.summary || "Notes, write-ups, and project stories.";
  return {
    title: post.title,
    description,
    openGraph: {
      type: "article",
      title: post.title,
      description: cardDescription,
      ...(getSettings().og.siteUrl ? { url: `/blog/${post.slug}` } : {}),
    },
    twitter: {
      card: "summary",
      title: post.title,
      description: cardDescription,
    },
  };
}

export default async function BlogPostPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const post = getPost(slug);
  if (!post || !post.published) notFound();

  return (
    <main className="blog-page">
      <Link href="/blog" className="back-link">
        ← All posts
      </Link>
      <header className="post-header">
        <h1>{post.title}</h1>
        <time className="post-date" dateTime={post.createdAt}>
          {formatPostDate(post.createdAt)}
        </time>
      </header>
      <article className="readme-panel">
        <Markdown>{post.content}</Markdown>
      </article>
    </main>
  );
}
