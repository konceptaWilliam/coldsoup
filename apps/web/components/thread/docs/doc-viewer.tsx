"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { trpc } from "@/lib/trpc/client";
import { TEXT_PREVIEW_MAX, formatBytes, previewKind } from "@/lib/docs-policy";
import { DocIcon } from "./doc-icon";
import { downloadDoc } from "./download";

const Loading = () => <div className="p-6 font-mono text-xs text-muted">Loading…</div>;
const PdfView = dynamic(() => import("./pdf-view"), { ssr: false, loading: Loading });
const DocxView = dynamic(() => import("./docx-view"), { ssr: false, loading: Loading });

function TextView({ url, onFail }: { url: string; onFail: () => void }) {
  const [text, setText] = useState<{ body: string; cut: boolean } | null>(null);
  // onFail is a new closure on every viewer render; a ref keeps the fetch keyed to url only.
  const failRef = useRef(onFail);
  failRef.current = onFail;
  useEffect(() => {
    let cancelled = false;
    fetch(url)
      .then(async (res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const blob = await res.blob();
        const body = await blob.slice(0, TEXT_PREVIEW_MAX).text();
        if (!cancelled) setText({ body, cut: blob.size > TEXT_PREVIEW_MAX });
      })
      .catch(() => !cancelled && failRef.current());
    return () => {
      cancelled = true;
    };
  }, [url]);
  if (!text) return <Loading />;
  return (
    <div className="p-4">
      {text.cut && <p className="font-mono text-[11px] text-muted mb-2">Showing the first 1 MB. Download for the rest.</p>}
      <pre className="font-mono text-xs text-ink whitespace-pre-wrap break-words">{text.body}</pre>
    </div>
  );
}

export function DocViewer({ docId, onClose }: { docId: string; onClose: () => void }) {
  const utils = trpc.useUtils();
  const docQ = trpc.docs.get.useQuery({ docId }, { retry: false });
  const urlQ = trpc.docs.getUrl.useQuery(
    { docId, mode: "view" },
    { enabled: docQ.isSuccess, retry: false, staleTime: 4 * 60_000 },
  );
  const [retried, setRetried] = useState(false);
  const [failed, setFailed] = useState(false);

  // Capture phase + stopImmediatePropagation: Escape closes only the viewer, not whatever
  // panel or composer state sits underneath and listens for it too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      onClose();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [onClose]);

  const gone = docQ.error?.data?.code === "NOT_FOUND" || urlQ.error?.data?.code === "NOT_FOUND";
  // The doc was deleted under us: refetch the list so its row disappears.
  useEffect(() => {
    if (gone) void utils.docs.list.invalidate();
  }, [gone, utils]);

  // First failure: the signed URL may have expired, so fetch a fresh one once.
  const onFail = () => {
    if (!retried) {
      setRetried(true);
      void urlQ.refetch();
    } else {
      setFailed(true);
    }
  };

  const doc = docQ.data;
  const kind = doc ? previewKind(doc.mime_type) : "none";
  const download = () =>
    downloadDoc(() => utils.client.docs.getUrl.query({ docId, mode: "download" })).catch(() => setFailed(true));

  let body: React.ReactNode;
  if (gone) {
    body = <p className="p-6 font-mono text-xs text-muted">This doc no longer exists.</p>;
  } else if (docQ.error || urlQ.error) {
    body = <p className="p-6 font-mono text-xs text-muted">Couldn&apos;t load this doc.</p>;
  } else if (!doc || !urlQ.data) {
    body = <Loading />;
  } else if (failed || kind === "none") {
    body = (
      <div className="flex flex-col items-center justify-center gap-3 p-10 h-full">
        <DocIcon name={doc.storage_path} size={72} />
        <p className="font-mono text-xs text-muted">No preview available · {formatBytes(doc.size_bytes)}</p>
        <button onClick={download} className="font-mono text-xs px-3 py-2 border border-border-strong text-ink">
          Download
        </button>
      </div>
    );
  } else if (kind === "image") {
    body = (
      <div className="flex items-center justify-center p-4 min-h-full">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={urlQ.data} alt={doc.name} className="max-w-full max-h-[80vh] object-contain" onError={onFail} />
      </div>
    );
  } else if (kind === "pdf") {
    body = <PdfView url={urlQ.data} onFail={onFail} />;
  } else if (kind === "docx") {
    body = <DocxView url={urlQ.data} onFail={onFail} onEscape={onClose} />;
  } else {
    body = <TextView url={urlQ.data} onFail={onFail} />;
  }

  return (
    <div
      className="fixed inset-0 z-[60] flex items-stretch md:items-center justify-center bg-black/60"
      onClick={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={doc?.name ?? "Doc"}
        className="bg-surface border border-border w-full md:max-w-4xl md:mx-4 h-full md:h-[90vh] flex flex-col">
        <header className="px-4 py-3 border-b border-border flex items-center gap-2 flex-shrink-0">
          <span className="flex-1 min-w-0 font-mono text-sm font-semibold text-ink truncate">{doc?.name ?? ""}</span>
          {doc && (
            <button
              onClick={download}
              className="font-mono text-[11px] px-2.5 py-2 border border-border-strong text-ink min-h-[36px]"
            >
              Download
            </button>
          )}
          <button
            onClick={onClose}
            aria-label="Close"
            className="w-9 h-9 flex items-center justify-center text-muted hover:text-ink"
          >
            ✕
          </button>
        </header>
        <div className="flex-1 overflow-auto">{body}</div>
      </div>
    </div>
  );
}
