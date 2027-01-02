import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { ColumnOptionsMenu } from "./ColumnOptionsMenu";
import type { KanbanList } from "@/types";

const lists: KanbanList[] = [
  { id: "list-1", boardId: "b1", name: "To Do", category: "TODO", position: 0, status: "ACTIVE", cards: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
  { id: "list-2", boardId: "b1", name: "In Progress", category: "IN_PROGRESS", position: 1, status: "ACTIVE", cards: [], createdAt: "2026-01-01T00:00:00Z", updatedAt: "2026-01-01T00:00:00Z" },
];

function openMenu(trigger: HTMLElement) {
  fireEvent.keyDown(trigger, { key: "Enter" });
}

describe("ColumnOptionsMenu", () => {
  it("opens edit dialog, archive dialog, and calls onMoveList", () => {
    const onUpdateList = vi.fn().mockResolvedValue(undefined);
    const onMoveList = vi.fn().mockResolvedValue(undefined);
    const onArchiveList = vi.fn().mockResolvedValue(undefined);

    render(
      <ColumnOptionsMenu
        list={lists[1]}
        allLists={lists}
        canMoveLeft={true}
        canMoveRight={false}
        onUpdateList={onUpdateList}
        onMoveList={onMoveList}
        onArchiveList={onArchiveList}
      />
    );

    const trigger = screen.getByRole("button", { name: "Column options" });

    openMenu(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /Move left/i }));
    expect(onMoveList).toHaveBeenCalledWith("list-2", "left");

    openMenu(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /Rename & status/i }));
    expect(screen.getByText("Edit column")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Cancel" }));

    openMenu(trigger);
    fireEvent.click(screen.getByRole("menuitem", { name: /Archive list/i }));
    expect(screen.getByText(/Archive “In Progress”\?/i)).toBeTruthy();
  });
});
