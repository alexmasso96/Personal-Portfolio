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
  the only automated gate this project has. There is no test suite and no
  linter, and the one workflow in `.github/` publishes releases rather than
  checking pull requests; if that changes, this file should change with it.
- Match the surrounding style: 2-space indent, double quotes, semicolons,
  named exports. Comments explain *why*, not *what* — the code already says
  what.
- Keep commits small and their messages explanatory.
- If a change needs a manual step on an existing deployment, say so in
  `RELEASE_NOTES.md` under the version that will carry it. That file is the
  release body — the release workflow publishes the matching section
  verbatim, and it is what every operator reads in their admin panel before
  upgrading.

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

## Releasing

Maintainers only, and there is no release command to run — bumping the version
*is* the release.

1. Add a `## <version>` section to `RELEASE_NOTES.md`.
2. Set the same version in `package.json`.
3. Push both to `main`.

The workflow in [`.github/workflows/release.yml`](.github/workflows/release.yml)
tags `v<version>` at that commit and publishes a release whose body is that
section of `RELEASE_NOTES.md`, verbatim. It refuses to publish a version with
no notes section, and does nothing at all if the version is already released —
so pushes that do not bump the version, and re-runs, are both harmless.

`package.json` is the single source of truth for the version: it is what the
admin's version pill reports as "running", and what every other deployment
compares against to decide whether an update is waiting. A version with a
suffix (`1.1.0-rc1`) is published as a prerelease, which keeps it out of the
update check.

To preview a release body without publishing it, run the workflow manually
from the Actions tab with **dry run** ticked; the notes appear in the run
summary. The manual run also offers a commit list appended to the notes.

## Reporting security issues

See [SECURITY.md](SECURITY.md) — please do not open a public issue for those.
