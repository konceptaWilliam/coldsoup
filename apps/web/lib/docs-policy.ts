// Pure rules for thread docs (spec: docs/superpowers/specs/2026-11-30-thread-docs-design.md).
// No runtime imports, so it unit-tests with `node --test`. Shared by the
// docs tRPC router and the web client.

export const DOC_BUCKET = "thread-docs";
export const MAX_DOC_SIZE = 25 * 1024 * 1024; // matches the bucket's file_size_limit
export const MAX_DOC_NAME = 200;
export const TEXT_PREVIEW_MAX = 1024 * 1024;

const MIME_BY_EXT: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  gif: "image/gif",
  webp: "image/webp",
  pdf: "application/pdf",
  doc: "application/msword",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  xls: "application/vnd.ms-excel",
  xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  txt: "text/plain",
  csv: "text/csv",
  zip: "application/zip",
};

export type ThreadDoc = {
  id: string;
  thread_id: string;
  name: string;
  original_name: string;
  storage_path: string;
  mime_type: string;
  size_bytes: number;
  width: number | null;
  height: number | null;
  uploaded_by: string | null;
  created_at: string;
  profiles: { id: string; display_name: string; avatar_url: string | null } | null;
};

export type PreviewKind = "image" | "pdf" | "docx" | "text" | "none";

export function extOf(name: string): string {
  const i = name.lastIndexOf(".");
  return i > 0 && i < name.length - 1 ? name.slice(i + 1).toLowerCase() : "";
}

// Finalize guard: the stored object's extension must match what the client
// said it uploaded. Images may become .webp (client-side compression).
export function originalMatchesPath(originalName: string, path: string): boolean {
  const orig = extOf(originalName);
  const stored = extOf(path);
  if (orig === stored) return true;
  return stored === "webp" && ["jpg", "jpeg", "png", "gif", "webp"].includes(orig);
}

export function isDocExt(ext: string): boolean {
  return Object.prototype.hasOwnProperty.call(MIME_BY_EXT, ext);
}

// The stored content type is derived from the extension, never from the
// client: browsers report empty or odd types for Office files.
export function mimeForExt(ext: string): string {
  return isDocExt(ext) ? MIME_BY_EXT[ext] : "application/octet-stream";
}

export function docFileError(file: { name: string; size: number }): string | null {
  if (!isDocExt(extOf(file.name))) return `${file.name}: file type not allowed in docs`;
  if (file.size > MAX_DOC_SIZE) {
    return `${file.name}: ${(file.size / 1024 / 1024).toFixed(1)} MB, limit is 25 MB`;
  }
  return null;
}

export function buildDocPath(threadId: string, id: string, ext: string): string {
  return `${threadId}/${id}.${ext}`;
}

const UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}";
const DOC_PATH = new RegExp(`^(${UUID})/${UUID}\\.([a-z0-9]+)$`);

// finalize accepts only a path createUpload could have issued for this thread.
export function isDocPathForThread(path: string, threadId: string): boolean {
  const m = DOC_PATH.exec(path);
  return !!m && m[1] === threadId && isDocExt(m[2]);
}

export function normalizeDocName(raw: string): string | null {
  const name = raw.trim();
  const len = Array.from(name).length;
  return len >= 1 && len <= MAX_DOC_NAME ? name : null;
}

export function defaultDocName(originalName: string): string {
  return Array.from(originalName.trim()).slice(0, MAX_DOC_NAME).join("") || "file";
}

// Original filename, except a compressed image gets .webp so it opens.
export function downloadName(originalName: string, storagePath: string): string {
  if (extOf(storagePath) !== "webp" || extOf(originalName) === "webp") return originalName;
  const i = originalName.lastIndexOf(".");
  const base = i > 0 ? originalName.slice(0, i) : originalName;
  return `${base}.webp`;
}

export function previewKind(mimeType: string): PreviewKind {
  if (mimeType.startsWith("image/")) return "image";
  if (mimeType === MIME_BY_EXT.pdf) return "pdf";
  if (mimeType === MIME_BY_EXT.docx) return "docx";
  if (mimeType === MIME_BY_EXT.txt || mimeType === MIME_BY_EXT.csv) return "text";
  return "none";
}

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// supabase-js's own `download` option URL-encodes and then encodeURI()s the
// whole URL, double-encoding non-ASCII names. Append it ourselves.
export function withDownloadParam(signedUrl: string, name: string): string {
  return `${signedUrl}${signedUrl.includes("?") ? "&" : "?"}download=${encodeURIComponent(name)}`;
}
