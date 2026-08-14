// Minimal formatting for emails written in the admin (replies and the
// auto-reply). Client-safe: also used for the compose preview.
//
// Supported: **bold**, *italic*, [text](url), "- " bullet lists, "> " quoted
// blocks, and blank-line paragraphs. Everything is HTML-escaped first, so
// the output is safe to render and to send.

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function inline(s: string): string {
  return escapeHtml(s)
    .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
    .replace(/\*([^*]+)\*/g, "<em>$1</em>")
    .replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2">$1</a>'
    );
}

export function formatEmailHtml(src: string): string {
  const blocks = src.replace(/\r\n/g, "\n").split(/\n{2,}/);
  return blocks
    .map((block) => {
      const lines = block.split("\n");
      const content = lines.filter((l) => l.trim());
      if (content.length === 0) return "";
      if (content.every((l) => /^\s*[-*]\s+/.test(l))) {
        const items = content
          .map((l) => `<li>${inline(l.replace(/^\s*[-*]\s+/, ""))}</li>`)
          .join("");
        return `<ul>${items}</ul>`;
      }
      if (content.every((l) => /^\s*&gt;|^\s*>/.test(l))) {
        const quoted = content
          .map((l) => inline(l.replace(/^\s*>\s?/, "")))
          .join("<br/>");
        return `<blockquote style="border-left:3px solid #b5b5b5;margin:0;padding-left:12px;color:#555;">${quoted}</blockquote>`;
      }
      return `<p>${lines.map(inline).join("<br/>")}</p>`;
    })
    .filter(Boolean)
    .join("\n");
}

// Full HTML document for the email body; inline styles only, as email
// clients strip stylesheets.
export function emailHtmlDocument(bodyHtml: string): string {
  return (
    `<!doctype html><html><body>` +
    `<div style="font-family:-apple-system,'Segoe UI',Roboto,sans-serif;` +
    `font-size:15px;line-height:1.6;color:#222;max-width:640px;">` +
    bodyHtml +
    `</div></body></html>`
  );
}
