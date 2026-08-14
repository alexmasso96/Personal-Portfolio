import { getAvailableProjects } from "@/lib/gitdata";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  try {
    const projects = await getAvailableProjects();
    return Response.json({ projects });
  } catch (e) {
    return Response.json(
      { error: (e as Error).message, projects: [] },
      { status: 500 }
    );
  }
}
