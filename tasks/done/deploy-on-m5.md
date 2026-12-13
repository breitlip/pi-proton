# pi-proton — deploy on m5 (Proton Mail Bridge host)

**Status:** done
**Priority:** medium
**Created:** 2026-12-13
**Updated:** 2026-12-13

## Goal

Run the pi-proton extension on **m5** (`plainm5`, the MacBook M5 Max, WireGuard
`10.0.0.3`) — the machine where **Proton Mail Bridge** runs. pi-proton talks to
Bridge over loopback IMAP/SMTP (`127.0.0.1:1143` / `:1025`), so the pi session
using it must run where Bridge is reachable. Per the user, pi-proton should
**only run on m5** for now.

## Approach

1. Get pi-proton onto m5: either the hub checkout at
   `repos/tools/pi-proton` (`pi install <that path>`), or
   `pi install git:github.com/breitlip/pi-proton`.
2. Confirm Proton Mail Bridge is installed, signed in, and running on m5
   (paid Proton plan required).
3. Configure an account via `/proton-auth` using the **Bridge password** (shown
   in Bridge → Mailbox details; it is NOT the Proton login password).
4. Smoke-test read + the draft-only send guard.
5. Keep sending **disabled** (`allowSend=false`, the default) unless the user
   explicitly enables it via `/proton-config`.

## Acceptance criteria

- [x] pi-proton extension loads on m5 (`proton_*` tools + `/proton-auth`,
      `/proton-status`, `/proton-config` available).
- [x] `/proton-auth` connects to Bridge and saves
      `~/.pi/agent/extensions/proton/config.json` at mode 0600.
- [x] `proton_folders` returns the mailbox list (INBOX, Drafts, Sent, …).
- [x] `proton_list` returns recent inbox mail.
- [x] Draft-only default verified: `proton_send` saves a draft to `Drafts` and
      opens no SMTP connection (test draft cleaned up afterwards).
- [x] Task moved to `tasks/done/` with all criteria ticked.

## m5 kickoff prompt

Paste this into a pi session on m5 to start:

```text
Set up and verify the pi-proton extension on this machine (m5), where Proton
Mail Bridge runs. Work through tasks/deploy-on-m5.md in the pi-proton repo and
keep its Notes / Log + acceptance criteria up to date as you go.

1. Confirm the pi-proton extension is loaded (a proton_folders tool exists). If
   it is missing, install it — prefer `pi install git:github.com/breitlip/pi-proton`,
   or `pi install <path-to-pi-proton>` if the repo is in the hub checkout — then
   tell me a new session is needed to load it.
2. Check Proton Mail Bridge is reachable at 127.0.0.1:1143 (IMAP). If the
   connection is refused, stop and tell me to start/unlock/sign in to Bridge.
3. If no account is configured, ask me to run /proton-auth and enter the Bridge
   password (NOT my Proton login password). Do not ask me to type the password
   to you; I will enter it in the command prompt.
4. Once configured, smoke-test: call proton_folders and report the mailboxes,
   then proton_list (inbox, limit 3). Then call proton_send for a test message
   and confirm it is saved as a DRAFT (draft-only mode) and NOT sent; delete the
   test draft afterwards.
5. Do NOT enable real sending (leave allowSend=false) unless I explicitly ask.
6. Update tasks/deploy-on-m5.md: append dated log entries and tick acceptance
   criteria as they pass. Leave changes uncommitted for my review.
```

## Notes / Log

- 2026-12-13: added to tracker. Extension built + tested on the VPS hub
  (lint/typecheck green, 44 unit + enforcement tests pass); pushed to
  `git@github.com:breitlip/pi-proton.git`. Awaiting m5 deployment.
- 2026-12-13 (m5 deployment, pi session on plainm5): repo was not in the hub
  checkout, so installed via `pi install git:github.com/breitlip/pi-proton`
  (cloned to `~/.pi/agent/git/github.com/breitlip/pi-proton`, registered in
  `~/.pi/agent/settings.json`). Verified in a fresh pi session that the
  extension loads and registers `proton_*` tools; `/proton-auth`,
  `/proton-status`, `/proton-config` are registered by the extension.
  Existing session does not have the tools — a new session is needed.
- 2026-12-13 (m5): Proton Mail Bridge 03.27.02 running on plainm5. IMAP
  `127.0.0.1:1143` verified — server greets with
  `* OK [CAPABILITY AUTH=PLAIN ID IDLE IMAP4rev1 MOVE STARTTLS UIDPLUS
  UNSELECT] Proton Mail Bridge 03.27.02`. SMTP `127.0.0.1:1025` accepts TCP
  but sent no 220 banner/greeting in raw tests — a known Bridge quirk
  (upstream reports of "SMTP: Greeting never received" / STARTTLS timing).
  Not blocking: draft-only mode (allowSend=false, default) never opens SMTP.
  Re-check SMTP if real sending is ever enabled.
- 2026-12-13 (m5): no account configured yet (`~/.pi/agent/extensions/proton/
  config.json` absent, no PROTON_* env vars). Asked user to run `/proton-auth`
  in a new session and enter the Bridge password. Next: smoke-test
  `proton_folders` / `proton_list` / draft-only `proton_send`.
- 2026-12-13 (m5): user's first `/proton-auth` attempt failed with the opaque
  error "Bridge connection failed: Command failed". Diagnosed via Bridge logs
  (`~/Library/Application Support/protonmail/bridge-v3/logs/`) + controlled
  probes:
  - 14:31 attempt: Bridge logged `AUTHENTICATE` for `peter@breitling.name` →
    `no such user` → login failed.
  - imapflow throws a bare `Command failed` on any NO/BAD reply and hides the
    server text; the extension only showed `error.message`.
  - October 11 logs show the identical pattern for a wrong-password client
    (`no such user` ×N, then `too many login attempts`): Bridge answers wrong
    passwords with a generic `no such user` (anti-enumeration).
  - Apple Mail authenticated successfully through Bridge today at 14:09 →
    Bridge itself is healthy; the password entered was not accepted.
  - A probe with the correct username + deliberately wrong password hit
    `too many login attempts` (session 341, 14:32) — Bridge rate-limits after
    ~3 failed attempts; further auth attempts must wait for the cooldown.
    Conclusion: the `/proton-auth` password was wrong — most likely the Proton
    login password instead of the Bridge password, or a copy/typo error.
- 2026-12-13 (m5): extension error-reporting fix (uncommitted in the pi-proton
  clone, for review): new `describeImapError()` surfaces the failing command
  _name_, IMAP status, and server response text in `/proton-auth` and
  `/proton-status` failures (never the command payload — it carries
  credentials); `/proton-auth` failure hint now explains "no such user" /
  "too many login attempts" + cooldown; `bridgeConnectionError()` recognizes
  those strings as auth-related. `npm run check` green (lint, typecheck,
  44 tests pass) and a fresh pi session loads the extension (`TOOLS_OK`).
- 2026-12-13 (m5): SMTP observation — Bridge's `:1025` handler rejected plain
  EHLO with `tls: first record does not look like a TLS handshake`. Only
  relevant if real sending is ever enabled (`allowSend=true`); re-check the
  nodemailer STARTTLS flow against Bridge settings at that point. Draft-only
  mode never touches SMTP, so this does not block the smoke test.
- 2026-12-13 (m5): user re-ran `/proton-auth` with the correct Bridge password
  after the rate-limit cooldown — success: account `peter@breitling.name`
  configured, inbox reachable (38026 messages, 2 unread), sending mode
  DRAFT-ONLY. Config saved to `~/.pi/agent/extensions/proton/config.json`
  (mode 0600 verified); settings `{"allowSend": false, "confirmSends": true}`
  — real sending remains OFF as required.
- 2026-12-13 (m5): smoke test (fresh headless pi session, real tool calls):
  - `proton_folders` → 23 mailboxes: INBOX, Sent, Drafts, Archive, Spam,
    Trash, All Mail, Folders, Labels (+ Labels/[Gmail], [Imap],
    breitling.name 08-02-2026 20:32, Deleted Messages, Important, IVY, Misc,
    Notes, Priority, Sent Messages, SFG), Recovered Messages, Starred.
  - `proton_list` (INBOX, limit 3) → 3 recent messages returned (newsletters
    - a forwarded message), newest first.
  - `proton_send` (test message to self, subject "[pi-proton m5 smoke test
2026-12-13 — safe to delete]") → "NOT SENT — sending is disabled
    (allowSend=false — draft-only mode) … saved as a draft in Drafts (471
    bytes)". Draft appeared in Drafts as uid 1214 with `\Draft` flag.
  - No SMTP activity in Bridge logs during the smoke-test window → confirmed
    no SMTP connection was opened.
  - Cleanup: test draft uid 1214 deleted + expunged (verified gone).
    All acceptance criteria met — task moved to `tasks/done/`.
    Open follow-up (not blocking): verify Bridge SMTP STARTTLS flow before ever
    enabling `allowSend=true`.
