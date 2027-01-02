import * as React from "react";
import { addMonths, subMonths } from "date-fns";
import { CalendarToolbar } from "./CalendarToolbar";
import { CalendarMonthView } from "./CalendarMonthView";
import { CalendarAgendaView } from "./CalendarAgendaView";
import { UnscheduledTaskTray } from "./UnscheduledTaskTray";
import { getCalendarMonthWeeks, getUnscheduledCards } from "./calendar.utils";
import type { KanbanCard, KanbanList } from "@/types";

export interface BoardCalendarProps {
  lists: KanbanList[];
  onCardClick: (card: KanbanCard) => void;
  initialDate?: Date;
  boardNames?: Readonly<Record<string, string>>;
  onScheduleCard?: (
    cardId: string,
    dates: { startDate: string | null; dueDate: string | null }
  ) => Promise<boolean | void>;
}

function getMatchesMedia(query: string, fallback = true): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return fallback;
  }
  return window.matchMedia(query).matches;
}

function useMediaQuery(query: string, fallback = true): boolean {
  const [matches, setMatches] = React.useState<boolean>(() =>
    getMatchesMedia(query, fallback)
  );

  React.useEffect(() => {
    if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
      return;
    }
    const mediaQuery = window.matchMedia(query);
    setMatches(mediaQuery.matches);
    const handleChange = (event: MediaQueryListEvent) => {
      setMatches(event.matches);
    };
    mediaQuery.addEventListener("change", handleChange);
    return () => {
      mediaQuery.removeEventListener("change", handleChange);
    };
  }, [query]);

  return matches;
}

export const BoardCalendar: React.FC<BoardCalendarProps> = ({
  lists,
  onCardClick,
  initialDate,
  boardNames,
  onScheduleCard,
}) => {
  const [currentDate, setCurrentDate] = React.useState<Date>(() => initialDate || new Date());
  const isTabletUp = useMediaQuery("(min-width: 768px)", true);
  const trayId = React.useId();

  // Flatten all cards from active lists
  const allCards = React.useMemo(() => {
    return lists.flatMap((list) => list.cards);
  }, [lists]);

  // Derived week rows for month grid with multi-day span bars
  const weeks = React.useMemo(() => {
    return getCalendarMonthWeeks(currentDate, allCards);
  }, [currentDate, allCards]);

  // Derived unscheduled cards
  const unscheduledCards = React.useMemo(() => {
    return getUnscheduledCards(allCards);
  }, [allCards]);

  const [isTrayOpen, setIsTrayOpen] = React.useState<boolean>(() => {
    const isDesktop = getMatchesMedia("(min-width: 1024px)", true);
    return isDesktop && getUnscheduledCards(lists.flatMap((l) => l.cards)).length > 0;
  });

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
        unscheduledCount={unscheduledCards.length}
        isTrayOpen={isTrayOpen}
        onToggleTray={() => setIsTrayOpen((prev) => !prev)}
        trayId={trayId}
      />

      <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
        <div className="min-w-0 flex-1">
          {isTabletUp ? (
            <CalendarMonthView weeks={weeks} onCardClick={onCardClick} />
          ) : (
            <CalendarAgendaView
              currentDate={currentDate}
              cards={allCards}
              onCardClick={onCardClick}
            />
          )}
        </div>

        {isTrayOpen && (
          <UnscheduledTaskTray
            id={trayId}
            cards={unscheduledCards}
            boardNames={boardNames}
            onCardClick={onCardClick}
            onScheduleCard={onScheduleCard}
            onClose={() => setIsTrayOpen(false)}
          />
        )}
      </div>
    </div>
  );
};
