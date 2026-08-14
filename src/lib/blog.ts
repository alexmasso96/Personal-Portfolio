import fs from "fs";
import path from "path";
import { slugify } from "./slug";

export interface BlogPost {
  slug: string;
  title: string;
  summary: string;
  content: string; // markdown
  published: boolean;
  createdAt: string; // ISO
  updatedAt: string; // ISO
}

function postsFile(): string {
  return path.resolve(
    /*turbopackIgnore: true*/ process.env.POSTS_FILE || "./data/posts.json"
  );
}

export function getPosts(): BlogPost[] {
  let posts: BlogPost[] = [];
  try {
    const raw = JSON.parse(fs.readFileSync(postsFile(), "utf8"));
    if (Array.isArray(raw)) posts = raw as BlogPost[];
  } catch {
    // no posts yet
  }
  return posts.sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );
}

export function getPublishedPosts(): BlogPost[] {
  return getPosts().filter((p) => p.published);
}

export function getPost(slug: string): BlogPost | null {
  return getPosts().find((p) => p.slug === slug) ?? null;
}

function writePosts(posts: BlogPost[]): void {
  const file = postsFile();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(posts, null, 2), "utf8");
  fs.renameSync(tmp, file);
}

// Upsert by slug. For new posts pass slug: "" — one is derived from the title
// and de-duplicated. Returns the stored post.
export function savePost(input: {
  slug: string;
  title: string;
  summary: string;
  content: string;
  published: boolean;
}): BlogPost {
  const posts = getPosts();
  const now = new Date().toISOString();
  const existing = input.slug
    ? posts.find((p) => p.slug === input.slug)
    : undefined;

  if (existing) {
    existing.title = input.title;
    existing.summary = input.summary;
    existing.content = input.content;
    existing.published = input.published;
    existing.updatedAt = now;
    writePosts(posts);
    return existing;
  }

  let slug = slugify(input.title) || "post";
  if (posts.some((p) => p.slug === slug)) {
    let i = 2;
    while (posts.some((p) => p.slug === `${slug}-${i}`)) i++;
    slug = `${slug}-${i}`;
  }
  const post: BlogPost = {
    slug,
    title: input.title,
    summary: input.summary,
    content: input.content,
    published: input.published,
    createdAt: now,
    updatedAt: now,
  };
  posts.push(post);
  writePosts(posts);
  return post;
}

export function deletePost(slug: string): boolean {
  const posts = getPosts();
  const next = posts.filter((p) => p.slug !== slug);
  if (next.length === posts.length) return false;
  writePosts(next);
  return true;
}
