import { test } from "node:test";
import assert from "node:assert/strict";
import { systemEventText } from "../lib/system-event.ts";

const base = { kind: "blob_evolved", userId: "u1", userName: "William", shape: "cloud" } as const;

test("blob_evolved text", () => {
  assert.equal(
    systemEventText({ ...base, level: 2, shiny: false }),
    "William reached Lv2 and unlocked cloud",
  );
});

test("blob_evolved shiny text", () => {
  assert.equal(
    systemEventText({ ...base, level: 3, shape: "sun", shiny: true }),
    "✨ William reached Lv3 and it's SHINY",
  );
});

test("doc_added text", () => {
  assert.equal(
    systemEventText({ kind: "doc_added", actorName: "William", docId: "d1", docName: "Contract.pdf" }),
    "William added Contract.pdf to docs",
  );
});

test("doc_removed text", () => {
  assert.equal(
    systemEventText({ kind: "doc_removed", actorName: "William", docName: "Contract.pdf" }),
    "William removed Contract.pdf from docs",
  );
});
