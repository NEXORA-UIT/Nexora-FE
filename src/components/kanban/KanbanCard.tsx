import * as React from "react";
import { Calendar, CheckCircle2, Lock, MessageCircle, Paperclip } from "lucide-react";
import { format, parseISO } from "date-fns";
import { CardPriorityBadge } from "./CardPriorityBadge";
import { CardTagBadge } from "./CardTagBadge";
import type { KanbanCard as KanbanCardType } from "@/types";

export interface KanbanCardProps {
  card: KanbanCardType;
  onClick?: (card: KanbanCardType) => void;
  isDragging?: boolean;
  isMovePending?: boolean;
  moveError?: string;
  isCheckingMove?: boolean;
  onDismissMoveError?: () => void;
  onCheckMove?: () => void;
}

export const KanbanCard: React.FC<KanbanCardProps> = ({
  card,
  onClick,
  isDragging,
  isMovePending,
  moveError,
  isCheckingMove,
  onDismissMoveError,
  onCheckMove,
}) => {
  const primaryTag = card.labels[0]?.name;
  const primaryAssignee = card.assignees[0];

  const formattedDueDate = React.useMemo(() => {
    if (!card.dueDate) return null;
    try {
      return format(parseISO(card.dueDate), "MMM dd");
    } catch {
      return null;
    }
  }, [card.dueDate]);

  const hasChecklist = card.tasksCount > 0;
  const isChecklistComplete = hasChecklist && card.completedTasksCount === card.tasksCount;

  return (
    <div
      className={`shadow-2xs group relative flex select-none flex-col justify-between rounded-xl border bg-white p-3.5 transition-colors ${
        isDragging
          ? "border-primary-400 opacity-40 shadow-md"
          : "hover:shadow-xs border-neutral-200/80 hover:border-neutral-300"
      }`}
    >
      {isMovePending && (
        <p role="status" className="text-primary-600 mb-2 text-xs">
          Saving move…
        </p>
      )}
      {moveError && (
        <div
          className="mb-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900"
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <p role="status">{moveError}</p>
          <div className="mt-1 flex gap-3">
            <button
              type="button"
              disabled={isCheckingMove}
              onClick={onCheckMove}
              className="underline disabled:opacity-50"
            >
              {isCheckingMove ? "Checking…" : "Check again"}
            </button>
            <button
              type="button"
              aria-label="Dismiss move error"
              onClick={onDismissMoveError}
              className="underline"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}
      <div
        role="button"
        tabIndex={0}
        onClick={() => onClick?.(card)}
        onKeyDown={(e) => {
          if (e.target !== e.currentTarget) return;
          if (e.key === "Enter" || e.key === " ") {
            e.preventDefault();
            onClick?.(card);
          }
        }}
        className="flex cursor-pointer flex-col justify-between rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
      <div className="space-y-2">
        {/* Top Tag & Priority Row */}
        <div className="flex items-center justify-between gap-2">
          {primaryTag ? (
            <CardTagBadge label={primaryTag} />
          ) : (
            <span className="font-mono text-[11px] text-neutral-400">{card.code}</span>
          )}
          <CardPriorityBadge priority={card.priority} />
        </div>

        {/* Warning Banner if blocked by prerequisite */}
        {card.isBlocked && (
          <div className="border-error-100 text-error-700 flex items-center gap-1.5 rounded-lg border bg-error-50 px-2 py-1 text-[11px] font-medium">
            <Lock className="h-3 w-3 shrink-0 text-error-600" />
            <span className="truncate">{card.blockReason || "Blocked by Prerequisite"}</span>
          </div>
        )}

        {/* Issue Code & Title */}
        <div>
          {primaryTag && (
            <span className="mb-0.5 block font-mono text-[11px] font-medium uppercase tracking-wider text-neutral-400">
              {card.code}
            </span>
          )}
          <h4 className="group-hover:text-primary-600 line-clamp-2 text-sm font-semibold leading-snug text-neutral-900 transition-colors">
            {card.title}
          </h4>
        </div>
      </div>

      {/* Bottom Metadata: Due Date, Checklist, Assignee */}
      <div className="mt-3.5 flex items-center justify-between gap-2 pt-1 text-xs text-neutral-500">
        {/* Left: Date & Checklist counter */}
        <div className="flex items-center gap-2.5">
          {formattedDueDate && (
            <div
              title={`Due ${formattedDueDate}`}
              className="flex items-center gap-1 text-[11px] font-medium text-neutral-500"
            >
              <Calendar className="h-3.5 w-3.5 text-neutral-400" />
              <span>{formattedDueDate}</span>
            </div>
          )}

          {hasChecklist && (
            <div
              title={`Tasks: ${card.completedTasksCount}/${card.tasksCount}`}
              className={`flex items-center gap-1 text-[11px] font-medium ${
                isChecklistComplete ? "text-primary-700" : "text-neutral-500"
              }`}
            >
              <CheckCircle2
                className={`h-3.5 w-3.5 ${
                  isChecklistComplete ? "text-primary-600" : "text-neutral-400"
                }`}
              />
              <span>
                {card.completedTasksCount}/{card.tasksCount}
              </span>
            </div>
          )}

          {(card.commentsCount ?? 0) > 0 && (
            <div
              title={`${card.commentsCount} comments`}
              className="flex items-center gap-1 text-[11px] font-medium text-neutral-500"
            >
              <MessageCircle className="h-3.5 w-3.5 text-neutral-400" />
              <span>{card.commentsCount}</span>
            </div>
          )}
          {(card.attachmentsCount ?? 0) > 0 && (
            <div
              title={`${card.attachmentsCount} attachments`}
              className="flex items-center gap-1 text-[11px] font-medium text-neutral-500"
            >
              <Paperclip className="h-3.5 w-3.5 text-neutral-400" />
              <span>{card.attachmentsCount}</span>
            </div>
          )}
        </div>

        {/* Right: Assignee Avatar */}
        {primaryAssignee && (
          <div
            title={primaryAssignee.name}
            aria-label={primaryAssignee.name}
            className="h-5.5 w-5.5 shadow-2xs flex shrink-0 cursor-default items-center justify-center rounded-full bg-primary-600 text-[10px] font-bold text-white"
          >
            {primaryAssignee.initials}
          </div>
        )}
      </div>
      </div>
    </div>
  );
};
