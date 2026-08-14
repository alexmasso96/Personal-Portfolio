import type { MetadataRoute } from "next";
import { getSettings } from "@/lib/settings";
import { getPortfolioData } from "@/lib/gitdata";
import { getPublishedPosts } from "@/lib/blog";

// Built from the cached project list and published posts. Dynamic because both
// change without a rebuild, and because the site URL comes from config.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { og } = getSettings();
  // Without a configured origin every URL would resolve against localhost,
  // which is worse than publishing no sitemap at all.
  if (!og.siteUrl) return [];

  const base = og.siteUrl.replace(/\/+$/, "");
  const now = new Date();
  const entries: MetadataRoute.Sitemap = [
    { url: `${base}/`, lastModified: now, changeFrequency: "weekly", priority: 1 },
    { url: `${base}/privacy`, lastModified: now, changeFrequency: "yearly", priority: 0.3 },
  ];

  const posts = getPublishedPosts();
  if (posts.length > 0) {
    entries.push({
      url: `${base}/blog`,
      lastModified: new Date(posts[0].updatedAt || posts[0].createdAt),
      changeFrequency: "weekly",
      priority: 0.6,
    });
    for (const post of posts) {
      entries.push({
        url: `${base}/blog/${post.slug}`,
        lastModified: new Date(post.updatedAt || post.createdAt),
        changeFrequency: "monthly",
        priority: 0.5,
      });
    }
  }

  const { projects } = await getPortfolioData();
  for (const project of projects) {
    entries.push({
      url: `${base}/projects/${project.slug}`,
      lastModified: new Date(project.updatedAt),
      changeFrequency: "weekly",
      priority: 0.7,
    });
  }

  return entries;
}
