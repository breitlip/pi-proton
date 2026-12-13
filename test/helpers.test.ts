import assert from "node:assert/strict";
import { test } from "node:test";
import type { MessageStructureObject } from "imapflow";
import {
  findAttachmentPart,
  formatAddress,
  formatAddresses,
  resolveFolder,
  toAddressList,
  toTextList,
  truncate,
} from "../index.ts";

test("resolveFolder maps Proton system-folder aliases", () => {
  assert.equal(resolveFolder(), "INBOX");
  assert.equal(resolveFolder("inbox"), "INBOX");
  assert.equal(resolveFolder("sent"), "Sent");
  assert.equal(resolveFolder("sent mail"), "Sent");
  assert.equal(resolveFolder("drafts"), "Drafts");
  assert.equal(resolveFolder("draft"), "Drafts");
  assert.equal(resolveFolder("starred"), "Starred");
  assert.equal(resolveFolder("spam"), "Spam");
  assert.equal(resolveFolder("junk"), "Spam");
  assert.equal(resolveFolder("trash"), "Trash");
  assert.equal(resolveFolder("archive"), "Archive");
  assert.equal(resolveFolder("all"), "All Mail");
  assert.equal(resolveFolder("all mail"), "All Mail");
});

test("resolveFolder passes unknown folders/labels through (trimmed)", () => {
  // Custom Proton folders live under Folders/ and labels under Labels/; those
  // exact mailbox paths (as returned by proton_folders) are passed through.
  assert.equal(resolveFolder("  My Folder  "), "My Folder");
  assert.equal(resolveFolder("Folders/Work"), "Folders/Work");
  assert.equal(resolveFolder("Labels/Important"), "Labels/Important");
});

test("toTextList normalizes strings, arrays, and empties", () => {
  assert.equal(toTextList(undefined), undefined);
  assert.equal(toTextList(""), undefined);
  assert.deepEqual(toTextList("  a@b.c  "), ["a@b.c"]);
  assert.deepEqual(toTextList([" a@b.c ", "", "c@d.e"]), ["a@b.c", "c@d.e"]);
  assert.equal(toTextList(["", "  "]), undefined);
});

test("truncate leaves short text alone and marks long text", () => {
  assert.equal(truncate("hello", 10), "hello");
  assert.equal(truncate("hello world", 5), "hello\n… [truncated at 5 chars]");
  const long = "x".repeat(1000);
  const out = truncate(long, 100);
  assert.ok(out.startsWith("x".repeat(100)));
  assert.ok(out.includes("[truncated at 100 chars]"));
});

test("formatAddress handles name, address, and missing", () => {
  assert.equal(formatAddress(), "unknown");
  assert.equal(formatAddress({ address: "a@b.c" }), "a@b.c");
  assert.equal(formatAddress({ name: "A B", address: "a@b.c" }), "A B <a@b.c>");
  assert.equal(formatAddress({ name: "A B" }), "unknown");
});

test("formatAddresses joins with commas", () => {
  assert.equal(formatAddresses(), "");
  assert.equal(formatAddresses(undefined), "");
  assert.equal(formatAddresses([]), "");
  assert.equal(formatAddresses([{ name: "A", address: "a@b.c" }, { address: "c@d.e" }]), "A <a@b.c>, c@d.e");
});

test("toAddressList normalizes mailparser v3 address objects", () => {
  // mailparser v3 shape: { value: [...], html, text }
  const mailparserShape = {
    value: [
      { address: "alice@example.com", name: "Alice" },
      { address: "bob@example.com", name: "" },
    ],
    html: "<html>",
    text: "Alice <alice@example.com>, bob@example.com",
  };
  assert.deepEqual(toAddressList(mailparserShape), [
    { name: "Alice", address: "alice@example.com" },
    { name: "", address: "bob@example.com" },
  ]);

  // plain address, plain string, arrays, and empties
  assert.deepEqual(toAddressList({ name: "A", address: "a@b.c" }), [{ name: "A", address: "a@b.c" }]);
  assert.deepEqual(toAddressList("  a@b.c"), [{ address: "a@b.c" }]);
  assert.deepEqual(toAddressList(["a@b.c", "c@d.e"]), [{ address: "a@b.c" }, { address: "c@d.e" }]);
  assert.equal(toAddressList(undefined), undefined);
  assert.equal(toAddressList(""), undefined);
  assert.equal(toAddressList({ value: [] }), undefined);
  assert.equal(toAddressList({ value: [{ name: "no address" }] }), undefined);
});

test("findAttachmentPart finds nested attachments case-insensitively", () => {
  const tree: MessageStructureObject = {
    type: "multipart/mixed",
    childNodes: [
      { type: "text/plain", disposition: "inline" },
      {
        type: "multipart/alternative",
        childNodes: [
          { type: "text/html" },
          {
            type: "application/pdf",
            disposition: "attachment",
            dispositionParameters: { filename: "Report.PDF" },
            part: "2.2",
          },
        ],
      },
    ],
  };
  const found = findAttachmentPart(tree, "report.pdf");
  assert.deepEqual(found, { key: "2.2", contentType: "application/pdf" });
  assert.equal(findAttachmentPart(tree, "missing.pdf"), null);

  // disposition without dispositionParameters (filename in the disposition string)
  const tree2: MessageStructureObject = {
    type: "application/octet-stream",
    disposition: 'attachment; filename="notes.txt"',
    part: "3",
  };
  assert.deepEqual(findAttachmentPart(tree2, "NOTES.TXT"), { key: "3", contentType: "application/octet-stream" });
});
