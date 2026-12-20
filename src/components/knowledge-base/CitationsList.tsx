import * as React from "react";
import { BookOpen, FileText } from "lucide-react";
import type { RAGCitation } from "@/types/knowledge-base";

export interface CitationsListProps {
  citations: RAGCitation[];
  onSelectCitation?: (citation: RAGCitation) => void;
  className?: string;
}

export const CitationsList: React.FC<CitationsListProps> = ({
  citations,
  onSelectCitation,
  className = "",
}) => {
  if (!citations || citations.length === 0) return null;

  return (
    <div className={`mt-3 border-t border-neutral-100 pt-3 ${className}`}>
      <div className="mb-2 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        <BookOpen className="h-3.5 w-3.5 text-neutral-400" />
        <span>Document Citations ({citations.length})</span>
      </div>

      <div className="space-y-2">
        {citations.map((citation, idx) => {
          const content = (
            <>
              <div className="mb-1 flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-800">
                <span className="flex min-w-0 items-center gap-1.5" title={citation.fileName}>
                  <FileText className="h-3.5 w-3.5 shrink-0 text-primary-600" />
                  <span className="truncate">{citation.fileName}</span>
                </span>
                {citation.pageNumber != null && (
                  <span className="shrink-0 rounded bg-neutral-200/70 px-1.5 py-0.5 text-[10px] font-semibold text-neutral-600">
                    Page {citation.pageNumber}
                  </span>
                )}
              </div>
              {citation.snippet ? (
                <p className="line-clamp-3 text-[11px] italic leading-relaxed text-neutral-600">
                  “{citation.snippet}”
                </p>
              ) : null}
            </>
          );

          if (onSelectCitation) {
            return (
              <button
                key={citation.chunkId || `cit-${idx}`}
                type="button"
                onClick={() => onSelectCitation(citation)}
                className="w-full rounded-xl border border-neutral-200/70 bg-neutral-50/60 p-2.5 text-left text-xs transition-colors hover:border-primary-300 hover:bg-primary-50/40"
              >
                {content}
              </button>
            );
          }

          return (
            <div
              key={citation.chunkId || `cit-${idx}`}
              className="rounded-xl border border-neutral-200/70 bg-neutral-50/60 p-2.5 text-xs transition-colors hover:bg-neutral-50"
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
};
