import { getSettings } from "@/lib/settings";
import { getPublishedPosts } from "@/lib/blog";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// RSS for the blog. Needs the public origin to build absolute links, so it
// answers 404 until one is configured rather than emitting localhost URLs.

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

export async function GET() {
  const { og, siteTitle, profile } = getSettings();
  if (!og.siteUrl) return new Response("Not found", { status: 404 });

  const base = og.siteUrl.replace(/\/+$/, "");
  const posts = getPublishedPosts();
  const updated = posts[0]?.updatedAt || posts[0]?.createdAt;

  const items = posts
    .map((post) => {
      const url = `${base}/blog/${post.slug}`;
      return [
        "    <item>",
        `      <title>${escapeXml(post.title)}</title>`,
        `      <link>${escapeXml(url)}</link>`,
        `      <guid isPermaLink="true">${escapeXml(url)}</guid>`,
        `      <pubDate>${new Date(post.createdAt).toUTCString()}</pubDate>`,
        post.summary
          ? `      <description>${escapeXml(post.summary)}</description>`
          : "",
        "    </item>",
      ]
        .filter(Boolean)
        .join("\n");
    })
    .join("\n");

  const xml = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:atom="http://www.w3.org/2005/Atom">',
    "  <channel>",
    `    <title>${escapeXml(siteTitle)}</title>`,
    `    <link>${escapeXml(base)}</link>`,
    `    <description>${escapeXml(
      `Posts by ${profile.name || "the author"}.`
    )}</description>`,
    "    <language>en</language>",
    updated
      ? `    <lastBuildDate>${new Date(updated).toUTCString()}</lastBuildDate>`
      : "",
    `    <atom:link href="${escapeXml(
      `${base}/feed.xml`
    )}" rel="self" type="application/rss+xml"/>`,
    items,
    "  </channel>",
    "</rss>",
  ]
    .filter(Boolean)
    .join("\n");

  return new Response(xml, {
    headers: {
      "Content-Type": "application/rss+xml; charset=utf-8",
      "Cache-Control": "public, max-age=600",
    },
  });
}
