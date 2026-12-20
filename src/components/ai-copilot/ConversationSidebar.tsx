import * as React from "react";
import { AlertCircle, Loader2, MessageSquarePlus, RefreshCw, Trash2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { AiConversationSummary } from "@/types/ai";

export interface ConversationSidebarProps {
  conversations: AiConversationSummary[];
  activeConversationId: string | null;
  isLoading: boolean;
  error: string | null;
  deletingIds?: string[];
  pendingCountByConversation?: Record<string, number>;
  disabled?: boolean;
  onSelect: (conversationId: string) => void;
  onCreateNew: () => void;
  onDelete: (conversationId: string) => void;
  onRetryLoad?: () => void;
  className?: string;
}

function formatUpdatedAt(iso: string): string {
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return "";
  return new Date(parsed).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export const ConversationSidebar: React.FC<ConversationSidebarProps> = ({
  conversations,
  activeConversationId,
  isLoading,
  error,
  deletingIds = [],
  pendingCountByConversation = {},
  disabled = false,
  onSelect,
  onCreateNew,
  onDelete,
  onRetryLoad,
  className,
}) => {
  const [confirmDeleteId, setConfirmDeleteId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (confirmDeleteId && !conversations.some((c) => c.id === confirmDeleteId)) {
      setConfirmDeleteId(null);
    }
  }, [conversations, confirmDeleteId]);

  const handleConfirmDelete = (id: string) => {
    setConfirmDeleteId(null);
    onDelete(id);
  };

  return (
    <aside
      aria-label="Conversations"
      className={cn(
        "flex h-full flex-col rounded-2xl border border-neutral-200/90 bg-white shadow-xs",
        className
      )}
    >
      <div className="flex shrink-0 items-center justify-between gap-2 border-b border-neutral-100 p-3.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-neutral-600">
          Conversations
        </h2>
        <Button
          type="button"
          size="sm"
          disabled={disabled}
          onClick={onCreateNew}
          className="h-8 gap-1.5 rounded-xl bg-primary-600 px-2.5 text-xs font-semibold text-white hover:bg-primary-700"
        >
          <MessageSquarePlus className="h-3.5 w-3.5" />
          <span>New</span>
        </Button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {isLoading && (
          <div className="flex items-center justify-center gap-2 py-8 text-xs text-neutral-500">
            <Loader2 className="h-4 w-4 animate-spin text-primary-600" />
            <span>Loading conversations...</span>
          </div>
        )}

        {!isLoading && error && (
          <div className="flex flex-col items-center gap-2 px-3 py-6 text-center">
            <AlertCircle className="h-5 w-5 text-rose-500" />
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

        {!isLoading && !error && conversations.length === 0 && (
          <p className="px-3 py-8 text-center text-xs text-neutral-400">
            No conversations yet on this board. Start a new chat to begin.
          </p>
        )}

        {!isLoading && !error && conversations.length > 0 && (
          <ul className="space-y-1">
            {conversations.map((conv) => {
              const isActive = conv.id === activeConversationId;
              const isDeleting = deletingIds.includes(conv.id);
              const isConfirming = confirmDeleteId === conv.id;
              const pendingCount = pendingCountByConversation[conv.id] ?? 0;

              return (
                <li
                  key={conv.id}
                  className={cn(
                    "group rounded-xl border p-2 transition-colors",
                    isActive
                      ? "border-primary-200 bg-primary-50/70"
                      : "border-transparent hover:bg-neutral-50"
                  )}
                >
                  {isConfirming ? (
                    <div className="flex items-center justify-between gap-2 py-0.5">
                      <span className="truncate text-xs font-medium text-rose-700">
                        Delete chat?
                      </span>
                      <div className="flex shrink-0 items-center gap-1">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isDeleting}
                          onClick={() => setConfirmDeleteId(null)}
                          className="h-6 px-2 text-[11px]"
                        >
                          <X className="h-3 w-3" />
                          <span className="sr-only">Cancel</span>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          disabled={isDeleting}
                          onClick={() => handleConfirmDelete(conv.id)}
                          className="h-6 bg-rose-600 px-2 text-[11px] text-white hover:bg-rose-700"
                        >
                          {isDeleting ? "Deleting..." : "Confirm"}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-start gap-2">
                      <button
                        type="button"
                        onClick={() => onSelect(conv.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5">
                          <span
                            className={cn(
                              "line-clamp-1 flex-1 text-xs font-semibold",
                              isActive ? "text-primary-800" : "text-neutral-800"
                            )}
                            title={conv.title}
                          >
                            {conv.title || "New conversation"}
                          </span>
                          {pendingCount > 0 && (
                            <span
                              title={`${pendingCount} pending proposal(s)`}
                              className="shrink-0 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-800"
                            >
                              {pendingCount}
                            </span>
                          )}
                        </div>
                        <span className="mt-0.5 block text-[10px] text-neutral-400">
                          {formatUpdatedAt(conv.updatedAt)}
                        </span>
                      </button>

                      <button
                        type="button"
                        disabled={isDeleting}
                        aria-label={`Delete conversation: ${conv.title || "New conversation"}`}
                        onClick={() => setConfirmDeleteId(conv.id)}
                        className="mt-0.5 shrink-0 rounded-lg p-1 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50"
                      >
                        {isDeleting ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};
