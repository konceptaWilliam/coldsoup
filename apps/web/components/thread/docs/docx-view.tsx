"use client";

import { useEffect, useRef } from "react";

const LOAD_TIMEOUT_MS = 20_000;
const RENDER_TIMEOUT_MS = 20_000;

// .docx rendered locally with docx-preview; the file never leaves our infra.
// docx-preview writes document-controlled strings into innerHTML and link hrefs,
// so it runs only inside public/docx/frame.html: sandboxed with allow-scripts
// alone (opaque origin, no popups/top navigation) and locked down by its own CSP.
// We fetch the bytes here and hand them over by postMessage. The frame posts
// back link clicks and Escape, which we handle for its whole lifetime.
export default function DocxView({
  url,
  onFail,
  onEscape,
}: {
  url: string;
  onFail: () => void;
  onEscape?: () => void;
}) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const failRef = useRef(onFail);
  failRef.current = onFail;
  const escapeRef = useRef(onEscape);
  escapeRef.current = onEscape;

  useEffect(() => {
    let finished = false;
    let ready = false;
    let buffer: ArrayBuffer | null = null;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const finish = () => {
      finished = true;
      clearTimeout(timer);
      clearTimeout(loadTimer);
    };
    const fail = () => {
      if (finished) return;
      finish();
      failRef.current();
    };
    // "ready" and the fetch can land in either order; send once both are in.
    const send = () => {
      const win = iframeRef.current?.contentWindow;
      if (finished || !ready || !buffer || !win) return;
      const payload = buffer;
      buffer = null;
      // Opaque-origin frame: "*" is the only targetOrigin that reaches it.
      win.postMessage({ type: "render", buffer: payload }, "*", [payload]);
      timer = setTimeout(fail, RENDER_TIMEOUT_MS);
    };
    const openLink = (href: unknown) => {
      if (typeof href !== "string") return;
      let parsed: URL;
      try {
        parsed = new URL(href);
      } catch {
        return;
      }
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return;
      window.open(parsed.href, "_blank", "noopener,noreferrer");
    };
    function onMessage(e: MessageEvent) {
      if (e.source !== iframeRef.current?.contentWindow) return;
      const data = e.data as { type?: unknown; href?: unknown } | null;
      const type = data?.type;
      if (type === "ready") {
        ready = true;
        clearTimeout(loadTimer);
        send();
      } else if (type === "done") {
        finish();
      } else if (type === "error") {
        fail();
      } else if (type === "link") {
        openLink(data?.href);
      } else if (type === "escape") {
        escapeRef.current?.();
      }
    }

    window.addEventListener("message", onMessage);
    // The frame itself may never come up (404, CSP): fail over if no "ready".
    const loadTimer = setTimeout(fail, LOAD_TIMEOUT_MS);
    fetch(url)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.arrayBuffer();
      })
      .then((b) => {
        buffer = b;
        send();
      })
      .catch(fail);

    return () => {
      finish();
      window.removeEventListener("message", onMessage);
    };
  }, [url]);

  return (
    <div className="h-full">
      {/* keyed on url: a fresh frame per signed URL, since each frame renders once */}
      <iframe
        key={url}
        ref={iframeRef}
        src="/docx/frame.html"
        sandbox="allow-scripts"
        title="Document preview"
        className="block w-full h-full border-0 bg-white"
      />
    </div>
  );
}
