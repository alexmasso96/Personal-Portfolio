import Link from "next/link";
import type { Metadata } from "next";
import { getPublishedPosts } from "@/lib/blog";
import { getSettings } from "@/lib/settings";
import { formatPostDate } from "@/lib/dates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function generateMetadata(): Promise<Metadata> {
  const s = getSettings();
  return { title: `Blog — ${s.profile.name}` };
}

export default function BlogIndexPage() {
  const posts = getPublishedPosts();

  return (
    <main className="blog-page">
      <Link href="/" className="back-link">
        ← Back
      </Link>
      <header className="blog-header">
        <h1>Blog</h1>
        <p className="section-sub">Notes, write-ups, and project stories.</p>
      </header>
      {posts.length === 0 ? (
        <p className="section-sub">Nothing published yet — check back soon.</p>
      ) : (
        <div className="post-list">
          {posts.map((p) => (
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
      )}
    </main>
  );
}
