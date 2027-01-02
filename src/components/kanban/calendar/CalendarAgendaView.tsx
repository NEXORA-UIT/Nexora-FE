import * as React from "react";
import { format, isToday } from "date-fns";
import { CalendarDays } from "lucide-react";
import { CalendarCardChip } from "./CalendarCardChip";
import { getAgendaGroups } from "./calendar.utils";
import type { KanbanCard } from "@/types";

export interface CalendarAgendaViewProps {
  currentDate: Date;
  cards: KanbanCard[];
  onCardClick: (card: KanbanCard) => void;
}

export const CalendarAgendaView: React.FC<CalendarAgendaViewProps> = ({
  currentDate,
  cards,
  onCardClick,
}) => {
  const groups = getAgendaGroups(currentDate, cards);

  if (groups.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 p-10 text-center select-none">
        <div className="mb-2.5 flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-neutral-400">
          <CalendarDays className="h-5 w-5" />
        </div>
        <h3 className="text-sm font-semibold text-neutral-800">No scheduled work</h3>
        <p className="mt-1 max-w-xs text-xs text-neutral-500">
          There are no cards with dates in this period.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {groups.map((group) => {
        const today = isToday(group.date);
        return (
          <div
            key={group.dateString}
            className="space-y-2 rounded-xl border border-neutral-200/80 bg-white p-3 shadow-2xs"
          >
            {/* Group Header */}
            <div className="flex items-center justify-between border-b border-neutral-100 pb-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`text-xs font-semibold ${
                    today ? "font-bold text-primary-600" : "text-neutral-800"
                  }`}
                >
                  {format(group.date, "EEEE, MMM d")}
                </span>
                {today && (
                  <span className="rounded-full bg-primary-100 px-2 py-0.5 text-[10px] font-semibold text-primary-700">
                    Today
                  </span>
                )}
              </div>
              <span className="text-[11px] font-medium tabular-nums text-neutral-400">
                {group.cards.length} {group.cards.length === 1 ? "task" : "tasks"}
              </span>
            </div>

            {/* Cards List */}
            <div className="space-y-1.5">
              {group.cards.map((card) => (
                <CalendarCardChip
                  key={card.id}
                  card={card}
                  onClick={onCardClick}
                  spanLabel={group.spanLabels[card.id] || undefined}
                />
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};
