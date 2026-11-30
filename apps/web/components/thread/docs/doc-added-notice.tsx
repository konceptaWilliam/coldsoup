"use client";

import { useState } from "react";
import dynamic from "next/dynamic";
import { systemEventText, type SystemEvent } from "@/lib/system-event";

const DocViewer = dynamic(() => import("./doc-viewer").then((m) => m.DocViewer), { ssr: false });

export function DocAddedNotice({ event }: { event: Extract<SystemEvent, { kind: "doc_added" }> }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="flex justify-center my-3 px-4">
      <span className="font-mono text-[11px] text-muted text-center leading-relaxed max-w-[85%]">
        {systemEventText(event)}{" "}
        <button onClick={() => setOpen(true)} className="underline font-semibold text-ink hover:opacity-70">
          Open →
        </button>
      </span>
      {open && <DocViewer docId={event.docId} onClose={() => setOpen(false)} />}
    </div>
  );
}
