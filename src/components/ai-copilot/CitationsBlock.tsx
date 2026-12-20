import React from "react";
import { BookOpen, FileText } from "lucide-react";
import type { AiCitation } from "@/types/ai";
import { cn } from "@/lib/utils";

export interface CitationsBlockProps {
  citations?: AiCitation[];
  onSelectDoc?: (citation: AiCitation) => void;
  className?: string;
}

export const CitationsBlock: React.FC<CitationsBlockProps> = ({
  citations,
  onSelectDoc,
  className,
}) => {
  if (!citations || citations.length === 0) return null;

  return (
    <div className={cn("mt-2.5 border-t border-neutral-100 pt-2.5", className)}>
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        <BookOpen className="h-3.5 w-3.5 text-neutral-400" />
        <span>Document Citations ({citations.length})</span>
      </div>

      <div className="space-y-1.5">
        {citations.map((citation, idx) => {
          const content = (
            <>
              <div className="mb-0.5 flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-700">
                <span className="flex min-w-0 items-center gap-1.5">
                  <FileText className="h-3.5 w-3.5 shrink-0 text-emerald-600" />
                  <span className="font-semibold text-emerald-700">
                    {citation.label || `[S${idx + 1}]`}
                  </span>
                  <span className="truncate">{citation.fileName}</span>
                </span>
                {citation.pageNumber != null && citation.pageNumber > 0 && (
                  <span className="shrink-0 text-[10px] text-neutral-500">
                    Page {citation.pageNumber}
                  </span>
                )}
              </div>
              {citation.snippet && (
                <p className="line-clamp-2 text-[11px] italic text-neutral-500">
                  &ldquo;{citation.snippet}&rdquo;
                </p>
              )}
            </>
          );

          if (onSelectDoc) {
            return (
              <button
                key={citation.chunkId || `cit-${idx}`}
                type="button"
                onClick={() => onSelectDoc(citation)}
                className="w-full rounded-lg border border-neutral-200/70 bg-neutral-50/40 p-2 text-left text-xs transition-colors hover:border-emerald-300 hover:bg-emerald-50/40"
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={citation.chunkId || `cit-${idx}`}
              className="rounded-lg border border-neutral-200/60 bg-neutral-50/40 p-2 text-xs"
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
};
