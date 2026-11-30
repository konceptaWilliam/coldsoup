"use client";

import { useEffect, useRef } from "react";

// .docx rendered locally with docx-preview; the file never leaves our infra.
export default function DocxView({ url, onFail }: { url: string; onFail: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [{ renderAsync }, res] = await Promise.all([import("docx-preview"), fetch(url)]);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const blob = await res.blob();
      if (cancelled || !hostRef.current) return;
      await renderAsync(blob, hostRef.current, undefined, {
        inWrapper: true,
        ignoreLastRenderedPageBreak: true,
      });
    })().catch(() => {
      if (!cancelled) failRef.current();
    });
    return () => {
      cancelled = true;
    };
  }, [url]);

  return <div ref={hostRef} className="overflow-x-auto min-h-full" />;
}
