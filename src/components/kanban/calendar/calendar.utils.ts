import {
  startOfMonth,
  endOfMonth,
  startOfWeek,
  endOfWeek,
  eachDayOfInterval,
  format,
  isSameMonth,
  isToday,
} from "date-fns";
import type { KanbanCard } from "@/types";

export interface CardDateSpan {
  start: string; // "YYYY-MM-DD"
  end: string; // "YYYY-MM-DD"
}

export interface CalendarDay {
  date: Date;
  dateString: string; // "yyyy-MM-dd"
  dayOfMonth: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  cards: KanbanCard[];
}

export interface CalendarWeekSegment {
  card: KanbanCard;
  startCol: number; // 0..6
  endCol: number; // 0..6
  isStartCap: boolean;
  isEndCap: boolean;
  lane: number;
}

export interface CalendarWeekRow {
  weekKey: string;
  days: CalendarDay[];
  segments: CalendarWeekSegment[];
  dayCards: KanbanCard[][];
  hiddenCounts: number[];
}

export interface AgendaGroup {
  date: Date;
  dateString: string;
  cards: KanbanCard[];
  spanLabels: Record<string, string>;
}

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})/;

function extractIsoDateKey(rawDate?: string | null): string | null {
  if (!rawDate) return null;
  const match = rawDate.match(ISO_DATE_RE);
  return match ? `${match[1]}-${match[2]}-${match[3]}` : null;
}

function parseDateKeyLocal(dateKey: string): Date {
  const [year, month, day] = dateKey.split("-").map(Number);
  return new Date(year, month - 1, day);
}

/**
 * Extracts a normalized calendar date string (YYYY-MM-DD) from a card.
 * Placement Priority:
 *   1. dueDate (if present)
 *   2. startDate (if dueDate is absent)
 *   3. null (unscheduled)
 */
export function getCardTargetDateString(card: KanbanCard): string | null {
  return extractIsoDateKey(card.dueDate || card.startDate);
}

/**
 * Normalizes a card's date span using raw YYYY-MM-DD prefixes (no UTC shift).
 * Falls back to `{ start: due, end: due }` when legacy data has `startDate > dueDate`.
 */
export function getCardSpanDates(card: KanbanCard): CardDateSpan | null {
  const start = extractIsoDateKey(card.startDate);
  const due = extractIsoDateKey(card.dueDate);

  if (start && due) {
    if (start > due) {
      return { start: due, end: due };
    }
    return { start, end: due };
  }
  if (due) return { start: due, end: due };
  if (start) return { start, end: start };
  return null;
}

/**
 * Formats a compact range label for multi-day cards (e.g. "Dec 12 → Dec 16").
 * Returns an empty string for single-day cards.
 */
export function formatSpanLabel(span: CardDateSpan): string {
  if (span.start === span.end) return "";
  const crossesYear = span.start.slice(0, 4) !== span.end.slice(0, 4);
  const pattern = crossesYear ? "MMM d, yyyy" : "MMM d";
  const startLabel = format(parseDateKeyLocal(span.start), pattern);
  const endLabel = format(parseDateKeyLocal(span.end), pattern);
  return `${startLabel} → ${endLabel}`;
}

/**
 * Generates an array of CalendarDay objects for the given month,
 * aligned to a Monday-start calendar grid (35 or 42 cells).
 */
export function getCalendarMonthDays(currentDate: Date, cards: KanbanCard[]): CalendarDay[] {
  const monthStart = startOfMonth(currentDate);
  const monthEnd = endOfMonth(currentDate);

  const gridStart = startOfWeek(monthStart, { weekStartsOn: 1 });
  const gridEnd = endOfWeek(monthEnd, { weekStartsOn: 1 });

  const intervalDays = eachDayOfInterval({ start: gridStart, end: gridEnd });

  const cardMap = new Map<string, KanbanCard[]>();
  for (const card of cards) {
    const dateKey = getCardTargetDateString(card);
    if (!dateKey) continue;

    const existing = cardMap.get(dateKey) || [];
    existing.push(card);
    cardMap.set(dateKey, existing);
  }

  return intervalDays.map((d) => {
    const dateString = format(d, "yyyy-MM-dd");
    const dayCards = cardMap.get(dateString) || [];

    return {
      date: d,
      dateString,
      dayOfMonth: d.getDate(),
      isCurrentMonth: isSameMonth(d, currentDate),
      isToday: isToday(d),
      cards: dayCards,
    };
  });
}

/**
 * Groups the Monday-start month grid into week rows with greedily packed
 * multi-day span segments across columns 0..6.
 */
export function getCalendarMonthWeeks(
  currentDate: Date,
  cards: KanbanCard[],
  maxVisibleLanes = 3
): CalendarWeekRow[] {
  const days = getCalendarMonthDays(currentDate, []);
  const spannedCards = cards
    .map((card) => ({ card, span: getCardSpanDates(card) }))
    .filter((entry): entry is { card: KanbanCard; span: CardDateSpan } => entry.span !== null);

  const weeks: CalendarWeekRow[] = [];

  for (let weekIdx = 0; weekIdx < days.length; weekIdx += 7) {
    const weekDays = days.slice(weekIdx, weekIdx + 7);
    const weekStart = weekDays[0].dateString;
    const weekEnd = weekDays[6].dateString;
    const colByDate = new Map(weekDays.map((day, col) => [day.dateString, col]));

    const overlapping = spannedCards
      .filter(({ span }) => span.start <= weekEnd && span.end >= weekStart)
      .map(({ card, span }) => {
        const isStartCap = span.start >= weekStart;
        const isEndCap = span.end <= weekEnd;
        const startCol = isStartCap ? (colByDate.get(span.start) ?? 0) : 0;
        const endCol = isEndCap ? (colByDate.get(span.end) ?? 6) : 6;
        return { card, startCol, endCol, isStartCap, isEndCap };
      })
      .sort((a, b) => {
        if (a.startCol !== b.startCol) return a.startCol - b.startCol;
        const lenDiff = b.endCol - b.startCol - (a.endCol - a.startCol);
        if (lenDiff !== 0) return lenDiff;
        return a.card.code.localeCompare(b.card.code);
      });

    const laneOccupancy: boolean[][] = [];
    const segments: CalendarWeekSegment[] = [];
    const dayCards: KanbanCard[][] = Array.from({ length: 7 }, () => []);
    const hiddenCounts = Array<number>(7).fill(0);

    for (const seg of overlapping) {
      let assignedLane = -1;
      for (let lane = 0; lane < laneOccupancy.length; lane++) {
        let free = true;
        for (let col = seg.startCol; col <= seg.endCol; col++) {
          if (laneOccupancy[lane][col]) {
            free = false;
            break;
          }
        }
        if (free) {
          assignedLane = lane;
          break;
        }
      }
      if (assignedLane === -1) {
        assignedLane = laneOccupancy.length;
        laneOccupancy.push(Array<boolean>(7).fill(false));
      }
      for (let col = seg.startCol; col <= seg.endCol; col++) {
        laneOccupancy[assignedLane][col] = true;
        dayCards[col].push(seg.card);
        if (assignedLane >= maxVisibleLanes) {
          hiddenCounts[col] += 1;
        }
      }
      segments.push({ ...seg, lane: assignedLane });
    }

    weeks.push({
      weekKey: weekStart,
      days: weekDays,
      segments,
      dayCards,
      hiddenCounts,
    });
  }

  return weeks;
}

/**
 * Groups scheduled cards once per card within the specified month for Mobile Agenda view.
 * Multi-day cards starting in an earlier month and overlapping this month anchor on day 01.
 */
export function getAgendaGroups(currentDate: Date, cards: KanbanCard[]): AgendaGroup[] {
  const monthStart = format(startOfMonth(currentDate), "yyyy-MM-dd");
  const monthEnd = format(endOfMonth(currentDate), "yyyy-MM-dd");
  const cardMap = new Map<string, KanbanCard[]>();
  const spanLabelMap = new Map<string, Record<string, string>>();

  for (const card of cards) {
    const span = getCardSpanDates(card);
    if (!span) continue;
    if (span.end < monthStart || span.start > monthEnd) continue;

    const anchorKey = span.start < monthStart ? monthStart : span.start;
    const existing = cardMap.get(anchorKey) || [];
    existing.push(card);
    cardMap.set(anchorKey, existing);

    const label = formatSpanLabel(span);
    if (label) {
      const labels = spanLabelMap.get(anchorKey) || {};
      labels[card.id] = label;
      spanLabelMap.set(anchorKey, labels);
    }
  }

  const sortedKeys = Array.from(cardMap.keys()).sort();

  return sortedKeys.map((key) => ({
    date: parseDateKeyLocal(key),
    dateString: key,
    cards: cardMap.get(key) || [],
    spanLabels: spanLabelMap.get(key) || {},
  }));
}

/**
 * Returns cards that have neither a dueDate nor a startDate.
 */
export function getUnscheduledCards(cards: KanbanCard[]): KanbanCard[] {
  return cards.filter((card) => getCardSpanDates(card) === null);
}

/**
 * Formats period title for toolbar (e.g., "September 2026").
 */
export function formatPeriodTitle(currentDate: Date): string {
  return format(currentDate, "MMMM yyyy");
}
