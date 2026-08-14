import { requireAdmin } from "@/lib/auth";
import { checkForUpdate, getUpdateStatus } from "@/lib/updates";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// GET reads the cache the background poll fills — no network call, so opening
// the admin page never waits on a forge.
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return Response.json(getUpdateStatus());
}

// POST is the "Check now" button: an explicit admin action, so it is allowed to
// fetch, the same exception getAvailableProjects() runs under.
export async function POST() {
  const denied = await requireAdmin();
  if (denied) return denied;
  await checkForUpdate({ force: true });
  return Response.json(getUpdateStatus());
}
