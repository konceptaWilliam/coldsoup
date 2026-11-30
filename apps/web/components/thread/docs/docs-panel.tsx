"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { trpc } from "@/lib/trpc/client";
import { docFileError } from "@/lib/docs-policy";
import { uploadDoc, DocValidationError, type UploadedDoc } from "@/lib/upload-doc";
import { DocRow } from "./doc-row";

const DocViewer = dynamic(() => import("./doc-viewer").then((m) => m.DocViewer), { ssr: false });

type Upload = {
  key: string;
  file: File;
  progress: number;
  error: string | null;
  uploaded?: UploadedDoc;
  fatal?: boolean;
};

const ACCEPT = ".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip";

// tRPC client errors carry the server code on `data.code`.
function isConflict(e: unknown): boolean {
  return (e as { data?: { code?: unknown } } | null)?.data?.code === "CONFLICT";
}

export function DocsPanel({ threadId, onClose }: { threadId: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const { data: docs = [], isLoading } = trpc.docs.list.useQuery({ threadId });
  const { data: thumbs = {} } = trpc.docs.thumbUrls.useQuery({ threadId }, { staleTime: 30 * 60_000 });
  const [uploads, setUploads] = useState<Upload[]>([]);
  const [viewing, setViewing] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  // Escape closes the panel. An open viewer handles Escape itself (window capture
  // + stopImmediatePropagation); the `viewing` check covers any ordering gap.
  const viewingRef = useRef(viewing);
  viewingRef.current = viewing;
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape" || viewingRef.current || e.defaultPrevented) return;
      // Leave Escape to an in-progress rename input.
      if (e.target instanceof HTMLInputElement && e.target.type !== "file") return;
      closeRef.current();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const patch = (key: string, p: Partial<Upload>) =>
    setUploads((us) => us.map((u) => (u.key === key ? { ...u, ...p } : u)));
  const drop = (key: string) => setUploads((us) => us.filter((u) => u.key !== key));

  async function run(u: Upload) {
    let uploaded = u.uploaded;
    patch(u.key, { progress: 0, error: null });
    const done = () => {
      drop(u.key);
      void utils.docs.list.invalidate({ threadId });
      void utils.docs.thumbUrls.invalidate({ threadId });
    };
    try {
      await uploadDoc(threadId, u.file, utils.client.docs, (f) => patch(u.key, { progress: f }), {
        resume: uploaded,
        onUploaded: (x) => {
          uploaded = x;
          patch(u.key, { uploaded: x });
        },
      });
      done();
    } catch (e) {
      // CONFLICT from finalize: the doc is already in (an earlier attempt landed).
      if (isConflict(e)) done();
      else patch(u.key, { error: e instanceof Error ? e.message : "Upload failed", fatal: e instanceof DocValidationError });
    }
  }

  function add(files: FileList | File[]) {
    const items: Upload[] = Array.from(files).map((file) => ({
      key: crypto.randomUUID(),
      file,
      progress: 0,
      error: docFileError({ name: file.name, size: 0 }),
      fatal: !!docFileError({ name: file.name, size: 0 }),
    }));
    setUploads((us) => [...us, ...items]);
    // One at a time: image re-encoding is memory-heavy on phones.
    void (async () => {
      for (const it of items) if (!it.error) await run(it);
    })();
  }

  // Stop propagation so the thread composer's own drop handler doesn't also attach the files.
  const dragProps = {
    onDragOver: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(true);
    },
    onDragLeave: (e: React.DragEvent) => {
      if (e.currentTarget === e.target) setDragging(false);
    },
    onDrop: (e: React.DragEvent) => {
      e.preventDefault();
      e.stopPropagation();
      setDragging(false);
      if (e.dataTransfer.files.length) add(e.dataTransfer.files);
    },
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-stretch md:items-center justify-center bg-ink/20"
      onClick={(e) => e.target === e.currentTarget && onClose()}
      {...dragProps}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Docs"
        className={`bg-surface border w-full md:max-w-xl md:mx-4 h-full md:h-[80vh] flex flex-col ${
          dragging ? "border-accent" : "border-border"
        }`}
      >
        <header className="px-4 py-3 border-b border-border flex items-center gap-2 flex-shrink-0">
          <span className="flex-1 font-mono text-sm font-semibold text-ink">
            <span className="text-muted-2">· </span>docs
          </span>
          <button
            onClick={() => inputRef.current?.click()}
            className="font-mono text-[11px] px-2.5 py-2 border border-pastel-deep text-pastel-ink flex items-center min-h-[36px]"
            style={{ background: "var(--pastel)" }}
          >
            + upload
          </button>
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center text-muted hover:text-ink"
          >
            ✕
          </button>
          <input
            ref={inputRef}
            type="file"
            multiple
            accept={ACCEPT}
            className="hidden"
            onChange={(e) => {
              if (e.target.files?.length) add(e.target.files);
              e.target.value = "";
            }}
          />
        </header>

        <div className="flex-1 overflow-y-auto">
          {uploads.length > 0 && (
            <ul>
              {uploads.map((u) => (
                <li key={u.key} className="px-4 py-2.5 border-b border-border">
                  <div className="flex items-center gap-2">
                    <span className="flex-1 min-w-0 font-mono text-xs text-ink truncate">{u.file.name}</span>
                    {u.error ? (
                      <>
                        {!u.fatal && (
                          <button onClick={() => void run(u)} className="font-mono text-[11px] underline text-ink">
                            Retry
                          </button>
                        )}
                        <button onClick={() => drop(u.key)} className="font-mono text-[11px] underline text-muted">
                          Remove
                        </button>
                      </>
                    ) : (
                      <span className="font-mono text-[11px] text-muted">{Math.round(u.progress * 100)}%</span>
                    )}
                  </div>
                  {u.error ? (
                    <p className="font-mono text-[11px] text-red-600 mt-1">{u.error}</p>
                  ) : (
                    <div className="h-0.5 bg-ink/10 mt-1.5">
                      <div className="h-full bg-ink transition-[width]" style={{ width: `${u.progress * 100}%` }} />
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}

          {isLoading ? (
            <p className="p-6 font-mono text-xs text-muted">Loading…</p>
          ) : docs.length === 0 && uploads.length === 0 ? (
            <div className="flex flex-col items-center justify-center gap-3 p-10 text-center h-full">
              <p className="font-mono text-xs text-muted">No docs yet. Drop files here or upload.</p>
              <button
                onClick={() => inputRef.current?.click()}
                className="font-mono text-xs px-3 py-2 border border-border-strong text-ink"
              >
                Upload
              </button>
            </div>
          ) : (
            <ul>
              {docs.map((d) => (
                <DocRow key={d.id} doc={d} thumbUrl={thumbs[d.id]} onOpen={() => setViewing(d.id)} />
              ))}
            </ul>
          )}
        </div>
      </div>

      {viewing && <DocViewer docId={viewing} onClose={() => setViewing(null)} />}
    </div>
  );
}
