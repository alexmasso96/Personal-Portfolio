import { getPosts, savePost, deletePost } from "@/lib/blog";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

function str(v: unknown, max: number): string {
  return typeof v === "string" ? v.slice(0, max) : "";
}

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return Response.json({ posts: getPosts() });
}

export async function POST(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const title = str(body.title, 300).trim();
  if (!title) {
    return Response.json({ error: "Title is required." }, { status: 400 });
  }

  try {
    const post = savePost({
      slug: str(body.slug, 300).trim(),
      title,
      summary: str(body.summary, 500).trim(),
      content: str(body.content, 100_000),
      published: body.published === true,
    });
    return Response.json({ ok: true, post });
  } catch (e) {
    return Response.json(
      { error: `Could not save post: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}

export async function DELETE(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const slug = new URL(request.url).searchParams.get("slug") || "";
  if (!slug) {
    return Response.json({ error: "Missing slug." }, { status: 400 });
  }
  const removed = deletePost(slug);
  if (!removed) {
    return Response.json({ error: "Post not found." }, { status: 404 });
  }
  return Response.json({ ok: true });
}
