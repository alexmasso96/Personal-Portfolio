import {
  getMessages,
  deleteMessage,
  deleteConversation,
  setConversationArchived,
} from "@/lib/messages";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export async function GET() {
  const denied = await requireAdmin();
  if (denied) return denied;
  return Response.json({ messages: getMessages() });
}

// Archive / restore a whole conversation
export async function PATCH(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: "Invalid JSON" }, { status: 400 });
  }
  const email = typeof body.email === "string" ? body.email : "";
  if (!email) {
    return Response.json({ error: "Missing email" }, { status: 400 });
  }
  const archived = body.archived !== false;
  const changed = setConversationArchived(email, archived);
  if (changed === 0) {
    return Response.json({ error: "Conversation not found" }, { status: 404 });
  }
  return Response.json({ ok: true, archived, changed });
}

export async function DELETE(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;
  const params = new URL(request.url).searchParams;
  // ?email= removes a whole conversation, ?id= a single message
  const email = params.get("email") || "";
  if (email) {
    const removed = deleteConversation(email);
    if (removed === 0) {
      return Response.json({ error: "Conversation not found" }, { status: 404 });
    }
    return Response.json({ ok: true, removed });
  }
  const id = params.get("id") || "";
  if (!id) {
    return Response.json({ error: "Missing message id" }, { status: 400 });
  }
  if (!deleteMessage(id)) {
    return Response.json({ error: "Message not found" }, { status: 404 });
  }
  return Response.json({ ok: true });
}
