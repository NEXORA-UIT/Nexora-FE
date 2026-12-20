import * as React from "react";
import { AlertCircle, History, Loader2, RefreshCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { RagHistoryEntry } from "@/types/knowledge-base";

export interface RagHistoryListProps {
  entries: RagHistoryEntry[];
  isLoading: boolean;
  error: string | null;
  deletingIds?: string[];
  isClearing?: boolean;
  onSelect: (entry: RagHistoryEntry) => void;
  onDelete: (entryId: string) => void;
  onClearAll: () => void;
  onRetryLoad?: () => void;
}

function formatHistoryTime(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "";
  return new Date(parsed).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const RagHistoryList: React.FC<RagHistoryListProps> = ({
  entries,
  isLoading,
  error,
  deletingIds = [],
  isClearing = false,
  onSelect,
  onDelete,
  onClearAll,
  onRetryLoad,
}) => {
  const [confirmingClear, setConfirmingClear] = React.useState(false);

  React.useEffect(() => {
    if (entries.length === 0) setConfirmingClear(false);
  }, [entries.length]);

  const handleConfirmClear = () => {
    setConfirmingClear(false);
    onClearAll();
  };

  return (
    <section
      aria-label="Recent RAG queries"
      className="rounded-2xl border border-neutral-200/80 bg-white shadow-xs"
    >
      <header className="flex items-center justify-between gap-2 border-b border-neutral-100 px-4 py-3">
        <div className="flex items-center gap-2">
          <History className="h-4 w-4 text-neutral-500" />
          <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-700">
            Recent Queries
          </h3>
          {entries.length > 0 && (
            <span className="rounded-full bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
              {entries.length}
            </span>
          )}
        </div>

        {entries.length > 0 && !confirmingClear && (
          <button
            type="button"
            onClick={() => setConfirmingClear(true)}
            className="text-xs font-medium text-neutral-500 transition-colors hover:text-rose-600"
          >
            Clear all
          </button>
        )}

        {entries.length > 0 && confirmingClear && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              disabled={isClearing}
              onClick={() => setConfirmingClear(false)}
              className="h-6 px-2 text-[11px]"
            >
              Cancel
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={isClearing}
              onClick={handleConfirmClear}
              className="h-6 bg-rose-600 px-2 text-[11px] text-white hover:bg-rose-700"
            >
              {isClearing ? "Clearing..." : "Confirm clear"}
            </Button>
          </div>
        )}
      </header>

      <div className="max-h-72 overflow-y-auto">
        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-6 text-xs text-neutral-500">
            <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-600" />
            <span>Loading query history...</span>
          </div>
        )}

        {!isLoading && error && (
          <div className="flex flex-col items-center gap-2 px-4 py-5 text-center">
            <AlertCircle className="h-4 w-4 text-rose-500" />
            <p className="text-xs text-rose-700">{error}</p>
            {onRetryLoad && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRetryLoad}
                className="h-7 gap-1 text-xs"
              >
                <RefreshCw className="h-3 w-3" />
                Retry
              </Button>
            )}
          </div>
        )}

        {!isLoading && !error && entries.length === 0 && (
          <p className="px-4 py-6 text-center text-xs text-neutral-400">
            Your previous questions on this board will appear here.
          </p>
        )}

        {!isLoading && !error && entries.length > 0 && (
          <ul className="divide-y divide-neutral-100">
            {entries.map((entry) => (
              <li
                key={entry.id}
                className="group flex items-start gap-2 px-4 py-2.5 transition-colors hover:bg-neutral-50"
              >
                <button
                  type="button"
                  onClick={() => onSelect(entry)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="line-clamp-2 text-xs font-medium text-neutral-800 group-hover:text-primary-700">
                    {entry.question}
                  </p>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-neutral-400">
                    {entry.createdAt && <span>{formatHistoryTime(entry.createdAt)}</span>}
                    {entry.refused && (
                      <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-medium text-amber-700">
                        Not grounded in documents
                      </span>
                    )}
                    {!entry.refused && entry.citations.length > 0 && (
                      <span>
                        {entry.citations.length}{" "}
                        {entry.citations.length === 1 ? "citation" : "citations"}
                      </span>
                    )}
                  </div>
                </button>
                <button
                  type="button"
                  disabled={deletingIds.includes(entry.id) || isClearing}
                  aria-label={`Delete history entry: ${entry.question}`}
                  onClick={() => onDelete(entry.id)}
                  className="mt-0.5 shrink-0 rounded-md p-1 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                >
                  {deletingIds.includes(entry.id) ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Trash2 className="h-3.5 w-3.5" />
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
};
