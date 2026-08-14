import { messagesStamp } from "@/lib/messages";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Polling fallback for the live stream: one stat(), no message content.
export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return Response.json({ stamp: messagesStamp() });
}
