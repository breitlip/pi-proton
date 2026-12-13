# pi-proton — local Proton Mail tools for pi

Proton Mail access for pi via the **Proton Mail Bridge** (local IMAP/SMTP).
Proton Mail has no public IMAP/SMTP server, so mail is read and sent through the
official Proton Mail Bridge desktop app, which decrypts messages on your machine
and exposes a local IMAP/SMTP server. No third-party cloud is involved; the only
remote peer is Proton itself, reached by Bridge.

> **Requires Proton Mail Bridge.** Bridge is a desktop app and a **paid Proton
> plan** feature. It must be **installed, signed in, and running** on the machine
> where pi runs. This extension is designed to run on that machine (defaults to
> the loopback Bridge), e.g. the `m5` MacBook in the Plaincode fleet.

## One-time setup

1. Install **Proton Mail Bridge** and sign in (paid plan required):
   <https://proton.me/mail/bridge>
2. In Bridge, open your account's **Mailbox details** and copy the generated
   **Bridge password** (it is _not_ your Proton login password). Note the local
   IMAP/SMTP ports Bridge shows (defaults: IMAP `1143`, SMTP `1025`).
3. In pi, run:

   ```
   /proton-auth
   ```

   It tests the Bridge IMAP connection, then saves credentials to
   `~/.pi/agent/extensions/proton/config.json` (mode 0600).

   Alternative: set `PROTON_EMAIL` and `PROTON_BRIDGE_PASSWORD` environment
   variables (env vars take precedence over the config file).

## Sending is off by default (draft-only mode)

**`proton_send` and `proton_reply` do not send email out of the box.** With the
default settings they compose the exact mail that would have been sent (replies
keep their `In-Reply-To`/`References` threading headers) and save it to the
`Drafts` folder instead. You review it and send it yourself from Proton Mail.

This is a deliberate security default: an LLM tool that can send email can
phish, leak, or commit you — so the safe state is "can prepare, can't send".

The behavior is controlled by two settings (see below):

| `allowSend`           | `confirmSends`       | Behavior of `proton_send` / `proton_reply`                                                                                       |
| --------------------- | -------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| `false` **(default)** | any                  | **Never sends.** Saves a draft to `Drafts`. No SMTP connection is opened.                                                        |
| `true`                | `true` **(default)** | Asks for interactive confirmation right before sending. Declining (or running headless with no UI) falls back to saving a draft. |
| `true`                | `false`              | Sends without confirmation — including headless. Only use this deliberately.                                                     |

Tool descriptions/prompts reflect the active mode so the LLM knows what will
happen, and every tool result states explicitly whether the mail was sent or
saved as a draft.

### Enabling real sending

Run `/proton-config` in pi and choose **Enable sending**. This sets
`allowSend: true` (with `confirmSends` still `true`, so each send asks for
confirmation). To allow unattended/headless sending you must additionally
disable send confirmation — understand that this lets pi send email with no
human in the loop.

> **Security note:** the Bridge password in `config.json` grants full
> send/read access to the mailbox. The file is `chmod 600` and gitignored, but
> treat `allowSend: true` (especially with `confirmSends: false`) as giving the
> model a live email account. You can regenerate the Bridge password in Bridge
> at any time.

## Multi-account

You can configure several Proton Mail accounts in one config file. Every tool
accepts an optional **`account`** parameter — an account name or email address
(e.g. `"personal"` or `"me@protonmail.com"`, case-insensitive, the local part
before the `@` also works). Without it:

- one account configured → that account is used
- several configured → the **default account** is set with `/proton-auth` →
  _Set default account_, or the tool errors and lists the configured accounts

`PROTON_EMAIL` / `PROTON_BRIDGE_PASSWORD` env overrides still apply, but only
when a tool call does **not** name an account (env wins over the file, as
before).

> **Bridge "combined mode":** if Bridge is configured to combine all addresses
> of an Proton account into one IMAP mailbox, the addresses are not separable
> over IMAP. Configure separate Bridge mailboxes per address if you need
> per-address tool accounts.

## Settings & config file

The config file next to the extension (default:
`~/.pi/agent/extensions/proton/config.json`, overridable with
`PROTON_CONFIG_PATH`) holds credentials **and** settings:

```json
{
  "defaultAccount": "personal",
  "accounts": {
    "personal": { "email": "me@protonmail.com", "bridgePassword": "…" },
    "work": { "email": "me@protonmail.ch", "bridgePassword": "…" }
  },
  "settings": { "allowSend": false, "confirmSends": true, "bcc": ["self"] }
}
```

- **Backward compatible:** the legacy single-account shape
  (`{ "email", "bridgePassword", "settings" }`) keeps working — it is treated as
  one account (keyed by its email address, implicitly the default) and migrated
  to the multi-account shape the next time the config is written. Missing
  `settings` fall back to the safe defaults (`allowSend: false`,
  `confirmSends: true`).
- **`settings.bcc`** (optional): addresses always appended to Bcc on
  `proton_send` / `proton_reply` / `proton_draft` (deduped against the per-call
  `bcc` parameter). The special value `"self"` resolves to the sending
  account's own email address. Default: none.
- `/proton-auth` manages **accounts** (add, update, set default — and preserves
  existing settings).
- `/proton-config` manages **settings** (and preserves all accounts).
- Both keep the file at mode **0600**.

### Where Bridge lives (optional)

Defaults assume Proton Mail Bridge runs **on this machine** (loopback). Override
via environment variables if Bridge is elsewhere (e.g. another WireGuard peer):

| Env var                                 | Default                                     | Purpose                                                                                        |
| --------------------------------------- | ------------------------------------------- | ---------------------------------------------------------------------------------------------- |
| `PROTON_IMAP_HOST` / `PROTON_IMAP_PORT` | `127.0.0.1` / `1143`                        | Bridge IMAP endpoint                                                                           |
| `PROTON_SMTP_HOST` / `PROTON_SMTP_PORT` | `127.0.0.1` / `1025`                        | Bridge SMTP endpoint                                                                           |
| `PROTON_TLS_CA_FILE`                    | _(unset)_                                   | Bridge CA cert to verify; when unset the local self-signed cert is accepted (safe on loopback) |
| `PROTON_CONFIG_PATH`                    | `~/.pi/agent/extensions/proton/config.json` | Config file location                                                                           |

Bridge serves STARTTLS with a self-signed certificate. On loopback accepting it
is fine; set `PROTON_TLS_CA_FILE` to verify instead. Bridge must be listening on
an interface reachable from where pi runs (loopback by default).

## Tools

| Tool                     | Purpose                                                                                                          |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| `proton_folders`         | List folders/labels with message + unread counts                                                                 |
| `proton_list`            | List recent emails (newest first); optional `query` full-text search, `unreadOnly`                               |
| `proton_read`            | Read an email by id: headers, text body, attachment list                                                         |
| `proton_send`            | Compose a new email (to/cc/bcc, text or html) — **sends only when `allowSend` is true; otherwise saves a draft** |
| `proton_reply`           | Reply to an email by id (threads via Reply-To/Message-ID/References) — same send guard as `proton_send`          |
| `proton_draft`           | Save a draft to the Drafts folder (never sends); optionally replace an existing draft                            |
| `proton_mark`            | Mark read/unread/starred/unstarred                                                                               |
| `proton_move`            | Move to another folder/label (e.g. `trash`, `spam`, or an exact mailbox name)                                    |
| `proton_save_attachment` | Download an attachment to a local file (max 100 MB)                                                              |

All tools accept the optional `account` parameter (see [Multi-account](#multi-account)).

Folder aliases: `inbox`, `sent`, `starred`, `drafts`, `spam`, `trash`,
`archive`, `all` — or pass an exact mailbox name. Proton distinguishes
**folders** (exclusive, under `Folders/<name>`) from **labels** (additive,
under `Labels/<name>`); `proton_folders` lists the exact paths.

## Commands

- `/proton-auth` — manage accounts (add a new one, update an existing one,
  set the default) and test the Bridge connection
- `/proton-status` — show all accounts + settings and test the Bridge IMAP
  connection of each account
- `/proton-config` — show settings and toggle `allowSend` / `confirmSends`
  (persisted to the config file, mode 0600)

## Notes

- Message ids are IMAP UIDs **per folder** — always pass the `folder` the id
  came from (proton_list output says which mailbox it was).
- **Bridge must be running and signed in.** If a connection fails, the error
  says so explicitly. Bridge polls Proton every ~20s, so remote changes can lag
  slightly; the first sync after adding an account can take a while on large
  mailboxes.
- **Moving out of `All Mail`:** `All Mail` is a union view, not a real folder;
  a MOVE whose source is `All Mail` is accepted but does nothing. To file an
  archived message, COPY it to the destination folder instead (see AGENTS.md).
- Dependencies: `imapflow` (IMAP), `nodemailer` (SMTP + MIME), `mailparser`
  (MIME parsing). Reinstall with `npm install` in this directory.

## Installing on another machine

The repo is a standard pi package, so the easiest way is `pi install`:

```bash
# from a local checkout (e.g. the hub workspace on the machine running Bridge)
pi install /path/to/pi-proton

# or from GitHub, once a remote exists
pi install git:github.com/breitlip/pi-proton
```

`pi install` clones the repo and runs `npm install` for the runtime
dependencies. The config file still defaults to
`~/.pi/agent/extensions/proton/config.json` regardless of install location.

Alternatively, clone directly into pi's extension directory:

```bash
git clone https://github.com/breitlip/pi-proton ~/.pi/agent/extensions/proton
cd ~/.pi/agent/extensions/proton && npm install
```

Then run `/proton-auth` in pi (or set the env vars). **Run this on the machine
where Proton Mail Bridge is running** (loopback Bridge), or point
`PROTON_IMAP_HOST`/`PROTON_SMTP_HOST` at a Bridge reachable over your network.

## Development

```bash
npm run check     # lint (biome) + typecheck (tsc) + tests (node --test)
npm test          # unit + registration + enforcement tests (no network)
npm run test:live # additionally run live Bridge tests (needs a running Bridge)
npm run format    # biome --write
```

The enforcement test (`test/enforcement.test.ts`) is the key one: with a temp
config at `allowSend: false` it invokes `proton_send`/`proton_reply` with the
SMTP transport factory and IMAP client factory stubbed, and asserts that **no
SMTP transport is ever created** while the IMAP draft-append path is used.

For agent-oriented notes on working on this repo (invariants, gotchas, release
flow), see [AGENTS.md](AGENTS.md).
