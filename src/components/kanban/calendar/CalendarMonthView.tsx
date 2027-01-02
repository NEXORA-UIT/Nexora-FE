import * as React from "react";
import { format } from "date-fns";
import { X } from "lucide-react";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { CalendarCardChip } from "./CalendarCardChip";
import {
  formatSpanLabel,
  getCardSpanDates,
  type CalendarDay,
  type CalendarWeekRow,
} from "./calendar.utils";
import type { KanbanCard } from "@/types";

export interface CalendarMonthViewProps {
  weeks: CalendarWeekRow[];
  onCardClick: (card: KanbanCard) => void;
  maxVisibleLanes?: number;
}

const WEEKDAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export const CalendarMonthView: React.FC<CalendarMonthViewProps> = ({
  weeks,
  onCardClick,
  maxVisibleLanes = 3,
}) => {
  const [overflowTarget, setOverflowTarget] = React.useState<{
    day: CalendarDay;
    cards: KanbanCard[];
  } | null>(null);

  const handleDialogCardSelect = (card: KanbanCard) => {
    setOverflowTarget(null);
    onCardClick(card);
  };

  return (
    <div className="overflow-x-auto rounded-xl border border-neutral-200/80 bg-white shadow-2xs select-none">
      <div className="min-w-[640px]">
        {/* 7-Column Weekday Header */}
        <div className="grid grid-cols-7 border-b border-neutral-200/80 bg-neutral-50/90 text-center">
          {WEEKDAY_NAMES.map((weekday, idx) => (
            <div
              key={weekday}
              role="columnheader"
              className={`py-2.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500 ${
                idx < 6 ? "border-r border-neutral-200/70" : ""
              }`}
            >
              {weekday}
            </div>
          ))}
        </div>

        {/* Week Rows with Connected Multi-Day Span Bars */}
        <div className="divide-y divide-neutral-200/70">
          {weeks.map((week) => {
            const visibleSegments = week.segments.filter((seg) => seg.lane < maxVisibleLanes);
            const hiddenCounts = Array<number>(7).fill(0);
            for (const seg of week.segments) {
              if (seg.lane >= maxVisibleLanes) {
                for (let col = seg.startCol; col <= seg.endCol; col++) {
                  hiddenCounts[col] += 1;
                }
              }
            }
            const hasOverflow = hiddenCounts.some((count) => count > 0);
            const maxLaneUsed = visibleSegments.reduce(
              (acc, seg) => Math.max(acc, seg.lane + 1),
              0
            );

            return (
              <div key={week.weekKey} className="relative flex min-h-[118px] flex-col">
                {/* Background Day Columns */}
                <div className="pointer-events-none absolute inset-0 grid grid-cols-7">
                  {week.days.map((day, col) => (
                    <div
                      key={day.dateString}
                      className={`${col < 6 ? "border-r border-neutral-200/70" : ""} ${
                        day.isCurrentMonth ? "bg-white" : "bg-neutral-50/60"
                      } ${day.isToday ? "bg-primary-50/25" : ""}`}
                    />
                  ))}
                </div>

                {/* Day Numbers Header Row */}
                <div className="relative z-10 grid grid-cols-7 px-1.5 pt-1.5">
                  {week.days.map((day, col) => (
                    <div key={day.dateString} className="flex items-center justify-between px-0.5">
                      {day.isToday ? (
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-600 text-xs font-semibold tabular-nums text-white shadow-2xs">
                          {day.dayOfMonth}
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-semibold tabular-nums ${
                            day.isCurrentMonth ? "text-neutral-700" : "text-neutral-400"
                          }`}
                        >
                          {day.dayOfMonth}
                        </span>
                      )}
                      {week.dayCards[col].length > 0 && (
                        <span
                          className="text-[10px] font-medium tabular-nums text-neutral-400"
                          aria-label={`${week.dayCards[col].length} cards`}
                        >
                          {week.dayCards[col].length}
                        </span>
                      )}
                    </div>
                  ))}
                </div>

                {/* Multi-day Span Bars Overlay */}
                {visibleSegments.length > 0 && (
                  <div
                    className="relative z-10 mt-1.5 grid grid-cols-7 gap-y-1 px-0.5"
                    style={{
                      gridTemplateRows: `repeat(${maxLaneUsed}, minmax(1.75rem, auto))`,
                    }}
                  >
                    {visibleSegments.map((seg) => {
                      const span = getCardSpanDates(seg.card);
                      const label = span ? formatSpanLabel(span) : "";
                      return (
                        <div
                          key={`${week.weekKey}-${seg.card.id}`}
                          className={`min-w-0 ${seg.isStartCap ? "pl-0.5" : ""} ${
                            seg.isEndCap ? "pr-0.5" : ""
                          }`}
                          style={{
                            gridColumn: `${seg.startCol + 1} / ${seg.endCol + 2}`,
                            gridRow: seg.lane + 1,
                          }}
                        >
                          <CalendarCardChip
                            card={seg.card}
                            onClick={onCardClick}
                            compact={seg.startCol === seg.endCol}
                            isStartCap={seg.isStartCap}
                            isEndCap={seg.isEndCap}
                            spanLabel={
                              seg.isStartCap && seg.endCol - seg.startCol >= 2
                                ? label
                                : undefined
                            }
                          />
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* Per-day +N More Overflow Controls */}
                {hasOverflow && (
                  <div className="relative z-10 mt-auto grid grid-cols-7 px-1 pb-1.5 pt-1">
                    {week.days.map((day, col) => {
                      const hiddenCount = hiddenCounts[col];
                      return (
                        <div key={`ov-${day.dateString}`} className="min-w-0 px-0.5">
                          {hiddenCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setOverflowTarget({ day, cards: week.dayCards[col] })
                              }
                              className="inline-flex cursor-pointer items-center rounded px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-primary-600 transition-[background-color,color] duration-150 ease-out hover:bg-primary-50 hover:text-primary-700 focus:outline-none focus:ring-1 focus:ring-primary-500"
                            >
                              +{hiddenCount} more
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Shared Overflow Cards Dialog */}
      <DialogRoot
        open={Boolean(overflowTarget)}
        onOpenChange={(open) => {
          if (!open) setOverflowTarget(null);
        }}
      >
        <DialogContent size="sm">
          <DialogHeader>
            <DialogTitle className="text-sm font-semibold text-neutral-900">
              {overflowTarget ? format(overflowTarget.day.date, "EEEE, MMMM d, yyyy") : ""}
            </DialogTitle>
            <DialogClose asChild>
              <button
                type="button"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-900"
                aria-label="Close"
              >
                <X className="h-4 w-4" />
              </button>
            </DialogClose>
          </DialogHeader>

          <DialogBody className="max-h-[65dvh] space-y-1.5">
            {overflowTarget?.cards.map((card) => {
              const span = getCardSpanDates(card);
              return (
                <CalendarCardChip
                  key={card.id}
                  card={card}
                  onClick={handleDialogCardSelect}
                  spanLabel={span ? formatSpanLabel(span) : undefined}
                />
              );
            })}
          </DialogBody>
        </DialogContent>
      </DialogRoot>
    </div>
  );
};
