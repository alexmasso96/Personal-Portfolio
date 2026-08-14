# Security policy

## Reporting a vulnerability

Please report security issues privately rather than opening a public issue.

- Preferred: GitHub's **Report a vulnerability** button under the repository's
  Security tab, which opens a private advisory.
- Otherwise: the contact form on the deployed site, saying only that you have a
  security report and how to reach you. Do not include details in the form — it
  stores what you send on the server.

I will acknowledge within a week. This is a personal project maintained in
spare time, so please treat the timeline as best effort rather than a
commitment.

## What is in scope

This repository, and the way it is configured to run in `docker-compose.yml`:

- Anything that leaks the stored credentials — GitHub/GitLab tokens, SMTP or
  IMAP passwords — to an unauthenticated caller.
- Anything that reaches the admin panel or its API without a valid session.
- Anything that reads or writes `data/messages.json` from outside the admin.
- Injection, path traversal or SSRF in the contact form, image upload, or the
  git-data fetchers.

Out of scope: findings that require an attacker to already have the admin
password or shell access to the host, rate limits being per-container rather
than shared, and reports against a deployer's own instance configuration.

## Deploying this safely

The two controls that matter most:

1. **Do not expose the admin container publicly.** `ADMIN_BIND` defaults to
   `127.0.0.1` for that reason. The public container runs with
   `ADMIN_ENABLED=false`, so the admin routes do not exist in it at all.
2. **Set an admin password.** One is generated on first start and written to
   the logs if you do not set `ADMIN_PASSWORD`; it is required either way.

`data/` holds credentials and visitor messages. It is gitignored, the files
holding credentials or messages (`auth.json`, `settings.json`,
`messages.json`) are written with mode `600`, and the directory should be
excluded from any backup that leaves the machine unencrypted.
