"use client";

import { trpc } from "@/lib/trpc/client";

export function DocsButton({ threadId, onClick }: { threadId: string; onClick: () => void }) {
  const { data } = trpc.docs.list.useQuery({ threadId }, { staleTime: 60_000 });
  const count = data?.length ?? 0;
  return (
    <button
      onClick={onClick}
      title="Docs"
      aria-label={count ? `Docs (${count})` : "Docs"}
      className="relative w-9 h-9 flex items-center justify-center text-muted hover:text-ink transition-colors flex-shrink-0"
    >
      <svg
        xmlns="http://www.w3.org/2000/svg"
        width="18" height="18" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="2"
        strokeLinecap="round" strokeLinejoin="round"
      >
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
        <polyline points="14 2 14 8 20 8" />
        <line x1="8" y1="13" x2="16" y2="13" />
        <line x1="8" y1="17" x2="13" y2="17" />
      </svg>
      {count > 0 && (
        <span className="absolute top-0 right-0 min-w-[16px] h-4 px-1 bg-ink text-surface font-mono text-[10px] leading-4 text-center">
          {count}
        </span>
      )}
    </button>
  );
}
