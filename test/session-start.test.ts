/**
 * The session_start notice is deliberately silent in the normal, safe state
 * (account configured + draft-only) because pi's info toast is a single slot
 * shared by all extensions. It only speaks up on anomalies: no account
 * configured, or real sending enabled.
 */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, test } from "node:test";
import ext from "../index.ts";
import { createMockPi, makeCtx } from "./mock-pi.ts";

const ENV_KEYS = ["PROTON_EMAIL", "PROTON_BRIDGE_PASSWORD", "PROTON_CONFIG_PATH"] as const;

describe("session_start notice (anomalies only)", () => {
  let dir: string;
  let configPath: string;
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const key of ENV_KEYS) saved[key] = process.env[key];
    dir = mkdtempSync(join(tmpdir(), "pi-proton-startup-"));
    configPath = join(dir, "config.json");
    process.env.PROTON_CONFIG_PATH = configPath;
    delete process.env.PROTON_EMAIL;
    delete process.env.PROTON_BRIDGE_PASSWORD;
  });

  afterEach(() => {
    for (const key of ENV_KEYS) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    rmSync(dir, { recursive: true, force: true });
  });

  function writeConfig(settings: Record<string, unknown> | undefined): void {
    const config: Record<string, unknown> = {
      defaultAccount: "personal",
      accounts: { personal: { email: "me@protonmail.com", bridgePassword: "testpw" } },
    };
    if (settings !== undefined) config.settings = settings;
    writeFileSync(configPath, JSON.stringify(config));
  }

  async function fireSessionStart(): Promise<Array<{ message: string; type?: string }>> {
    const { pi, mock } = createMockPi();
    ext(pi);
    const { ctx, notifications } = makeCtx();
    const handlers = mock.events.get("session_start") ?? [];
    assert.ok(handlers.length >= 1, "session_start handler must be registered");
    for (const handler of handlers) await handler({}, ctx);
    return notifications;
  }

  test("configured + draft-only (explicit) → silent", async () => {
    writeConfig({ allowSend: false, confirmSends: true });
    assert.deepEqual(await fireSessionStart(), []);
  });

  test("configured + draft-only (defaults, no settings key) → silent", async () => {
    writeConfig(undefined);
    assert.deepEqual(await fireSessionStart(), []);
  });

  test("no account configured → info nudge pointing at /proton-auth", async () => {
    const notifications = await fireSessionStart();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "info");
    assert.match(notifications[0]?.message ?? "", /proton-auth/i);
  });

  test("allowSend=true + confirmSends=true → warning with confirmation note", async () => {
    writeConfig({ allowSend: true, confirmSends: true });
    const notifications = await fireSessionStart();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "warning");
    assert.match(notifications[0]?.message ?? "", /SENDING ENABLED/);
    assert.match(notifications[0]?.message ?? "", /confirmation/i);
  });

  test("allowSend=true + confirmSends=false → warning flags unconfirmed sends", async () => {
    writeConfig({ allowSend: true, confirmSends: false });
    const notifications = await fireSessionStart();
    assert.equal(notifications.length, 1);
    assert.equal(notifications[0]?.type, "warning");
    assert.match(notifications[0]?.message ?? "", /WITHOUT confirmation/i);
  });
});
