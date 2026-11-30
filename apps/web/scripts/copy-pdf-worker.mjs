// Copies the pdf.js worker into public/ so it is served as a plain static
// file. Importing it through webpack (new URL(..., import.meta.url)) breaks
// the Next 14 production build: Terser fails on the .mjs asset.
import { copyFileSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";

const require = createRequire(import.meta.url);
const src = join(dirname(require.resolve("pdfjs-dist/package.json")), "legacy/build/pdf.worker.min.mjs");
mkdirSync("public", { recursive: true });
copyFileSync(src, join("public", "pdf.worker.min.mjs"));
