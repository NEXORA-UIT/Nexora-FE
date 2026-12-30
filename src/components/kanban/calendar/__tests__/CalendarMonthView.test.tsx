import { describe, it, expect, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { CalendarMonthView } from "../CalendarMonthView";
import { getCalendarMonthWeeks } from "../calendar.utils";
import type { KanbanCard } from "@/types";

const makeCard = (partial: Partial<KanbanCard>): KanbanCard => ({
  id: "card-1",
  listId: "l-1",
  boardId: "b-1",
  code: "NX-1",
  title: "Span task",
  priority: "MEDIUM",
  position: 1,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "2026-09-01T00:00:00.000Z",
  updatedAt: "2026-09-01T00:00:00.000Z",
  ...partial,
});

describe("CalendarMonthView", () => {
  it("renders 7 weekday headers from Mon to Sun in order", () => {
    const weeks = getCalendarMonthWeeks(new Date(2026, 8, 15), []);
    render(<CalendarMonthView weeks={weeks} onCardClick={vi.fn()} />);

    const headers = screen.getAllByRole("columnheader");
    expect(headers).toHaveLength(7);
    expect(headers[0].textContent).toBe("Mon");
    expect(headers[1].textContent).toBe("Tue");
    expect(headers[2].textContent).toBe("Wed");
    expect(headers[3].textContent).toBe("Thu");
    expect(headers[4].textContent).toBe("Fri");
    expect(headers[5].textContent).toBe("Sat");
    expect(headers[6].textContent).toBe("Sun");
  });

  it("renders connected multi-day span bars with gridColumn and opens overflow dialog on +N more", () => {
    const spanCard = makeCard({
      id: "span-1",
      code: "NX-SPAN",
      title: "Multi day task",
      startDate: "2026-09-08T00:00:00.000Z", // Tue (col 1)
      dueDate: "2026-09-10T00:00:00.000Z", // Thu (col 3)
    });
    const extraCards = [1, 2, 3].map((n) =>
      makeCard({
        id: `ov-${n}`,
        code: `NX-${n}`,
        title: `Overlap ${n}`,
        startDate: "2026-09-08T00:00:00.000Z",
        dueDate: "2026-09-08T00:00:00.000Z",
      })
    );
    const weeks = getCalendarMonthWeeks(new Date(2026, 8, 15), [spanCard, ...extraCards]);
    render(<CalendarMonthView weeks={weeks} onCardClick={vi.fn()} />);

    const spanBtn = screen.getByRole("button", { name: /NX-SPAN/i });
    expect(spanBtn.parentElement?.style.gridColumn).toBe("2 / 5");

    const moreBtn = screen.getByRole("button", { name: "+1 more" });
    fireEvent.click(moreBtn);
    expect(screen.getByRole("dialog")).toBeDefined();
    expect(screen.getAllByText(/Overlap 3/i).length).toBeGreaterThanOrEqual(1);
  });

  it("derives +N more counts from CalendarMonthView maxVisibleLanes prop", () => {
    const cards = [1, 2, 3].map((n) =>
      makeCard({
        id: `ov-${n}`,
        code: `NX-${n}`,
        title: `Task ${n}`,
        startDate: "2026-09-08T00:00:00.000Z",
        dueDate: "2026-09-08T00:00:00.000Z",
      })
    );
    const weeks = getCalendarMonthWeeks(new Date(2026, 8, 15), cards);
    render(<CalendarMonthView weeks={weeks} onCardClick={vi.fn()} maxVisibleLanes={1} />);
    expect(screen.getByRole("button", { name: "+2 more" })).toBeDefined();
  });
});
