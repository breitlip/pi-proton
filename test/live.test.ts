/**
 * Live IMAP tests — skipped unless PROTON_LIVE=1 is set.
 *
 * These require Proton Mail Bridge to be running on this machine (default
 * 127.0.0.1:1143) with a configured account. Credentials come from the usual
 * sources: PROTON_EMAIL + PROTON_BRIDGE_PASSWORD, or the config file
 * (PROTON_CONFIG_PATH, defaulting to the live install path).
 *
 *   PROTON_LIVE=1 npm run test:live
 */

import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

const LIVE = process.env.PROTON_LIVE === "1";
const SKIP_REASON = "set PROTON_LIVE=1 to run live Proton Mail tests (requires a running Proton Mail Bridge)";

function bridgeImapTarget(): { host: string; port: number } {
  return {
    host: process.env.PROTON_IMAP_HOST?.trim() || "127.0.0.1",
    port: Number(process.env.PROTON_IMAP_PORT?.trim()) || 1143,
  };
}

function liveCredentials(): { email: string; bridgePassword: string } | null {
  const envEmail = process.env.PROTON_EMAIL?.trim();
  const envPass = process.env.PROTON_BRIDGE_PASSWORD?.trim();
  if (envEmail && envPass) return { email: envEmail, bridgePassword: envPass.replace(/\s+/g, "") };
  const path =
    process.env.PROTON_CONFIG_PATH?.trim() || join(homedir(), ".pi", "agent", "extensions", "proton", "config.json");
  if (existsSync(path)) {
    try {
      const cfg = JSON.parse(readFileSync(path, "utf8")) as {
        email?: string;
        bridgePassword?: string;
        defaultAccount?: string;
        accounts?: Record<string, { email?: string; bridgePassword?: string }>;
      };
      // Legacy single-account shape.
      if (cfg.email?.trim() && cfg.bridgePassword) {
        return { email: cfg.email.trim(), bridgePassword: cfg.bridgePassword.replace(/\s+/g, "") };
      }
      // Multi-account shape: prefer the default account, else the first one.
      if (cfg.accounts) {
        const names = Object.keys(cfg.accounts);
        const name = (cfg.defaultAccount && names.includes(cfg.defaultAccount) ? cfg.defaultAccount : names[0]) as
          | string
          | undefined;
        const entry = name ? cfg.accounts[name] : undefined;
        if (entry?.email?.trim() && entry.bridgePassword) {
          return { email: entry.email.trim(), bridgePassword: entry.bridgePassword.replace(/\s+/g, "") };
        }
      }
    } catch {
      // fall through
    }
  }
  return null;
}

test("live: proton_list returns the inbox", { skip: LIVE ? false : SKIP_REASON }, async () => {
  const mod = await import("../index.ts");
  const { createMockPi, getTool, makeCtx } = await import("./mock-pi.ts");
  const { pi, mock } = createMockPi();
  mod.default(pi);

  const res = (await getTool(mock, "proton_list").execute(
    "1",
    { folder: "inbox", limit: 3 },
    undefined,
    undefined,
    makeCtx().ctx,
  )) as {
    content: Array<{ text: string }>;
    isError?: boolean;
  };
  assert.equal(res.isError, undefined, res.content.map((c) => c.text).join("\n"));
  assert.match(res.content[0].text, /INBOX/);
});

test("live: create + delete a test draft", { skip: LIVE ? false : SKIP_REASON }, async () => {
  const creds = liveCredentials();
  if (!creds) throw new Error("live test requires credentials (PROTON_EMAIL/PROTON_BRIDGE_PASSWORD or config file)");

  const mod = await import("../index.ts");
  const { createMockPi, getTool, makeCtx } = await import("./mock-pi.ts");
  const { pi, mock } = createMockPi();
  mod.default(pi);

  const subject = `pi-proton live test ${Date.now()}`;
  const res = (await getTool(mock, "proton_draft").execute(
    "1",
    { subject, body: "pi-proton live test draft — safe to delete" },
    undefined,
    undefined,
    makeCtx().ctx,
  )) as { content: Array<{ text: string }>; isError?: boolean };
  assert.equal(res.isError, undefined, res.content.map((c) => c.text).join("\n"));
  assert.match(res.content[0].text, /Draft saved/);

  // Cleanup: find the draft by subject and delete it via the Bridge.
  const { ImapFlow } = await import("imapflow");
  const { host, port } = bridgeImapTarget();
  const client = new ImapFlow({
    host,
    port,
    secure: false, // STARTTLS (Bridge default).
    auth: { user: creds.email, pass: creds.bridgePassword },
    logger: false,
    connectionTimeout: 20_000,
    tls: { rejectUnauthorized: false, minVersion: "TLSv1.2" },
  } as never);
  try {
    await client.connect();
    await client.mailboxOpen("Drafts", { readOnly: false });
    const uids = (await client.search({ text: subject }, { uid: true })) || [];
    assert.ok(uids.length > 0, "created draft should be findable in Drafts");
    for (const uid of uids) {
      await client.messageDelete(String(uid), { uid: true });
    }
  } finally {
    try {
      await client.logout();
    } catch {
      // ignore
    }
  }
});
