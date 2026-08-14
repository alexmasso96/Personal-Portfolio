// Allowlist sanitizer for rich-text email bodies composed in the admin.
// The composer produces HTML directly (contenteditable), and pasted content
// can carry anything, so everything is filtered before it reaches a
// recipient's mail client.

const ALLOWED_TAGS = new Set([
  "b",
  "strong",
  "i",
  "em",
  "u",
  "s",
  "strike",
  "del",
  "br",
  "p",
  "div",
  "span",
  "ul",
  "ol",
  "li",
  "a",
  "blockquote",
  "font",
  "h1",
  "h2",
  "h3",
]);

// Void elements never get a closing tag
const VOID_TAGS = new Set(["br"]);

const ALLOWED_STYLE_PROPS = new Set([
  "color",
  "background-color",
  "text-align",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "text-decoration",
]);

function safeStyle(value: string): string {
  return value
    .split(";")
    .map((decl) => {
      const idx = decl.indexOf(":");
      if (idx < 0) return "";
      const prop = decl.slice(0, idx).trim().toLowerCase();
      const val = decl.slice(idx + 1).trim();
      if (!ALLOWED_STYLE_PROPS.has(prop)) return "";
      // url()/expression() are the classic CSS escape hatches
      if (/url\s*\(|expression\s*\(|javascript:/i.test(val)) return "";
      if (/[<>"]/.test(val)) return "";
      return `${prop}: ${val}`;
    })
    .filter(Boolean)
    .join("; ");
}

function safeHref(value: string): string | null {
  const v = value.trim();
  if (/^(https?:|mailto:)/i.test(v) && !/[<>"]/.test(v)) return v;
  return null;
}

function attrsFor(tag: string, raw: string): string {
  const out: string[] = [];
  const re = /([a-zA-Z-]+)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(raw))) {
    const name = m[1].toLowerCase();
    const value = m[3] ?? m[4] ?? m[5] ?? "";
    if (name === "style") {
      const style = safeStyle(value);
      if (style) out.push(`style="${style}"`);
    } else if (name === "href" && tag === "a") {
      const href = safeHref(value);
      if (href) out.push(`href="${href}"`);
    } else if (tag === "font" && ["color", "face", "size"].includes(name)) {
      if (!/[<>"]/.test(value)) out.push(`${name}="${value.trim()}"`);
    }
    // everything else (event handlers, src, class, id, …) is dropped
  }
  if (tag === "a") {
    // External links opened from a mail client shouldn't leak the opener
    out.push('target="_blank"', 'rel="noopener noreferrer"');
  }
  return out.length ? " " + out.join(" ") : "";
}

export function sanitizeEmailHtml(input: string): string {
  // Drop dangerous elements together with their content first
  let html = input
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\s*(script|style|iframe|object|embed|svg|math)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*(script|style|iframe|object|embed|svg|math)\b[^>]*>/gi, "");

  html = html.replace(
    /<\s*(\/?)\s*([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g,
    (_full, closing: string, rawTag: string, rawAttrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!ALLOWED_TAGS.has(tag)) return "";
      if (closing) return VOID_TAGS.has(tag) ? "" : `</${tag}>`;
      if (VOID_TAGS.has(tag)) return `<${tag}/>`;
      return `<${tag}${attrsFor(tag, rawAttrs)}>`;
    }
  );

  return html.trim();
}

// Plain-text alternative for mail clients that don't render HTML.
export function htmlToText(html: string): string {
  return html
    .replace(/<\s*(script|style)[\s\S]*?<\s*\/\s*\1\s*>/gi, "")
    .replace(/<\s*br\s*\/?>/gi, "\n")
    .replace(/<\s*\/\s*(p|div|li|h1|h2|h3|blockquote|tr)\s*>/gi, "\n")
    .replace(/<\s*li\b[^>]*>/gi, "- ")
    .replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    // Last, so "&amp;lt;" decodes to the literal "&lt;" rather than being
    // turned into "&lt;" by this line and then into "<" by an earlier one.
    .replace(/&amp;/g, "&")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
