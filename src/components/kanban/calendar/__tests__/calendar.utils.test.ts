import { describe, it, expect } from "vitest";
import {
  getCardTargetDateString,
  getCardSpanDates,
  formatSpanLabel,
  getCalendarMonthDays,
  getCalendarMonthWeeks,
  getAgendaGroups,
  getUnscheduledCards,
  formatPeriodTitle,
} from "../calendar.utils";
import type { KanbanCard } from "@/types";

describe("calendar.utils", () => {
  const createCard = (partial: Partial<KanbanCard>): KanbanCard => ({
    id: "card-default",
    listId: "l-1",
    boardId: "b-1",
    code: "NEX-100",
    title: "Default card",
    priority: "MEDIUM",
    position: 1024,
    status: "ACTIVE",
    assignees: [],
    labels: [],
    tasksCount: 0,
    completedTasksCount: 0,
    updatedAt: "2026-09-20T00:00:00.000Z",
    createdAt: "2026-09-15T00:00:00.000Z",
    ...partial,
  });

  describe("getCardTargetDateString", () => {
    it("prioritizes dueDate when both dueDate and startDate are present", () => {
      const card = createCard({
        startDate: "2026-09-20T00:00:00.000Z",
        dueDate: "2026-09-28T00:00:00.000Z",
      });
      expect(getCardTargetDateString(card)).toBe("2026-09-28");
    });

    it("falls back to startDate when dueDate is absent", () => {
      const card = createCard({
        startDate: "2026-09-20T00:00:00.000Z",
        dueDate: null,
      });
      expect(getCardTargetDateString(card)).toBe("2026-09-20");
    });

    it("returns null when neither dueDate nor startDate is present", () => {
      const card = createCard({ startDate: null, dueDate: null });
      expect(getCardTargetDateString(card)).toBeNull();
    });

    it("handles timezone boundaries consistently by extracting YYYY-MM-DD", () => {
      const cardA = createCard({ dueDate: "2026-10-01T00:00:00.000Z" });
      const cardB = createCard({ dueDate: "2026-10-01T23:59:59.999Z" });
      expect(getCardTargetDateString(cardA)).toBe("2026-10-01");
      expect(getCardTargetDateString(cardB)).toBe("2026-10-01");
    });
  });

  describe("getCalendarMonthDays", () => {
    it("generates a Monday-start grid of 35 or 42 days", () => {
      const days = getCalendarMonthDays(new Date(2026, 8, 15), []); // Sep 2026
      expect(days.length % 7).toBe(0);
      expect(days.length).toBeGreaterThanOrEqual(35);
      // First day of grid for Sep 2026 should be Monday Aug 31
      expect(days[0].dateString).toBe("2026-08-31");
    });

    it("places cards on the correct date cells and ignores dateless cards", () => {
      const cardWithDue = createCard({ code: "NEX-101", dueDate: "2026-09-28T00:00:00.000Z" });
      const cardWithStartOnly = createCard({ code: "NEX-102", startDate: "2026-09-15T00:00:00.000Z", dueDate: null });
      const cardDateless = createCard({ code: "NEX-103", startDate: null, dueDate: null });

      const days = getCalendarMonthDays(new Date(2026, 8, 1), [cardWithDue, cardWithStartOnly, cardDateless]);

      const sep28 = days.find((d) => d.dateString === "2026-09-28");
      const sep15 = days.find((d) => d.dateString === "2026-09-15");

      expect(sep28?.cards.map((c) => c.code)).toContain("NEX-101");
      expect(sep15?.cards.map((c) => c.code)).toContain("NEX-102");

      const allPlacedCards = days.flatMap((d) => d.cards);
      expect(allPlacedCards.some((c) => c.code === "NEX-103")).toBe(false);
    });
  });

  describe("getAgendaGroups", () => {
    it("groups cards chronologically by date within the period", () => {
      const card1 = createCard({ code: "NEX-101", dueDate: "2026-09-28T00:00:00.000Z" });
      const card2 = createCard({ code: "NEX-102", dueDate: "2026-09-15T00:00:00.000Z" });
      const groups = getAgendaGroups(new Date(2026, 8, 15), [card1, card2]);

      expect(groups).toHaveLength(2);
      expect(groups[0].dateString).toBe("2026-09-15");
      expect(groups[1].dateString).toBe("2026-09-28");
    });
  });

  describe("getUnscheduledCards", () => {
    it("identifies cards without any dates", () => {
      const scheduled = createCard({ dueDate: "2026-09-28T00:00:00.000Z" });
      const unscheduled = createCard({ startDate: null, dueDate: null });
      const result = getUnscheduledCards([scheduled, unscheduled]);
      expect(result).toHaveLength(1);
      expect(result[0]).toBe(unscheduled);
    });
  });

  describe("formatPeriodTitle", () => {
    it("formats month and year title correctly", () => {
      expect(formatPeriodTitle(new Date(2026, 8, 15))).toBe("September 2026");
      expect(formatPeriodTitle(new Date(2026, 9, 1))).toBe("October 2026");
    });
  });

  describe("getCardSpanDates & formatSpanLabel", () => {
    it("normalizes single-date, range, reversed legacy dates, and invalid values", () => {
      expect(getCardSpanDates(createCard({ dueDate: "2026-09-10T00:00:00.000Z" }))).toEqual({
        start: "2026-09-10",
        end: "2026-09-10",
      });
      expect(getCardSpanDates(createCard({ startDate: "2026-09-08T00:00:00.000Z" }))).toEqual({
        start: "2026-09-08",
        end: "2026-09-08",
      });
      expect(
        getCardSpanDates(
          createCard({
            startDate: "2026-09-08T00:00:00.000Z",
            dueDate: "2026-09-12T00:00:00.000Z",
          })
        )
      ).toEqual({ start: "2026-09-08", end: "2026-09-12" });
      // Reversed legacy data falls back to due date
      expect(
        getCardSpanDates(
          createCard({
            startDate: "2026-09-20T00:00:00.000Z",
            dueDate: "2026-09-12T00:00:00.000Z",
          })
        )
      ).toEqual({ start: "2026-09-12", end: "2026-09-12" });
      expect(getCardSpanDates(createCard({ startDate: null, dueDate: null }))).toBeNull();

      expect(formatSpanLabel({ start: "2026-09-12", end: "2026-09-12" })).toBe("");
      expect(formatSpanLabel({ start: "2026-09-12", end: "2026-09-16" })).toBe(
        "Sep 12 → Sep 16"
      );
      expect(formatSpanLabel({ start: "2026-12-30", end: "2027-01-03" })).toBe(
        "Dec 30, 2026 → Jan 3, 2027"
      );
    });
  });

  describe("getCalendarMonthWeeks", () => {
    it("splits cross-week and cross-month spans and packs overlapping lanes", () => {
      const crossMonth = createCard({
        id: "cm",
        code: "NX-1",
        startDate: "2026-08-29T00:00:00.000Z",
        dueDate: "2026-09-03T00:00:00.000Z",
      });
      const crossWeek = createCard({
        id: "cw",
        code: "NX-2",
        startDate: "2026-09-04T00:00:00.000Z",
        dueDate: "2026-09-09T00:00:00.000Z",
      });
      const overlap = [1, 2, 3, 4].map((n) =>
        createCard({
          id: `ov-${n}`,
          code: `OV-${n}`,
          startDate: "2026-09-15T00:00:00.000Z",
          dueDate: "2026-09-15T00:00:00.000Z",
        })
      );

      const weeks = getCalendarMonthWeeks(new Date(2026, 8, 15), [
        crossMonth,
        crossWeek,
        ...overlap,
      ]);

      // Week 1 starts Mon 2026-08-31 -> crossMonth starts before week 1 (isStartCap=false)
      const w1Cm = weeks[0].segments.find((s) => s.card.id === "cm");
      expect(w1Cm).toMatchObject({ startCol: 0, endCol: 3, isStartCap: false, isEndCap: true });

      // crossWeek spans week 1 Fri..Sun and week 2 Mon..Wed
      const w1Cw = weeks[0].segments.find((s) => s.card.id === "cw");
      const w2Cw = weeks[1].segments.find((s) => s.card.id === "cw");
      expect(w1Cw).toMatchObject({ startCol: 4, endCol: 6, isStartCap: true, isEndCap: false });
      expect(w2Cw).toMatchObject({ startCol: 0, endCol: 2, isStartCap: false, isEndCap: true });

      // Sep 15 is Tue (col 1) in week 3: 4 overlapping cards -> 1 hidden, all 4 in dayCards
      const w3 = weeks.find((w) => w.days.some((d) => d.dateString === "2026-09-15"))!;
      const tueCol = w3.days.findIndex((d) => d.dateString === "2026-09-15");
      expect(w3.hiddenCounts[tueCol]).toBe(1);
      expect(w3.dayCards[tueCol]).toHaveLength(4);
    });
  });

  describe("getAgendaGroups multi-day spans", () => {
    it("places multi-day cards once and clamps cross-month cards to day 01 with spanLabels", () => {
      const crossMonth = createCard({
        id: "cm",
        code: "NX-1",
        startDate: "2026-08-29T00:00:00.000Z",
        dueDate: "2026-09-03T00:00:00.000Z",
      });
      const multiDay = createCard({
        id: "md",
        code: "NX-2",
        startDate: "2026-09-12T00:00:00.000Z",
        dueDate: "2026-09-16T00:00:00.000Z",
      });

      const groups = getAgendaGroups(new Date(2026, 8, 15), [crossMonth, multiDay]);
      expect(groups).toHaveLength(2);
      expect(groups[0].dateString).toBe("2026-09-01");
      expect(groups[0].spanLabels.cm).toBe("Aug 29 → Sep 3");
      expect(groups[1].dateString).toBe("2026-09-12");
      expect(groups[1].spanLabels.md).toBe("Sep 12 → Sep 16");
    });
  });
});
