# Release notes

Anything you need to *do* when upgrading an existing deployment is recorded
here, newest first. A release with no **Upgrading** section needs nothing
beyond pulling and rebuilding.

## 1.0.0

First public release. A self-hosted portfolio that builds itself from your git
activity, configured from an admin panel or entirely from the environment.

### Projects and activity

- Projects from GitHub and from any GitLab instance in one list, merged when
  the same repo is mirrored on both, with language, stars, topics, last
  activity and the latest release tag. A `NEW` badge marks releases inside a
  window you set.
- Project pages render the repo's README and its latest release, including
  download links for release assets.
- A contribution heatmap and an activity feed built from commits across every
  configured account, each with a text alternative for screen readers.
- Release polling uses conditional requests, so a poll that finds nothing new
  costs no rate-limit quota.
- **Nothing is fetched while a page renders.** A background job writes a cache
  to the data directory and pages read only that cache, so the site keeps
  serving when an API is slow or down.

### Contact and mail

- The contact form stores every submission on the server before it tries to
  send anything, so a mail outage cannot lose a message.
- Abuse controls: a honeypot field, per-IP hourly and daily limits, a minimum
  submit time signed into the form, and an optional CAPTCHA hook that works
  with any provider accepting a `{secret, response}` POST.
- Optional auto-reply, threaded so later replies stay in one conversation.
- The admin reads whole conversations over IMAP and replies from the panel;
  each sent message is filed in the mailbox's Sent folder.
- Meeting invitations (`.ics`) can be attached to a reply.
- Retention deletes old conversations on a schedule. Deletion is real — there
  is no soft delete, because the privacy notice promises the data is gone.

### Admin panel

- The same image as the public site with `ADMIN_ENABLED=true`, published on a
  private address and password-protected either way: scrypt password hashes,
  HMAC-signed session cookies, and a check on every admin route rather than
  network position alone.
- Edits accounts and tokens, theme, profile, navigation, blog posts, Open
  Graph, mail, and every limit above.
- Profile and OG images upload with an in-browser square crop; WebP and AVIF
  derivatives are generated on upload and the original is never served.
- **Test SMTP connection** and **Test IMAP connection** report the mail
  server's own error against whatever is currently in the form.
- A version pill in the corner shows the running version: green on the newest
  release, amber when one is waiting — opening the update steps and that
  release's notes — and grey when the upstream version could not be read at
  all, with the dialog naming the repository it checked and why it failed.
- The privacy notice is editable from the panel, in a Markdown field that
  styles the text where you type it rather than in a second pane. Left
  unchanged, the built-in notice keeps following your retention settings.

### Site

- A Markdown blog, three themes (`dark`, `nordic`, and `auto`, which follows
  the system preference), and a print stylesheet.
- Metadata, Open Graph and Twitter cards, Person JSON-LD, `sitemap.xml`,
  `robots.txt` and an RSS feed.
- `GET /healthz` answers in booleans, unauthenticated, for a monitor.

### Running it

- Two containers from one image — public with the admin compiled out, admin on
  a private address — or a single container where that is simpler.
- No database. State is JSON files in a directory you mount.
- Runtime dependencies kept deliberately short: `nodemailer`, `imapflow`,
  `mailparser`, `react-markdown` with `remark-gfm`, and `sharp`.
