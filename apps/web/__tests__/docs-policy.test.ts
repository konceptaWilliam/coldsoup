import { test } from "node:test";
import assert from "node:assert/strict";
import {
  MAX_DOC_SIZE,
  extOf,
  originalMatchesPath,
  isDocExt,
  mimeForExt,
  docFileError,
  buildDocPath,
  isDocPathForThread,
  normalizeDocName,
  defaultDocName,
  downloadName,
  previewKind,
  formatBytes,
  withDownloadParam,
} from "../lib/docs-policy.ts";

const T = "6f1c2a3b-4d5e-4f60-8a7b-9c0d1e2f3a4b";
const U = "0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d";

test("extOf: lower-cased extension, none for dotfiles and trailing dots", () => {
  assert.equal(extOf("Report.PDF"), "pdf");
  assert.equal(extOf("a.b.docx"), "docx");
  assert.equal(extOf(".env"), "");
  assert.equal(extOf("noext"), "");
  assert.equal(extOf("trailing."), "");
});

test("isDocExt: allowed list only, no prototype keys", () => {
  for (const e of ["jpg", "jpeg", "png", "gif", "webp", "pdf", "doc", "docx", "xls", "xlsx", "ppt", "pptx", "txt", "csv", "zip"]) {
    assert.equal(isDocExt(e), true, e);
  }
  for (const e of ["mp4", "mp3", "exe", "html", "svg", "", "constructor", "toString"]) {
    assert.equal(isDocExt(e), false, e);
  }
});

test("mimeForExt", () => {
  assert.equal(mimeForExt("pdf"), "application/pdf");
  assert.equal(mimeForExt("docx"), "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  assert.equal(mimeForExt("webp"), "image/webp");
  assert.equal(mimeForExt("exe"), "application/octet-stream");
});

test("docFileError: type and size", () => {
  assert.equal(docFileError({ name: "a.pdf", size: 10 }), null);
  assert.equal(docFileError({ name: "a.pdf", size: MAX_DOC_SIZE }), null);
  assert.match(docFileError({ name: "a.pdf", size: MAX_DOC_SIZE + 1 }) ?? "", /a\.pdf: 25\.0 MB, limit is 25 MB/);
  assert.equal(docFileError({ name: "clip.mp4", size: 10 }), "clip.mp4: file type not allowed in docs");
});

test("buildDocPath / isDocPathForThread", () => {
  const path = buildDocPath(T, U, "pdf");
  assert.equal(path, `${T}/${U}.pdf`);
  assert.equal(isDocPathForThread(path, T), true);
  assert.equal(isDocPathForThread(path, U), false, "other thread");
  assert.equal(isDocPathForThread(`${T}/${U}.exe`, T), false, "bad ext");
  assert.equal(isDocPathForThread(`${T}/../x/${U}.pdf`, T), false, "traversal");
  assert.equal(isDocPathForThread(`${T}/notauuid.pdf`, T), false);
  assert.equal(isDocPathForThread(`${T}/${U}.pdf/extra`, T), false);
});

test("normalizeDocName: trims, 1..200", () => {
  assert.equal(normalizeDocName("  Contract v2  "), "Contract v2");
  assert.equal(normalizeDocName("   "), null);
  assert.equal(normalizeDocName("x".repeat(200)), "x".repeat(200));
  assert.equal(normalizeDocName("x".repeat(201)), null);
});

test("defaultDocName: trimmed original, clipped to 200, never empty", () => {
  assert.equal(defaultDocName(" scan.pdf "), "scan.pdf");
  assert.equal(defaultDocName("y".repeat(250)).length, 200);
  assert.equal(defaultDocName("   "), "file");
});

test("downloadName: original, but .webp when the image was compressed", () => {
  assert.equal(downloadName("Kvitto å.pdf", `${T}/${U}.pdf`), "Kvitto å.pdf");
  assert.equal(downloadName("receipt.jpg", `${T}/${U}.webp`), "receipt.webp");
  assert.equal(downloadName("photo.webp", `${T}/${U}.webp`), "photo.webp");
  assert.equal(downloadName("anim.gif", `${T}/${U}.gif`), "anim.gif");
  assert.equal(downloadName("noext", `${T}/${U}.webp`), "noext.webp");
});

test("previewKind", () => {
  assert.equal(previewKind("image/webp"), "image");
  assert.equal(previewKind("application/pdf"), "pdf");
  assert.equal(previewKind(mimeForExt("docx")), "docx");
  assert.equal(previewKind("text/plain"), "text");
  assert.equal(previewKind("text/csv"), "text");
  assert.equal(previewKind(mimeForExt("xlsx")), "none");
  assert.equal(previewKind("application/msword"), "none");
  assert.equal(previewKind("application/zip"), "none");
});

test("formatBytes", () => {
  assert.equal(formatBytes(512), "512 B");
  assert.equal(formatBytes(2048), "2 KB");
  assert.equal(formatBytes(5 * 1024 * 1024), "5.0 MB");
});

test("withDownloadParam: encodes the name once (å/ä/ö survive)", () => {
  assert.equal(
    withDownloadParam("https://x.supabase.co/storage/v1/object/sign/thread-docs/a.pdf?token=t", "Avtal åäö & co.pdf"),
    "https://x.supabase.co/storage/v1/object/sign/thread-docs/a.pdf?token=t&download=Avtal%20%C3%A5%C3%A4%C3%B6%20%26%20co.pdf",
  );
  assert.equal(withDownloadParam("https://h/p", "a.pdf"), "https://h/p?download=a.pdf");
});

test("defaultDocName: clips by code point, never splits a surrogate pair", () => {
  const out = defaultDocName("a".repeat(199) + "😀😀");
  assert.equal(Array.from(out).length, 200);
  assert.ok(out.endsWith("😀"));
});

test("normalizeDocName: counts code points like Postgres char_length", () => {
  assert.notEqual(normalizeDocName("😀".repeat(200)), null);
  assert.equal(normalizeDocName("😀".repeat(201)), null);
});

test("originalMatchesPath: extension must match, except images compressed to webp", () => {
  assert.equal(originalMatchesPath("a.pdf", "t/x.pdf"), true);
  assert.equal(originalMatchesPath("a.pdf", "t/x.zip"), false);
  assert.equal(originalMatchesPath("receipt.jpg", "t/x.webp"), true);
  assert.equal(originalMatchesPath("a.pdf", "t/x.webp"), false);
  assert.equal(originalMatchesPath("a.PDF", "t/x.pdf"), true);
});
