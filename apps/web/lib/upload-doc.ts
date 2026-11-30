import { resizeImageIfNeeded, mediaDimensions } from "@/lib/file-utils";
import { docFileError } from "@/lib/docs-policy";

// The slice of the vanilla tRPC client this needs (utils.client.docs).
export type DocUploadApi = {
  createUpload: {
    mutate: (i: { threadId: string; fileName: string; size: number }) => Promise<{
      path: string;
      signedUrl: string;
      contentType: string;
    }>;
  };
  finalize: {
    mutate: (i: {
      threadId: string;
      path: string;
      originalName: string;
      width?: number;
      height?: number;
    }) => Promise<unknown>;
  };
};

// PUT to a signed upload URL. supabase-js uploadToSignedUrl has no progress.
function xhrPut(url: string, file: File, contentType: string, onProgress: (f: number) => void): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url);
    xhr.setRequestHeader("content-type", contentType);
    xhr.setRequestHeader("cache-control", "max-age=3600");
    xhr.setRequestHeader("x-upsert", "false");
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) onProgress(Math.min(0.99, e.loaded / e.total));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Upload failed"));
    xhr.send(file);
  });
}

/** Local size/type rejection; retrying cannot help. */
export class DocValidationError extends Error {}

export type UploadedDoc = { path: string; width?: number; height?: number };

/** Compress (images only) → signed upload → finalize. Throws a user-facing Error. */
export async function uploadDoc(
  threadId: string,
  raw: File,
  api: DocUploadApi,
  onProgress: (fraction: number) => void,
  opts: { resume?: UploadedDoc; onUploaded?: (u: UploadedDoc) => void } = {},
): Promise<void> {
  const { resume, onUploaded } = opts;
  const typeError = docFileError({ name: raw.name, size: 0 });
  if (typeError) throw new DocValidationError(typeError);
  onProgress(0);
  if (resume) {
    // Bytes already uploaded: finalize only (idempotent server-side).
    await api.finalize.mutate({ threadId, originalName: raw.name, ...resume });
    onProgress(1);
    return;
  }
  const file = await resizeImageIfNeeded(raw);
  const sizeError = docFileError({ name: file.name, size: file.size });
  if (sizeError) throw new DocValidationError(sizeError.replace(file.name, raw.name));
  const dims = file.type.startsWith("image/") ? await mediaDimensions(file) : null;

  const { path, signedUrl, contentType } = await api.createUpload.mutate({
    threadId,
    fileName: file.name,
    size: file.size,
  });
  await xhrPut(signedUrl, file, contentType, onProgress);
  const uploaded: UploadedDoc = { path, ...(dims ?? {}) };
  onUploaded?.(uploaded);
  await api.finalize.mutate({ threadId, originalName: raw.name, ...uploaded });
  onProgress(1);
}
