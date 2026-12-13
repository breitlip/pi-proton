import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import { envCredentials, resolveAccount } from "../index.ts";

/**
 * resolveAccount decides which credentials a tool call uses. The interesting
 * case: a setup that only sets PROTON_EMAIL/PROTON_BRIDGE_PASSWORD has no
 * config.json, but models still pass the account they were asked about — that
 * must resolve to the env credentials instead of failing with "not configured".
 */
describe("resolveAccount", () => {
  const had = { email: process.env.PROTON_EMAIL, pass: process.env.PROTON_BRIDGE_PASSWORD };

  beforeEach(() => {
    // No config file: PROTON_CONFIG_PATH points into the void.
    process.env.PROTON_CONFIG_PATH = "/gibt/es/nicht/proton-config.json";
  });

  afterEach(() => {
    if (had.email === undefined) delete process.env.PROTON_EMAIL;
    else process.env.PROTON_EMAIL = had.email;
    if (had.pass === undefined) delete process.env.PROTON_BRIDGE_PASSWORD;
    else process.env.PROTON_BRIDGE_PASSWORD = had.pass;
  });

  test("env alone resolves without an account parameter", () => {
    process.env.PROTON_EMAIL = "me@protonmail.com";
    process.env.PROTON_BRIDGE_PASSWORD = "abcd efgh ijkl";
    const creds = resolveAccount();
    assert.equal(creds.email, "me@protonmail.com");
    assert.equal(creds.bridgePassword, "abcdefghijkl", "whitespace must be stripped");
  });

  test("env alone resolves when the caller names the account", () => {
    process.env.PROTON_EMAIL = "me@protonmail.com";
    process.env.PROTON_BRIDGE_PASSWORD = "abcdefghijkl";
    assert.equal(resolveAccount("me@protonmail.com").email, "me@protonmail.com");
    assert.equal(resolveAccount("me").email, "me@protonmail.com", "only the local part should suffice");
    assert.equal(resolveAccount("ME@ProtonMail.COM").email, "me@protonmail.com");
  });

  test("an unknown account still fails when only env is set", () => {
    process.env.PROTON_EMAIL = "me@protonmail.com";
    process.env.PROTON_BRIDGE_PASSWORD = "abcdefghijkl";
    assert.throws(() => resolveAccount("someone@example.com"), /not configured|Unknown/i);
  });

  test("nothing configured throws", () => {
    delete process.env.PROTON_EMAIL;
    delete process.env.PROTON_BRIDGE_PASSWORD;
    assert.throws(() => resolveAccount(), /not configured/i);
    assert.equal(envCredentials(), null);
  });

  test("half credentials are not enough", () => {
    process.env.PROTON_EMAIL = "me@protonmail.com";
    delete process.env.PROTON_BRIDGE_PASSWORD;
    assert.equal(envCredentials(), null);
    assert.throws(() => resolveAccount(), /not configured/i);
  });
});
