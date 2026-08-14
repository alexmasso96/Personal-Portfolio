import { getSettings } from "@/lib/settings";
import { fetchThread } from "@/lib/imapThread";
import { markConversationRead } from "@/lib/messages";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const email = (
    new URL(request.url).searchParams.get("email") || ""
  ).trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return Response.json({ error: "Invalid email" }, { status: 400 });
  }
  const settings = getSettings();
  // Opening the conversation counts as reading it. Only the retention guard
  // consults this, and it must be recorded even if the IMAP fetch below fails.
  markConversationRead(email);
  try {
    const items = await fetchThread(settings, email);
    return Response.json({
      items,
      imapConfigured: Boolean(settings.imap.host),
    });
  } catch (e) {
    return Response.json(
      { error: `Could not load the conversation: ${(e as Error).message}` },
      { status: 500 }
    );
  }
}
