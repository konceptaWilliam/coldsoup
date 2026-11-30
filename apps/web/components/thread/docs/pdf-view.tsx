"use client";

import { useEffect, useRef } from "react";

const MAX_CANVAS_PIXELS = 8_000_000;

// Renders every page to a canvas, lazily as it nears the viewport. pdf.js
// instead of an <iframe>: iOS (and the PWA) shows only page 1 in an iframe.
export default function PdfView({ url, onFail }: { url: string; onFail: () => void }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let observer: IntersectionObserver | null = null;
    let destroy: (() => void) | null = null;

    (async () => {
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      // Copied to public/ by scripts/copy-viewer-assets.mjs (predev/prebuild).
      pdfjs.GlobalWorkerOptions.workerSrc = "/pdf.worker.min.mjs";
      const task = pdfjs.getDocument({ url });
      // Cleanup may have run while the import was pending; destroy was still null then.
      if (cancelled) {
        void task.destroy();
        return;
      }
      destroy = () => void task.destroy();
      const pdf = await task.promise;
      if (cancelled) {
        void task.destroy();
        return;
      }

      const first = await pdf.getPage(1);
      const base = first.getViewport({ scale: 1 });
      const aspect = `${base.width} / ${base.height}`;
      const ratio = window.devicePixelRatio || 1;

      const render = async (n: number, slot: HTMLDivElement) => {
        const page = await pdf.getPage(n);
        const unit = page.getViewport({ scale: 1 });
        // iOS refuses canvases above ~16.7 MP; stay well under it.
        const scale = Math.min(
          (slot.clientWidth / unit.width) * ratio,
          Math.sqrt(MAX_CANVAS_PIXELS / (unit.width * unit.height)),
        );
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.floor(viewport.width);
        canvas.height = Math.floor(viewport.height);
        canvas.style.width = "100%";
        canvas.style.height = "auto";
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        await page.render({ canvasContext: ctx, viewport }).promise;
        if (!cancelled) slot.replaceChildren(canvas);
      };

      observer = new IntersectionObserver(
        (entries) => {
          for (const e of entries) {
            if (!e.isIntersecting) continue;
            const slot = e.target as HTMLDivElement;
            observer?.unobserve(slot);
            render(Number(slot.dataset.page), slot).catch(() => undefined);
          }
        },
        { rootMargin: "800px 0px" },
      );

      host.replaceChildren();
      for (let n = 1; n <= pdf.numPages; n++) {
        const slot = document.createElement("div");
        slot.dataset.page = String(n);
        slot.className = "w-full bg-white shadow-sm";
        slot.style.aspectRatio = aspect;
        host.appendChild(slot);
        observer.observe(slot);
      }
    })().catch(() => {
      if (!cancelled) failRef.current();
    });

    return () => {
      cancelled = true;
      observer?.disconnect();
      destroy?.();
    };
  }, [url]);

  return <div ref={hostRef} className="flex flex-col gap-3 p-3 bg-ink/5 min-h-full" />;
}
