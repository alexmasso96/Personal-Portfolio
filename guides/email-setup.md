# Email setup and troubleshooting

Everything the site does with email runs through the **Contact email**
section of the admin panel (port 3081, on a private address). This document
explains which address is used where, and how to fix the failures that
actually happen — starting with the most common one, a bounce that says
*"Address not found."*

## 1. Which address is used where

There are four addresses in play, and they do different jobs:

| Setting | Header it becomes | Who sees it | Must be a real mailbox? |
| --- | --- | --- | --- |
| **SMTP user** | authentication only | nobody | Yes — it's the account you log into |
| **From address** (optional) | `From:` | every recipient | **Yes** |
| **Deliver to** | `To:` on notifications | you | **Yes** |
| Visitor's form address | `Reply-To:` on notifications | you | it's theirs, not yours |

Message flow for one contact-form submission:

1. **Notification to you** — `From:` your address, `To:` *Deliver to*,
   `Reply-To:` the visitor. Hitting Reply writes to the visitor.
2. **Auto-reply to the visitor** (if enabled) — `From:` your address,
   `Reply-To:` *Deliver to*. Hitting Reply writes to you.
3. **Your replies from the mailbox popup** — `From:` your address, threaded
   onto the auto-reply so it continues the same conversation.

## 2. "Address not found" when replying

This is a bounce (a non-delivery report) from the *replier's* mail provider,
usually worded:

> Your message wasn't delivered to `<address>` because the address couldn't
> be found, or is unable to receive mail. `550 5.1.1`

It means the address their reply was sent to does not exist. The reply went
to `Reply-To:` if present, otherwise to `From:`. So check those two settings —
the bounce text names the exact address that failed, which tells you which
one is wrong:

**If the failing address is your "From address" setting**

- It is set to something that isn't a deliverable mailbox — a bare name
  (`Your Name`), a made-up sender (`noreply@…`, `portfolio@…`), or a typo.
- Fix: set it to a mailbox you can actually receive at, or **clear the field
  entirely** so it falls back to the SMTP user (always a real mailbox).
- The app now ignores a From value that isn't a valid address and falls back
  to the SMTP user, so a bare name can no longer cause this — but a
  *well-formed address that doesn't exist* still can. Only you can verify it
  receives mail.

**If the failing address is your "Deliver to" setting**

- The auto-reply points replies there via `Reply-To:`, so a wrong value here
  bounces for anyone answering the confirmation.
- Fix: set *Deliver to* to the mailbox you actually read.

**If the failing address is an alias on your own domain**

An alias like `contact@your-domain.example` only works if it exists at your mail
provider *and* forwards somewhere. Creating a Gmail "Send mail as" alias lets
you **send** from it; it does not make it **receive**. You need a matching
alias/forwarding rule at whoever hosts the domain's MX records.

### Check an address before trusting it

**Do this before you put any address in the From or Deliver-to field**, not
after the first bounce:

```bash
dig +short MX your-domain.example
```

No MX records means the domain cannot receive mail at all — every reply to an
address there will bounce, and no amount of SMTP configuration will change
that. If the command prints nothing, the address is not usable as a From or
Deliver-to value, however well it sends.

The most reliable test is still the direct one: send a message to the address
from an unrelated account and confirm it arrives. The admin's **Test SMTP
connection** button checks that the server accepts your credentials, which is a
different question from whether the address can receive.

## 3. Gmail settings that work

- **SMTP:** `smtp.gmail.com`, port `587`, user = your full Gmail address,
  password = a **16-character App Password** (Google Account → Security →
  2-Step Verification → App passwords). Your normal password will not work.
- **IMAP:** `imap.gmail.com`, port `993` — leave user/password empty to reuse
  the SMTP credentials.
- **From address:** leave empty, or use a "Send mail as" address you have
  verified in Gmail. Gmail silently rewrites the `From:` header to your
  account address if you use an unverified one.
- Gmail archives SMTP-sent mail to *Sent* automatically, so the app skips its
  own copy for gmail.com hosts (otherwise every sent mail would appear twice).

## 4. Replies not appearing in the conversation view

The mailbox popup shows contact-form submissions plus what it can read over
IMAP. If your replies are missing:

1. **IMAP not configured** — the popup says so at the top of the thread. Fill
   in the IMAP host.
2. **Non-Gmail provider** — the app files each sent mail into the mailbox's
   *Sent* folder itself. That requires the IMAP account to have permission to
   append, and a folder marked `\Sent` (or literally named `Sent`, `Sent
   Items`, `Sent Mail`, or `Sent Messages`).
3. Replies you send from the admin appear in the thread immediately regardless
   — that copy is local. Reopening the conversation re-reads the mailbox, so a
   reply that vanishes after reopening means the *Sent* copy is not landing.

Server-side failures are logged, not hidden:

```bash
docker logs portfolio-admin --tail 50
```

Look for `could not archive sent mail:` — the message after it is the IMAP
server's own explanation.

## 5. Nothing sends at all

- The message is always stored in `messages.json` first, so a mail failure
  never loses a submission — check the mailbox popup.
- With SMTP host empty, sending is simply disabled and the admin shows
  *"SMTP is not configured."*
- Otherwise the exact transport error appears in the popup and in
  `docker logs portfolio-admin`. Common ones: `EAUTH` (wrong password — use an
  App Password), `ECONNREFUSED` (wrong host/port), `Invalid login` (2FA on the
  account without an App Password).

## 6. Deliverability, so replies don't land in spam

Mail sent by this app comes from your server via your provider's SMTP. If you
use a custom domain in the *From address*, publish these DNS records for it:

- **SPF** — authorise your provider to send for the domain.
- **DKIM** — the signing key from your provider's dashboard.
- **DMARC** — start with `v=DMARC1; p=none; rua=mailto:you@domain`.

Without them, a `From:` on your own domain sent through an unrelated SMTP
account is likely to be marked as spam or rejected outright.
