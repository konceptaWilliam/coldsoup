"use client";

import { useRef, useState } from "react";
import { trpc } from "@/lib/trpc/client";
import { formatBytes, normalizeDocName, type ThreadDoc } from "@/lib/docs-policy";
import { DocIcon } from "./doc-icon";
import { downloadDoc } from "./download";

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString("en", { month: "short", day: "numeric", year: "numeric" });
}

export function DocRow({
  doc,
  thumbUrl,
  onOpen,
}: {
  doc: ThreadDoc;
  thumbUrl: string | undefined;
  onOpen: () => void;
}) {
  const utils = trpc.useUtils();
  const [menu, setMenu] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(doc.name);
  const [error, setError] = useState<string | null>(null);
  // Enter/Escape unmount the focused input, which can fire a stray blur.
  const skipBlur = useRef(false);

  const refresh = () => {
    void utils.docs.list.invalidate({ threadId: doc.thread_id });
    void utils.docs.thumbUrls.invalidate({ threadId: doc.thread_id });
  };
  const rename = trpc.docs.rename.useMutation({
    onSuccess: () => {
      setEditing(false);
      setError(null);
      refresh();
    },
    onError: (e) => (e.data?.code === "NOT_FOUND" ? refresh() : setError(e.message)),
  });
  const remove = trpc.docs.remove.useMutation({
    onSuccess: refresh,
    onError: (e) => (e.data?.code === "NOT_FOUND" ? refresh() : setError(e.message)),
  });

  const submitRename = () => {
    if (rename.isPending) return;
    const name = normalizeDocName(draft);
    if (!name) return setError("Name must be 1–200 characters");
    if (name === doc.name) return setEditing(false);
    rename.mutate({ docId: doc.id, name });
  };

  const action = (fn: () => void) => () => {
    setMenu(false);
    fn();
  };

  return (
    <li className="relative flex items-center gap-3 px-4 py-2.5 border-b border-border">
      <button onClick={onOpen} className="flex-shrink-0" aria-label={`Preview ${doc.name}`}>
        {thumbUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={thumbUrl} alt="" className="w-10 h-10 object-cover border border-border" />
        ) : (
          <DocIcon name={doc.storage_path} />
        )}
      </button>

      <div className="flex-1 min-w-0">
        {editing ? (
          <input
            autoFocus
            value={draft}
            maxLength={200}
            onChange={(e) => {
              skipBlur.current = false;
              setDraft(e.target.value);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                skipBlur.current = true;
                submitRename();
              }
              if (e.key === "Escape") {
                skipBlur.current = true;
                setDraft(doc.name);
                setEditing(false);
                setError(null);
              }
            }}
            onBlur={() => {
              if (skipBlur.current) {
                skipBlur.current = false;
                return;
              }
              submitRename();
            }}
            className="w-full font-mono text-sm text-ink bg-surface border border-border-strong px-1.5 py-0.5"
          />
        ) : (
          <button onClick={onOpen} className="block w-full text-left font-mono text-sm text-ink truncate">
            {doc.name}
          </button>
        )}
        <p className="font-mono text-[11px] text-muted truncate">
          {doc.profiles?.display_name ?? "Someone"} · {formatDate(doc.created_at)} · {formatBytes(doc.size_bytes)}
        </p>
        {error && <p className="font-mono text-[11px] text-red-600">{error}</p>}
      </div>

      <button
        onClick={() => setMenu((m) => !m)}
        aria-label="Doc actions"
        className="w-9 h-9 flex items-center justify-center text-muted hover:text-ink flex-shrink-0"
      >
        ⋯
      </button>

      {menu && (
        <>
          <div className="fixed inset-0 z-10" onClick={() => setMenu(false)} />
          <div className="absolute right-4 top-11 z-20 bg-surface border border-border-strong shadow-md flex flex-col min-w-[140px]">
            {[
              ["Preview", action(onOpen)],
              [
                "Download",
                action(() =>
                  void downloadDoc(() => utils.client.docs.getUrl.query({ docId: doc.id, mode: "download" })).catch(
                    () => setError("Download failed"),
                  ),
                ),
              ],
              ["Rename", action(() => {
                setDraft(doc.name);
                setEditing(true);
              })],
              ["Delete", action(() => {
                if (confirm(`Delete "${doc.name}" from docs?`)) remove.mutate({ docId: doc.id });
              })],
            ].map(([label, fn]) => (
              <button
                key={label as string}
                onClick={fn as () => void}
                className={`text-left font-mono text-xs px-3 py-2.5 hover:bg-ink/5 ${label === "Delete" ? "text-red-600" : "text-ink"}`}
              >
                {label as string}
              </button>
            ))}
          </div>
        </>
      )}
    </li>
  );
}
