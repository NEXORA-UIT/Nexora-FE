import * as React from "react";
import { addMonths, subMonths } from "date-fns";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarMonthView } from "./CalendarMonthView";
import { CalendarAgendaView } from "./CalendarAgendaView";
import { getCalendarMonthDays, getUnscheduledCards } from "./calendar.utils";
import type { KanbanCard, KanbanList } from "@/types";

export interface BoardCalendarProps {
  lists: KanbanList[];
  onCardClick: (card: KanbanCard) => void;
  initialDate?: Date;
}

export const BoardCalendar: React.FC<BoardCalendarProps> = ({
  lists,
  onCardClick,
  initialDate,
}) => {
  const [currentDate, setCurrentDate] = React.useState<Date>(() => initialDate || new Date());
  const [showUnscheduled, setShowUnscheduled] = React.useState(false);

  // Flatten all cards from active lists
  const allCards = React.useMemo(() => {
    return lists.flatMap((list) => list.cards);
  }, [lists]);

  // Derived days for month grid
  const days = React.useMemo(() => {
    return getCalendarMonthDays(currentDate, allCards);
  }, [currentDate, allCards]);

  // Derived unscheduled cards
  const unscheduledCards = React.useMemo(() => {
    return getUnscheduledCards(allCards);
  }, [allCards]);
  const unscheduledCount = unscheduledCards.length;

  const handlePrevPeriod = () => {
    setCurrentDate((prev) => subMonths(prev, 1));
  };

  const handleNextPeriod = () => {
    setCurrentDate((prev) => addMonths(prev, 1));
  };

  const handleToday = () => {
    setCurrentDate(new Date());
  };

  return (
    <div className="flex flex-col space-y-3 pb-6">
      {/* Calendar Navigation Toolbar */}
      <CalendarToolbar
        currentDate={currentDate}
        onPrevPeriod={handlePrevPeriod}
        onNextPeriod={handleNextPeriod}
        onToday={handleToday}
        unscheduledCount={unscheduledCount}
        isUnscheduledOpen={showUnscheduled}
        onUnscheduledClick={() => setShowUnscheduled((prev) => !prev)}
      />

      {showUnscheduled && unscheduledCards.length > 0 && (
        <div
          role="region"
          aria-label="Unscheduled cards"
          className="rounded-xl border border-neutral-200 bg-white p-3 shadow-sm"
        >
          <div className="mb-2 flex items-center justify-between">
            <h3 className="text-xs font-semibold text-neutral-700">
              Unscheduled cards ({unscheduledCards.length})
            </h3>
            <button
              type="button"
              onClick={() => setShowUnscheduled(false)}
              className="text-[11px] font-medium text-neutral-500 hover:text-neutral-900"
            >
              Close
            </button>
          </div>
          <div className="flex flex-wrap gap-2">
            {unscheduledCards.map((card) => (
              <button
                key={card.id}
                type="button"
                onClick={() => onCardClick(card)}
                className="inline-flex max-w-xs items-center gap-1.5 rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1.5 text-left text-xs text-neutral-800 transition-colors hover:border-primary-300 hover:bg-primary-50"
              >
                {card.code && (
                  <span className="shrink-0 font-mono text-[10px] text-neutral-400">
                    {card.code}
                  </span>
                )}
                <span className="truncate font-medium">{card.title}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Desktop & Tablet Month Grid (7-column view, hidden on mobile < 768px via CSS) */}
      <div className="hidden md:block">
        <CalendarMonthView days={days} onCardClick={onCardClick} />
      </div>

      {/* Mobile Agenda View (date-grouped stream, shown only on mobile < 768px via CSS) */}
      <div className="block md:hidden">
        <CalendarAgendaView currentDate={currentDate} cards={allCards} onCardClick={onCardClick} />
      </div>
    </div>
  );
};
