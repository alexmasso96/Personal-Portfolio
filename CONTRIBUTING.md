# Contributing

This is one person's portfolio site that happens to be open source, so the bar
for changes is "does this help someone self-hosting it" rather than "does this
suit my instance". Issues and pull requests are welcome on that basis.

## Running it

```bash
npm install
cp .env.example .env      # then edit it
npm run dev
```

Add `ADMIN_ENABLED=true` to reach `/admin`; a password is generated on first
start and printed to the console. Nothing needs Docker for development, and
nothing needs a GitHub or GitLab token — the site renders fine with no
projects cached.

## Before opening a pull request

- **`npm run build` must pass.** It type-checks as well as compiles, and it is
  the only automated gate this project has. There is no test suite, no linter
  and no CI; if that changes, this file should change with it.
- Match the surrounding style: 2-space indent, double quotes, semicolons,
  named exports. Comments explain *why*, not *what* — the code already says
  what.
- Keep commits small and their messages explanatory.
- If a change needs a manual step on an existing deployment, say so in
  `RELEASE_NOTES.md` under the version that will carry it. That file is the
  release body — `npm run release` publishes the matching section verbatim,
  and it is what every operator reads in their admin panel before upgrading.

## Things that are deliberate

Please do not "fix" these without discussing it first:

- **No API calls while rendering.** GitHub and GitLab are read by a background
  job that writes a cache to the data directory; pages only read that cache.
  This is what keeps the site up when an API is down and its rate limit intact.
- **No provider names in application logic.** Mail relays, CDNs and CAPTCHA
  services are configured by URL and secret, never special-cased by name. The
  single exception is documented in `src/lib/imapThread.ts`, with the reason.
- **No soft deletes for contact messages.** The privacy notice promises the
  data is gone, so deletion removes it from the file.
- **The admin is never unauthenticated**, whichever way it is deployed.
- **No new runtime dependencies** without a reason in the commit message.

## Reporting security issues

See [SECURITY.md](SECURITY.md) — please do not open a public issue for those.
