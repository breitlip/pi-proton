# pi-proton — deploy on m5 (Proton Mail Bridge host)

**Status:** todo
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

- [ ] pi-proton extension loads on m5 (`proton_*` tools + `/proton-auth`,
      `/proton-status`, `/proton-config` available).
- [ ] `/proton-auth` connects to Bridge and saves
      `~/.pi/agent/extensions/proton/config.json` at mode 0600.
- [ ] `proton_folders` returns the mailbox list (INBOX, Drafts, Sent, …).
- [ ] `proton_list` returns recent inbox mail.
- [ ] Draft-only default verified: `proton_send` saves a draft to `Drafts` and
      opens no SMTP connection (test draft cleaned up afterwards).
- [ ] Task moved to `tasks/done/` with all criteria ticked.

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
