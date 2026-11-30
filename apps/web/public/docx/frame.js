// Runs inside public/docx/frame.html, a sandboxed opaque-origin iframe. The
// parent posts the .docx bytes; docx-preview renders them into this document,
// so anything a malicious file smuggles into the DOM is trapped here.
/* global docx */
(function () {
  var rendered = false;
  window.addEventListener("message", async function (e) {
    if (e.source !== window.parent || !e.data || e.data.type !== "render" || rendered) return;
    rendered = true;
    try {
      await docx.renderAsync(e.data.buffer, document.body, undefined, {
        inWrapper: true,
        ignoreLastRenderedPageBreak: true,
      });
      parent.postMessage({ type: "done" }, "*");
    } catch {
      parent.postMessage({ type: "error" }, "*");
    }
  });

  // The sandbox blocks popups and top navigation, so links would do nothing
  // (or navigate this frame). Hand them to the parent, which vets the protocol.
  // In-document "#anchor" links stay here and scroll normally.
  document.addEventListener(
    "click",
    function (e) {
      var target = e.target;
      var a = target && target.closest ? target.closest("a[href]") : null;
      if (!a) return;
      var raw = a.getAttribute("href") || "";
      if (raw.charAt(0) === "#") return;
      e.preventDefault();
      parent.postMessage({ type: "link", href: a.href }, "*");
    },
    true,
  );

  // Focus inside the frame swallows key events; forward Escape so the viewer closes.
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") parent.postMessage({ type: "escape" }, "*");
  });

  parent.postMessage({ type: "ready" }, "*");
})();
