import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { format } from "date-fns";
import { UnscheduledTaskTray } from "../UnscheduledTaskTray";
import type { KanbanCard } from "@/types";

const makeCard = (partial: Partial<KanbanCard>): KanbanCard => ({
  id: "c-1",
  listId: "l-1",
  boardId: "b-1",
  code: "NX-1",
  title: "Unscheduled card",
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

describe("UnscheduledTaskTray", () => {
  it("filters by search, sorts by priority/code, and displays boardNames", () => {
    const cards = [
      makeCard({ id: "c-low", code: "NX-2", title: "Low task", priority: "LOW", boardId: "b-2" }),
      makeCard({ id: "c-urg", code: "NX-10", title: "Urgent bug", priority: "URGENT", boardId: "b-1" }),
      makeCard({ id: "c-hi", code: "NX-1", title: "High task", priority: "HIGH", boardId: "b-1" }),
    ];

    render(
      <UnscheduledTaskTray
        cards={cards}
        boardNames={{ "b-1": "Roadmap", "b-2": "Ops" }}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.getAllByText("Roadmap")).toHaveLength(2);
    expect(screen.getByText("Ops")).toBeDefined();

    // Default priority sort: URGENT -> HIGH -> LOW
    const titles = screen.getAllByText(/task|bug/i).map((el) => el.textContent);
    expect(titles).toEqual(["Urgent bug", "High task", "Low task"]);

    // Code sort
    fireEvent.change(screen.getByLabelText("Sort unscheduled cards"), {
      target: { value: "code" },
    });
    const codeSorted = screen.getAllByText(/task|bug/i).map((el) => el.textContent);
    expect(codeSorted).toEqual(["High task", "Urgent bug", "Low task"]);

    // Search
    fireEvent.change(screen.getByLabelText("Search unscheduled cards"), {
      target: { value: "urgent" },
    });
    expect(screen.getByText("Urgent bug")).toBeDefined();
    expect(screen.queryByText("Low task")).toBeNull();
  });

  it("opens inline accordion prefilled with today, validates dates, saves, and keeps form open on error", async () => {
    const card = makeCard({ id: "c-1", code: "NX-5", title: "Plan release" });
    const onSchedule = vi
      .fn()
      .mockRejectedValueOnce(new Error("409 Conflict"))
      .mockResolvedValueOnce(undefined);

    render(
      <UnscheduledTaskTray
        cards={[card]}
        onCardClick={vi.fn()}
        onScheduleCard={onSchedule}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: "Set date for NX-5" }));
    const startInput = screen.getByLabelText("Start date") as HTMLInputElement;
    const dueInput = screen.getByLabelText("Due date") as HTMLInputElement;
    expect(startInput.value).toBe(format(new Date(), "yyyy-MM-dd"));
    expect(dueInput.value).toBe("");

    // Empty validation
    fireEvent.change(startInput, { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toMatch(/start date or due date/i);
    expect(onSchedule).not.toHaveBeenCalled();

    // start > due validation
    fireEvent.change(startInput, { target: { value: "2026-10-15" } });
    fireEvent.change(dueInput, { target: { value: "2026-10-10" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByRole("alert").textContent).toMatch(/before or equal/i);
    expect(onSchedule).not.toHaveBeenCalled();

    // API error retains accordion and inputs
    fireEvent.change(startInput, { target: { value: "2026-10-10" } });
    fireEvent.change(dueInput, { target: { value: "2026-10-12" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeDefined();
    expect((screen.getByLabelText("Start date") as HTMLInputElement).value).toBe("2026-10-10");

    // Retry succeeds and closes accordion
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(onSchedule).toHaveBeenLastCalledWith("c-1", {
        startDate: "2026-10-10T00:00:00.000Z",
        dueDate: "2026-10-12T00:00:00.000Z",
      });
      expect(screen.queryByLabelText("Start date")).toBeNull();
    });
  });

  it("hides Set date when readonly and displays empty state when all scheduled", () => {
    const onCardClick = vi.fn();
    const card = makeCard({ id: "c-ro", code: "NX-9", title: "Readonly card" });
    const { rerender } = render(
      <UnscheduledTaskTray cards={[card]} onCardClick={onCardClick} />
    );

    expect(screen.queryByRole("button", { name: /Set date/i })).toBeNull();
    fireEvent.click(screen.getByText("Readonly card"));
    expect(onCardClick).toHaveBeenCalledWith(card);

    rerender(<UnscheduledTaskTray cards={[]} onCardClick={onCardClick} />);
    expect(screen.getByText("All cards are scheduled!")).toBeDefined();
  });

  it("clears expanded form when card leaves tray and disables Set date while saving", async () => {
    let resolveSave!: () => void;
    const onSchedule = vi.fn(
      () => new Promise<void>((resolve) => { resolveSave = resolve; })
    );
    const c1 = makeCard({ id: "c-1", code: "NX-1", title: "Card 1" });
    const c2 = makeCard({ id: "c-2", code: "NX-2", title: "Card 2" });

    const { rerender } = render(
      <UnscheduledTaskTray cards={[c1, c2]} onCardClick={vi.fn()} onScheduleCard={onSchedule} />
    );

    const btn1 = screen.getByRole("button", { name: "Set date for NX-1" });
    const btn2 = screen.getByRole("button", { name: "Set date for NX-2" });
    fireEvent.click(btn1);
    expect(btn1.getAttribute("aria-controls")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(btn2.hasAttribute("disabled")).toBe(true);

    resolveSave();
    await waitFor(() => {
      expect(screen.queryByLabelText("Start date")).toBeNull();
    });

    // Reopen c1, then filter c1 out -> form closes and does not reopen when c1 returns
    fireEvent.click(screen.getByRole("button", { name: "Set date for NX-1" }));
    expect(screen.getByLabelText("Start date")).toBeDefined();
    rerender(<UnscheduledTaskTray cards={[c2]} onCardClick={vi.fn()} onScheduleCard={onSchedule} />);
    rerender(<UnscheduledTaskTray cards={[c1, c2]} onCardClick={vi.fn()} onScheduleCard={onSchedule} />);
    expect(screen.queryByLabelText("Start date")).toBeNull();
  });
});
