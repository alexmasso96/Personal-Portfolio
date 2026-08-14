import type { Settings } from "./settings";

// The privacy notice is editable from the admin, so the page renders Markdown
// rather than fixed markup. When nothing has been written, this is what
// visitors see: the same text the project has always shipped, with the
// retention wording following whatever thresholds are actually configured.
//
// The heading level starts at h2 — the page supplies its own h1.

export function defaultPrivacyMarkdown(s: Settings): string {
  const active = s.retention.activeMonths;
  const archived = s.retention.archivedMonths;

  const howLong =
    active > 0
      ? `Conversations are deleted automatically once they have been quiet for ${active} months` +
        (archived > 0
          ? `, or ${archived} months for ones I have archived`
          : "") +
        `. Deletion removes the message from the file on disk — it is not hidden or flagged, it is gone.`
      : `Messages are kept until I delete them by hand. There is no automatic schedule configured on this instance.`;

  return `## What is collected

Only what you type into the contact form: your name, your email address, and
your message. Nothing else. There is no analytics script, no advertising, no
tracking pixel and no cookie set by this site.

## Why

So I can read your message and reply to it. That is the only use. The legal
basis is legitimate interest — answering someone who chose to write to me —
which is why there is no consent checkbox to click.

## Where it goes

Submissions are stored on a server I run and administer myself, not on a
third-party form service. Sending and receiving the mail itself involves an
outbound email relay and the network provider that puts this site online; both
can see the message in transit, in the same way any email passes through the
sender's and recipient's mail providers.

## How long

${howLong}

## Removing your data

Ask, and I will delete it. Reply to any email you have had from me, or send a
short note through the [contact form](/#contact) saying you want your message
removed. You do not have to explain why, and I will confirm once it is done.
`;
}
