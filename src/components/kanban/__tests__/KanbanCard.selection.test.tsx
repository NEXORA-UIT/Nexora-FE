import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { KanbanCard } from "../KanbanCard";
import type { KanbanCard as Card } from "@/types";

const sampleCard: Card = {
  id: "card-1",
  boardId: "board-1",
  listId: "list-1",
  code: "NX-1",
  title: "Wire bulk actions",
  priority: "MEDIUM",
  position: 1024,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

describe("KanbanCard selection behavior", () => {
  it("opens the detail once for a plain click", () => {
    const onClick = vi.fn();
    render(<KanbanCard card={sampleCard} onClick={onClick} />);
    fireEvent.click(screen.getByText(sampleCard.title));
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it("toggles selection via checkbox click without opening card detail", () => {
    const onClick = vi.fn();
    const onToggleSelect = vi.fn();

    render(
      <KanbanCard
        card={sampleCard}
        onClick={onClick}
        onToggleSelect={onToggleSelect}
        isSelectionMode={false}
        isSelected={false}
      />
    );

    const checkbox = screen.getByRole("checkbox", { name: /Select NX-1/i });
    fireEvent.pointerDown(checkbox);
    fireEvent.click(checkbox);

    expect(onToggleSelect).toHaveBeenCalledTimes(1);
    expect(onToggleSelect).toHaveBeenCalledWith(sampleCard, false);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("toggles selection via Enter and Space on checkbox and stops parent event propagation", () => {
    const onClick = vi.fn();
    const onToggleSelect = vi.fn();
    const parentPointerDown = vi.fn();
    const parentKeyDown = vi.fn();
    const parentClick = vi.fn();

    render(
      <div onPointerDown={parentPointerDown} onKeyDown={parentKeyDown} onClick={parentClick}>
        <KanbanCard
          card={sampleCard}
          onClick={onClick}
          onToggleSelect={onToggleSelect}
          isSelectionMode={true}
          isSelected={false}
        />
      </div>
    );

    const checkbox = screen.getByRole("checkbox", { name: /Select NX-1/i });
    fireEvent.pointerDown(checkbox);
    fireEvent.keyDown(checkbox, { key: "Enter" });
    fireEvent.keyDown(checkbox, { key: " " });
    fireEvent.click(checkbox);

    expect(onToggleSelect).toHaveBeenCalledTimes(3);
    expect(onToggleSelect).toHaveBeenCalledWith(sampleCard, false);
    expect(onClick).not.toHaveBeenCalled();
    expect(parentPointerDown).not.toHaveBeenCalled();
    expect(parentKeyDown).not.toHaveBeenCalled();
    expect(parentClick).not.toHaveBeenCalled();
  });

  it("toggles selection instead of opening when isSelectionMode is active", () => {
    const onClick = vi.fn();
    const onToggleSelect = vi.fn();

    render(
      <KanbanCard
        card={sampleCard}
        onClick={onClick}
        onToggleSelect={onToggleSelect}
        isSelectionMode={true}
        isSelected={false}
      />
    );

    fireEvent.click(screen.getByText("Wire bulk actions"));
    expect(onToggleSelect).toHaveBeenCalledWith(sampleCard, false);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("handles Ctrl, Meta, and Shift click modifier selection without opening card", () => {
    const onClick = vi.fn();
    const onToggleSelect = vi.fn();

    render(
      <KanbanCard
        card={sampleCard}
        onClick={onClick}
        onToggleSelect={onToggleSelect}
        isSelectionMode={false}
        isSelected={false}
      />
    );

    const cardTitle = screen.getByText("Wire bulk actions");
    fireEvent.click(cardTitle, { ctrlKey: true });
    fireEvent.click(cardTitle, { metaKey: true });
    fireEvent.click(cardTitle, { shiftKey: true });

    expect(onToggleSelect).toHaveBeenNthCalledWith(1, sampleCard, false);
    expect(onToggleSelect).toHaveBeenNthCalledWith(2, sampleCard, false);
    expect(onToggleSelect).toHaveBeenNthCalledWith(3, sampleCard, true);
    expect(onClick).not.toHaveBeenCalled();
  });

  it("renders selected ring styling and hides checkbox when onToggleSelect is absent", () => {
    const { container, rerender } = render(
      <KanbanCard
        card={sampleCard}
        isSelected={true}
        isSelectionMode={true}
        onToggleSelect={vi.fn()}
      />
    );

    const cardEl = container.firstChild as HTMLElement;
    expect(cardEl.className).toContain("ring-2");
    expect(cardEl.className).toContain("ring-primary-500");

    const checkbox = screen.getByRole("checkbox", { name: /Select NX-1/i });
    expect(checkbox.className).toContain("h-4");
    expect(checkbox.className).toContain("w-4");
    expect(checkbox.className).not.toContain("h-4.5");
    expect(checkbox.className).not.toContain("w-4.5");

    rerender(<KanbanCard card={sampleCard} isSelected={false} isSelectionMode={false} onToggleSelect={vi.fn()} />);
    expect(screen.getByRole("checkbox", { name: /Select NX-1/i }).className).toContain("w-0");

    rerender(<KanbanCard card={sampleCard} isSelected={false} />);
    expect(screen.queryByRole("checkbox")).toBeNull();
  });
});
