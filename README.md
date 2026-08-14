# Personal-Portfolio

A self-hosted portfolio site that builds itself from your git activity. It
pulls projects, commits and releases from GitHub and from any GitLab instance —
including your own — and renders a contribution heatmap, an activity feed,
project pages with the README and latest release, a Markdown blog, and a
contact form that stores messages on your server and emails them on.

Everything configurable is editable from an admin panel that runs from the same
image as the public site, or entirely from environment variables if you would
rather never open it.

Built with Next.js. No database — state is JSON files in a directory you mount.

![The site's hero and about section](docs/screenshots/home.webp)

## What you get

- **Projects** from GitHub and GitLab in one list, merged when a repo is
  mirrored, with language, stars, topics, last activity and the latest release
  tag. A `NEW` badge appears on releases within a configurable window.
- **Contribution heatmap** combining commits from every configured account,
  with a text alternative for screen readers.
- **Contact form** with a honeypot, per-IP rate limits, a minimum submit time,
  an optional CAPTCHA hook, and automatic deletion of old conversations.
- **Admin panel**, password-protected, for accounts and tokens, theme, profile,
  mail, blog posts, the privacy notice, and reading and replying to messages
  over IMAP. A version pill in the corner is green on the newest release,
  amber when one is waiting — opening the update steps and that release's
  notes — and grey when the upstream version could not be read.
- **An editable privacy notice.** The built-in one already describes what the
  site stores and follows your retention settings; the admin can replace it
  with your own Markdown for a company address or a different legal basis.
- **No API calls while rendering.** A background job refreshes everything into
  a cache on disk; pages read only that cache.

Projects merge GitHub and GitLab into one list, with the language, last
activity, release tag and a `NEW` badge — and a chip when a project lives on
your own GitLab rather than gitlab.com:

![Project cards showing language, release tags and a self-hosted GitLab chip](docs/screenshots/projects.webp)

Each card opens a page with the README and the latest release, including
download links for its assets:

![A project page with the rendered README and latest release](docs/screenshots/project.webp)

## Quick start

```bash
git clone <this repo> portfolio && cd portfolio
cp .env.example .env        # edit it
cp docker-compose.example.yml docker-compose.yml
docker compose up -d --build
```

The public site is on port **3080**. The admin is a second container on
**3081**, published on loopback by default — set `ADMIN_BIND` in `.env` to
widen it (`0.0.0.0` for your LAN, or a Tailscale address to keep it on your
tailnet). A password is generated on first start and written to the logs:

```bash
docker logs portfolio-admin | grep -A1 "Admin password"
```

Then open `http://<host>:3081/admin`.

The admin is the same app with `ADMIN_ENABLED=true`, behind a password:

![The admin panel](docs/screenshots/admin.webp)

Retention, rate limits and the optional anti-spam hook are configured there
too — or from the environment, if you would rather not use the panel at all:

![Contact form limits and anti-spam settings in the admin](docs/screenshots/admin-settings.webp)

### Without Docker

```bash
npm install
npm run dev
```

Add `ADMIN_ENABLED=true` to reach `/admin`.

## Project layout

```
src/app/          routes, pages and API handlers
src/components/   React components
src/lib/          everything with no JSX in it: git data, mail, auth, settings
src/proxy.ts      first gate in front of the admin
src/instrumentation.ts   starts the background jobs
guides/           how-to documentation
docs/             screenshots and other assets
.github/workflows/  release automation, not shipped in the running app
public/           static files served as-is
data/             runtime state — gitignored, mounted as a volume
```

Config files stay at the root, as Next.js expects.

## Configuration

Two ways, and you can mix them:

1. **The admin panel** — writes `data/settings.json`, which wins for anything
   it contains.
2. **Environment variables** — see [`.env.example`](.env.example). These seed
   the settings, so a deployment that never opens the admin runs entirely from
   them. [`config.example.json`](config.example.json) shows the full shape of
   `settings.json` if you would rather write it by hand.

If a change to an environment variable seems to do nothing, that key has
already been saved from the admin and the file is winning.

`data/` holds credentials, uploaded images and visitor messages. It is
gitignored, and the files holding credentials or messages — `auth.json`,
`settings.json`, `messages.json` — are written with mode `600`. Keep the
directory out of any backup that leaves the machine unencrypted.

## Deployment shapes

The image is the same either way; only `ADMIN_ENABLED` and the published
address differ.

| Shape | Admin reachable | Suits |
| --- | --- | --- |
| **Two containers** (the example compose) — public with the admin compiled out, admin on a private address | Not routable from the internet, and password-protected | Home servers behind a tunnel or reverse proxy |
| **One container** with `ADMIN_ENABLED=true` | On the same origin as the site, password-protected | A VPS or PaaS where one service is simpler |

In the two-container shape the public container has no admin routes at all —
`/admin` and `/api/admin/*` return 404 there regardless of how a request
arrives — and the containers sit on separate Docker networks so the
internet-facing one cannot reach the admin API.

If you put the site behind a tunnel or reverse proxy, point it at the **public**
port only.

## Health and diagnostics

`GET /healthz` reports whether the data directory is writable, whether SMTP and
IMAP answer, and how long ago the background refresh ran. It needs no
authentication, so it answers in booleans only — point a monitor at it. It
returns `503` only when the app cannot serve; unreachable mail is reported as
`degraded`, since messages are still stored.

The admin has **Test SMTP connection** and **Test IMAP connection** buttons that
report the mail server's own error (`EAUTH`, `ECONNREFUSED`, and so on) against
whatever is currently in the form, so a password can be checked before saving.

Set `LOG_LEVEL=debug` for verbose logs, including API rate-limit headers.

The admin's version pill compares the running version against the newest
release in the repository set under **Updates**. Only the admin container
checks, every six hours by default, and the result is cached on disk — the
public site never contacts the repository for this. Point it at your own fork,
or clear the URL to switch it off entirely.

The pill is green on the newest release, amber when one is waiting, and grey
whenever the upstream version is simply unknown — checks off, no source set, a
failed check, or a repository with nothing published. Grey is never a claim
that you are up to date; open it and the dialog says which of those it is, and
which repository it read.

Mail setup and the failures that actually happen are covered in
[`guides/email-setup.md`](guides/email-setup.md).

## Documentation

- [`guides/email-setup.md`](guides/email-setup.md) — which address is used where, and how to
  fix bounces
- [`SECURITY.md`](SECURITY.md) — reporting issues, and deploying safely
- [`CONTRIBUTING.md`](CONTRIBUTING.md) — running it locally, and the decisions
  that are deliberate
- [`RELEASE_NOTES.md`](RELEASE_NOTES.md) — actions needed when upgrading

## Licence

[MIT](LICENSE).
