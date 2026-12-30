import * as React from "react";
import { cn } from "@/lib/utils";
import type { KanbanCard, CardPriority } from "@/types";

export interface CalendarCardChipProps {
  card: KanbanCard;
  onClick: (card: KanbanCard) => void;
  compact?: boolean;
  isStartCap?: boolean;
  isEndCap?: boolean;
  spanLabel?: string;
}

const PRIORITY_BADGE_STYLES: Record<CardPriority, string> = {
  LOW: "text-neutral-400",
  MEDIUM: "text-primary-600",
  HIGH: "text-amber-600",
  URGENT: "text-error-600 font-bold",
};

const STATUS_DOT_STYLES = {
  BLOCKED: "bg-error-500",
  DONE: "bg-emerald-500",
  IN_PROGRESS: "bg-primary-500",
  TODO: "bg-neutral-400",
} as const;

const STATUS_BAR_STYLES = {
  BLOCKED: "border-error-200 bg-error-50/70 hover:border-error-300 hover:bg-error-50",
  DONE: "border-emerald-200/90 bg-emerald-50/60 hover:border-emerald-300 hover:bg-emerald-50",
  IN_PROGRESS: "border-primary-200/90 bg-primary-50/60 hover:border-primary-300 hover:bg-primary-50",
  TODO: "border-neutral-200/90 bg-white hover:border-neutral-300 hover:bg-neutral-50",
} as const;

export const CalendarCardChip: React.FC<CalendarCardChipProps> = ({
  card,
  onClick,
  compact = false,
  isStartCap = true,
  isEndCap = true,
  spanLabel,
}) => {
  const statusKey = card.isBlocked
    ? "BLOCKED"
    : card.statusGroup === "DONE"
      ? "DONE"
      : card.statusGroup === "IN_PROGRESS"
        ? "IN_PROGRESS"
        : "TODO";

  const capClasses =
    isStartCap && isEndCap
      ? "rounded-md"
      : isStartCap
        ? "rounded-l-md rounded-r-none border-r-0"
        : isEndCap
          ? "rounded-r-md rounded-l-none border-l-0"
          : "rounded-none border-x-0";

  return (
    <button
      type="button"
      onClick={() => onClick(card)}
      title={spanLabel ? `${card.code} · ${card.title} (${spanLabel})` : `${card.code} · ${card.title}`}
      className={cn(
        "group flex h-7 w-full min-w-0 items-center gap-1.5 border px-2 text-left text-xs shadow-2xs transition-[background-color,border-color] duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-primary-500/20 cursor-pointer",
        STATUS_BAR_STYLES[statusKey],
        capClasses
      )}
      aria-label={`${card.code} - ${card.title} - Priority: ${card.priority}${spanLabel ? ` - ${spanLabel}` : ""}`}
    >
      {/* Status Dot */}
      <span
        className={cn("h-1.5 w-1.5 shrink-0 rounded-full", STATUS_DOT_STYLES[statusKey])}
        aria-hidden="true"
      />

      {/* Code */}
      <span className="shrink-0 font-mono text-[10px] font-semibold tabular-nums text-neutral-500">
        {card.code}
      </span>

      {/* Title */}
      <span className="min-w-0 flex-1 truncate font-medium text-neutral-800">
        {card.title}
      </span>

      {/* Span Date Range Badge (used in Agenda / explicit range display) */}
      {spanLabel && (
        <span className="shrink-0 rounded bg-white/80 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-neutral-500 ring-1 ring-inset ring-neutral-200/80">
          {spanLabel}
        </span>
      )}

      {/* Priority Indicator */}
      {!compact && (
        <span
          className={cn("shrink-0 text-[10px]", PRIORITY_BADGE_STYLES[card.priority])}
          title={`Priority: ${card.priority}`}
        >
          {card.priority === "URGENT" ? "!" : card.priority.charAt(0)}
        </span>
      )}
    </button>
  );
};
