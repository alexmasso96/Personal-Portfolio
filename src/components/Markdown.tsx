"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import rehypeRaw from "rehype-raw";
import rehypeSanitize, { defaultSchema } from "rehype-sanitize";

// READMEs are written for GitHub, and GitHub renders inline HTML: centred
// headings, <img> with a width, <table> layouts, <details> blocks. Without
// rehype-raw those tags reach the page as literal text. They are parsed and
// then sanitised, because a README is not necessarily written by whoever runs
// this site — a deployer can feature any repository.

const SAFE_SCHEME = /^(https?:|mailto:|tel:|#|data:image\/)/i;
const DANGEROUS = /^\s*(javascript:|vbscript:|file:)/i;

// GitHub's own allowlist, plus the presentational attributes READMEs lean on.
const schema = {
  ...defaultSchema,
  tagNames: [
    ...(defaultSchema.tagNames || []),
    "details",
    "summary",
    "picture",
    "source",
    "kbd",
    "sub",
    "sup",
  ],
  attributes: {
    ...defaultSchema.attributes,
    img: [
      ...(defaultSchema.attributes?.img || []),
      "width",
      "height",
      "align",
      "loading",
    ],
    source: ["srcSet", "srcset", "type", "media"],
    h1: [...(defaultSchema.attributes?.h1 || []), "align"],
    h2: [...(defaultSchema.attributes?.h2 || []), "align"],
    h3: [...(defaultSchema.attributes?.h3 || []), "align"],
    p: [...(defaultSchema.attributes?.p || []), "align"],
    div: [...(defaultSchema.attributes?.div || []), "align"],
    table: [...(defaultSchema.attributes?.table || []), "align", "width"],
    td: [...(defaultSchema.attributes?.td || []), "align", "valign", "width"],
    th: [...(defaultSchema.attributes?.th || []), "align", "valign", "width"],
    tr: [...(defaultSchema.attributes?.tr || []), "align"],
    a: [...(defaultSchema.attributes?.a || []), "target", "rel"],
  },
};

export default function Markdown({
  children,
  baseRaw,
  baseBlob,
}: {
  children: string;
  baseRaw?: string;
  baseBlob?: string;
}) {
  const urlTransform = (url: string, key: string): string => {
    if (DANGEROUS.test(url)) return "";
    if (SAFE_SCHEME.test(url)) return url;
    // Relative path — resolve against the repo so images/links work
    const base = key === "src" ? baseRaw : baseBlob;
    if (!base) return url;
    return base + url.replace(/^\.?\//, "");
  };

  return (
    <div className="markdown">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        // Order matters: parse the raw HTML into the tree first, then filter
        // the whole tree. Sanitising afterwards is what makes rehype-raw safe.
        rehypePlugins={[rehypeRaw, [rehypeSanitize, schema]]}
        urlTransform={urlTransform}
      >
        {children}
      </ReactMarkdown>
    </div>
  );
}
