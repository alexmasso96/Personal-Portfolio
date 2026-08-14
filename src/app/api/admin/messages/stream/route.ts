import { messagesStamp } from "@/lib/messages";
import { requireAdmin } from "@/lib/auth";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

// Live notification that messages.json changed, so a submission made through
// the public container shows up in the admin mailbox within seconds instead
// of waiting for the next scheduled refresh. Watching is a stat() every few
// seconds — cheap enough to leave running.
const WATCH_MS = 3000;
const KEEPALIVE_MS = 30000;

export async function GET(request: Request) {
  const denied = await requireAdmin();
  if (denied) return denied;

  const encoder = new TextEncoder();
  let timer: ReturnType<typeof setInterval> | null = null;

  const stream = new ReadableStream({
    start(controller) {
      let last = messagesStamp();
      let sinceKeepalive = 0;
      const send = (chunk: string) => {
        try {
          controller.enqueue(encoder.encode(chunk));
        } catch {
          stop();
        }
      };
      const stop = () => {
        if (timer) clearInterval(timer);
        timer = null;
      };

      send(`retry: 5000\n\n`);
      timer = setInterval(() => {
        const now = messagesStamp();
        if (now !== last) {
          last = now;
          sinceKeepalive = 0;
          send(`event: messages\ndata: ${now}\n\n`);
          return;
        }
        sinceKeepalive += WATCH_MS;
        if (sinceKeepalive >= KEEPALIVE_MS) {
          sinceKeepalive = 0;
          send(`: keepalive\n\n`);
        }
      }, WATCH_MS);

      request.signal.addEventListener("abort", () => {
        stop();
        try {
          controller.close();
        } catch {
          // already closed
        }
      });
    },
    cancel() {
      if (timer) clearInterval(timer);
      timer = null;
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      // Proxies must not buffer an event stream
      "X-Accel-Buffering": "no",
    },
  });
}
