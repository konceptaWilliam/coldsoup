// The signed URL carries ?download=<name>, so Storage answers with
// Content-Disposition: attachment and the browser keeps the page.
export async function downloadDoc(getUrl: () => Promise<string>): Promise<void> {
  const url = await getUrl();
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noopener";
  document.body.appendChild(a);
  a.click();
  a.remove();
}
