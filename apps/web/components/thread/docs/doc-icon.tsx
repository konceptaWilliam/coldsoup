import { extOf } from "@/lib/docs-policy";

// Square file-type badge ("PDF", "DOCX", …) for docs without a thumbnail.
export function DocIcon({ name, size = 40 }: { name: string; size?: number }) {
  const ext = extOf(name).toUpperCase() || "FILE";
  return (
    <div
      className="flex items-center justify-center border border-border-strong bg-surface font-mono font-semibold text-muted flex-shrink-0"
      style={{ width: size, height: size, fontSize: Math.max(9, size / 4.5) }}
      aria-hidden
    >
      {ext.slice(0, 4)}
    </div>
  );
}
