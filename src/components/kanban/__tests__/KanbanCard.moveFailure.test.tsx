import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KanbanCard } from "../KanbanCard";
import type { KanbanCard as Card } from "@/types";

const card: Card = {
  id: "qa",
  boardId: "b",
  listId: "l",
  code: "QA-1",
  title: "QA move",
  priority: "MEDIUM",
  position: 1024,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "",
  updatedAt: "",
};
describe("card move feedback", () => {
  it("shows saving only on a pending card", () => {
    render(<KanbanCard card={card} isMovePending />);
    expect(screen.getByText("Saving move…")).toBeTruthy();
  });
  it("keeps a move error with read-only checking and dismissal controls", () => {
    const open = vi.fn(),
      check = vi.fn(),
      dismiss = vi.fn();
    render(
      <KanbanCard
        card={card}
        onClick={open}
        moveError="Move not saved"
        onCheckMove={check}
        onDismissMoveError={dismiss}
      />
    );
    expect(screen.getByText("Move not saved")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Check again" }));
    fireEvent.click(screen.getByRole("button", { name: "Dismiss move error" }));
    expect(check).toHaveBeenCalledTimes(1);
    expect(dismiss).toHaveBeenCalledTimes(1);
    expect(open).not.toHaveBeenCalled();
  });
});
