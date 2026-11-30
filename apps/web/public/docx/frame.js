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
  parent.postMessage({ type: "ready" }, "*");
})();
