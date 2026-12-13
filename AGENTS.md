# AGENTS.md — working on pi-proton

Guidance for AI agents (and humans) making changes in this repo. The user-facing
docs are in [README.md](README.md); this file covers structure, invariants, and
gotchas. This repo is a sibling of `pi-gmail` — same architecture, different
transport endpoint and folder model. Read `pi-gmail/AGENTS.md` too; most
IMAP/MIME/test gotchas there apply here verbatim.

## What this is

A **single-file pi extension** (`index.ts`) that exposes Proton Mail to pi as
tools, via the **local Proton Mail Bridge** (IMAP/SMTP). Proton Mail has no
public IMAP/SMTP server; Bridge decrypts mail on the local machine and serves
IMAP/SMTP on loopback by default. No third-party cloud. pi loads `index.ts`
with jiti; the pi extension API (`ExtensionAPI`, `ctx.ui.*`, `AgentToolResult`)
is typed from the published `@earendil-works/pi-coding-agent` package
(devDependency).

## Deployment target

Bridge runs on **m5** (`plainm5`, the MacBook M5 Max, WireGuard `10.0.0.3`) in
the Plaincode fleet, and the user wants pi-proton to **run there** — i.e. the pi
session using this extension runs on the machine where Bridge is reachable at
loopback. Defaults therefore point at `127.0.0.1`. Do **not** hardcode m5 or
its WG IP; use the `PROTON_IMAP_HOST` / `PROTON_SMTP_HOST` env overrides if a
non-loopback Bridge is ever needed.

## Hard rules

- **Keep the extension a single file** (`index.ts`) unless there is a strong reason.
- **Never rename tools or change parameter shapes** — other pi sessions rely on
  `proton_folders`, `proton_list`, `proton_read`, `proton_send`, `proton_reply`,
  `proton_draft`, `proton_mark`, `proton_move`, `proton_save_attachment` and
  their current parameters. Additive optional parameters are fine; removing or
  tightening existing ones is not.
- **Draft-only is the safe default.** `allowSend` defaults to `false`; do not
  flip the default or make sending reachable without an explicit user toggle.
- **Never commit `config.json`, `node_modules`, or credentials** (gitignored).
  Every write of the config file must `chmod 0600`.
- Tool results must always state what actually happened: `Sent … (Message-ID: …)`
  vs `NOT SENT — <reason> … saved as a draft`.
- **Never log or echo the Bridge password.** It is stripped of whitespace only.

## Commands

```bash
npm run check     # lint (biome) + typecheck (tsc) + tests — must pass before pushing
npm test          # node --test via jiti/register: helpers, registration, enforcement
npm run test:live # + live Bridge tests (needs a running Bridge; sets PROTON_LIVE=1 itself)
npm run lint      # biome check .
npm run format    # biome check --write .
npm run typecheck # tsc --noEmit
```

CI (`.github/workflows/ci.yml`) runs `npm ci && npm run check` on push/PR.

## Architecture notes

- **Config path is fixed at module load**: `CONFIG_PATH` reads
  `PROTON_CONFIG_PATH` (or the default `~/.pi/agent/extensions/proton/config.json`)
  once, when `index.ts` is evaluated. Tests set the env var **before**
  dynamically importing `index.ts`.
- **Settings are read from disk at call time** (`getSettings()` per invocation),
  so `/proton-config` toggles take effect immediately without re-registering
  tools. Tool _descriptions_ are computed at registration time — they reflect
  the mode at load, while result text always reflects reality.
- **Bridge connection config** is read from env at call time via
  `bridgeImapConfig()` / `bridgeSmtpConfig()` / `bridgeTlsOptions()`. Defaults
  are loopback (`127.0.0.1:1143` IMAP, `127.0.0.1:1025` SMTP), STARTTLS
  (`secure: false`), and `tls.rejectUnauthorized: false` (self-signed cert; safe
  on loopback) unless `PROTON_TLS_CA_FILE` is set.
- **Send guard**: `resolveSendPermission(ctx, {to, subject})` implements the
  matrix — `allowSend=false` → draft; `confirmSends=true` + no UI (headless) →
  refuse + draft; `confirmSends=true` + UI → `ctx.ui.confirm`, decline → draft;
  `confirmSends=false` → send. Identical to pi-gmail.
- **Test seams** (named exports, used only by tests):
  `__setImapClientFactory(fn|null)` and `__setSmtpTransportFactory(fn|null)`
  (pass `null` to restore defaults). The enforcement test relies on the SMTP
  factory _never being called_ when `allowSend=false`.
- **Drafts**: `buildRawMail()` builds MIME with a nodemailer stream transport
  (no network), then IMAP `APPEND` to `Drafts` with `\Draft`. Bridge forwards an
  APPEND-with-`\Draft` to Proton as a real draft, synced to web/mobile.
- **Replies**: `prepareReply()` fetches the original once and derives
  `to`/`subject`/`inReplyTo`/`references`; both the send and the draft path use
  the same derived headers.
- **Bridge connect errors** are wrapped by `bridgeConnectionError()` to point at
  the usual causes (Bridge not running / wrong Bridge password).
- Config file shape (multi-account):
  `{ defaultAccount?, accounts: { name: { email, bridgePassword } }, settings: { allowSend, confirmSends, bcc? } }`.
  Legacy single-account files (`{ email, bridgePassword, settings }`) must keep
  working — `readNormalized()` treats them as one account (keyed by email,
  implicitly the default) and `saveAccount`/`saveSettings` migrate them to the
  multi-account shape on the next write.
- Multi-account: every tool takes an optional `account` param (name, email, or
  local part — case-insensitive). Resolution: explicit param → env credentials
  (only when no param) → single account → `defaultAccount` → error listing
  accounts. `resolveAccount()` is the only place that resolves. The `account`
  param is validated against configured accounts only — never accept free-form
  credentials from tool parameters.

## Proton-specific gotchas (vs pi-gmail)

- **Folder model differs.** Proton system folders are top-level IMAP mailboxes
  (`INBOX`, `Sent`, `Drafts`, `Trash`, `Spam`, `Archive`, `All Mail`, `Starred`)
  — there is **no `[Gmail]/…` prefix**. User **folders** (exclusive) live under
  `Folders/<name>`; user **labels** (additive) under `Labels/<name>`.
  `resolveFolder()` maps aliases and passes anything else through verbatim, so
  custom folders/labels must be addressed by their exact mailbox path (as
  returned by `proton_folders`). Do not "helpfully" prefix names.
- **`All Mail` is a union view, not a storage location.** A MOVE whose source is
  `All Mail` is accepted by Bridge but does nothing (no "remove from All Mail"
  op exists). To file an archived message into a folder, **COPY** it to
  `Folders/<name>` and verify it landed (UIDPLUS `COPYUID`). COPY from All Mail
  works; MOVE from it does not. Same-location moves are no-ops.
- **Labels cause apparent duplication** over IMAP: a labeled message appears in
  both its primary folder and every `Labels/<x>` mailbox. Folder counts/listings
  are not deduplicated.
- **Moving to Trash strips labels** (matches Proton web behavior); restoring
  does not bring them back.
- **No `X-GM-LABELS`** (Gmail-only IMAP extension). Standard IMAP SEARCH works;
  `proton_list`'s `query` uses `SEARCH TEXT`.
- **Initial sync latency**: right after adding a Bridge account, mailboxes can
  be empty/partial until Bridge syncs from Proton. There is no sync-progress API.
- **Bridge must be running and signed in.** Connection errors surface via
  `bridgeConnectionError()`; don't swallow them into a generic message.
- **Bridge password ≠ Proton login password.** It is generated/shown by Bridge.
  `/proton-auth` prompts for it explicitly.

## Shared gotchas (inherited from pi-gmail — do not regress)

- **mailparser v3 address shape**: `from`/`to`/`cc` come back as
  `{ value: [{name, address}], html, text }`, _not_ `{name, address}`. Always
  normalize with `toAddressList()`.
- **imapflow return types**: `fetchOne()` → `false | FetchMessageObject |
  undefined` (check `!msg || !msg.x`); `search()` → `number[] | false |
  undefined` (use `|| []`, not `?? []`); folder counts require
  `client.list({ statusQuery: { messages: true, unseen: true } })` then
  `m.status?.messages`; the option is `connectionTimeout`, not `connectTimeout`.
- **pi UI API**: `ctx.ui.notify(msg, type)` accepts only `"info" | "warning" |
  "error"`; `ctx.ui.input(title, placeholder)` — second arg is a placeholder;
  `ctx.ui.select(title, options)` returns the chosen string (or `undefined`).
- **Tool execute signature**: `execute(toolCallId, params, signal, onUpdate,
  ctx)` — `ctx` (with `hasUI`/`ui`) is the 5th argument.
- **Typecheck setup**: `tsconfig.json` needs `allowImportingTsExtensions` with
  `noEmit`; `skipLibCheck` on. `"type": "module"` so tsc treats TS files as ESM.
- **Tests**: `node --import jiti/register --test "test/*.test.ts"`. Post-load
  monkey-patching of `nodemailer`/`imapflow` does NOT affect the jiti-loaded
  module — use the seams instead.
- **Biome**: `complexity/useOptionalChain` is disabled in `biome.json` because it
  suggests `!msg?.x` which is wrong for `false | object` unions.
- **`AgentToolResult`** has no `isError` field in pi's types, but the runtime
  honors it; the local `ToolResult` type extends it.

## Live install & release flow

- This extension is meant to be installed **on the machine running Bridge**
  (m5). From the hub workspace on that machine:

  ```bash
  pi install /path/to/plaincode/repos/tools/pi-proton
  ```

  Pi loads it from the resolved path without copying, so working-tree edits are
  live in new pi sessions. Run `npm install` in the checkout when dependencies
  change. Credentials are unaffected — `CONFIG_PATH` is fixed at
  `~/.pi/agent/extensions/proton/config.json` regardless of where the code lives.

- Smoke-test that pi still loads the extension, e.g.:

  ```bash
  pi -p "Use the proton_folders tool and report the first 3 folders. If missing, say TOOL_MISSING"
  ```

  Draft-only behavior check: asking pi to call `proton_send` must return
  `NOT SENT — sending is disabled (allowSend=false — draft-only mode) …` and
  create a draft in `Drafts` (clean up test drafts afterwards via IMAP `search`
  - `messageDelete`).

- Live tests need a running Bridge: `PROTON_LIVE=1 npm run test:live`.
- Commit with clear messages; push to `main` on `origin`
  (`git@github.com:breitlip/pi-proton.git`). CI must be green before pushing.
