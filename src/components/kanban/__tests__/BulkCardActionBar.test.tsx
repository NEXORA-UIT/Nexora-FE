import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { BoardMember, KanbanList } from "@/types";
import { BulkCardActionBar } from "../BulkCardActionBar";

const lists: KanbanList[] = [
  {
    id: "l-todo",
    boardId: "b-1",
    name: "To Do",
    category: "TODO",
    position: 1,
    status: "ACTIVE",
    cards: [],
    createdAt: "",
    updatedAt: "",
  },
  {
    id: "l-done",
    boardId: "b-1",
    name: "Done",
    category: "DONE",
    position: 2,
    status: "ACTIVE",
    cards: [],
    createdAt: "",
    updatedAt: "",
  },
];

const members: BoardMember[] = [
  { id: "u-1", name: "Alice", initials: "AL", role: "PM" },
  { id: "u-2", name: "Bob", initials: "BO", role: "MEMBER" },
];

describe("BulkCardActionBar", () => {
  it("renders nothing when selectedCount is 0", () => {
    const { container } = render(
      <BulkCardActionBar
        selectedCount={0}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect(container.firstChild).toBeNull();
  });

  it("executes MOVE, PRIORITY, ASSIGN, UNASSIGN and resets selects", async () => {
    const onExecute = vi.fn().mockResolvedValue(undefined);
    const { container } = render(
      <BulkCardActionBar
        selectedCount={3}
        lists={lists}
        members={members}
        unassignableMembers={[members[0]]}
        isSubmitting={false}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );

    expect(screen.getByText(/3 selected/i)).toBeDefined();
    expect((container.firstChild as HTMLElement).className).toContain("env(safe-area-inset-bottom)");
    expect((container.firstChild as HTMLElement).className).toContain("md:flex-nowrap");

    const moveSelect = screen.getByLabelText(/Move selected cards/i) as HTMLSelectElement;
    fireEvent.change(moveSelect, { target: { value: "l-done" } });
    await waitFor(() =>
      expect(onExecute).toHaveBeenCalledWith({ action: "MOVE", targetListId: "l-done" })
    );
    expect(moveSelect.value).toBe("");

    const prioritySelect = screen.getByLabelText(/Set priority for selected cards/i) as HTMLSelectElement;
    fireEvent.change(prioritySelect, { target: { value: "URGENT" } });
    await waitFor(() =>
      expect(onExecute).toHaveBeenCalledWith({ action: "PRIORITY", priority: "URGENT" })
    );

    const assignSelect = screen.getByLabelText(/Assign member to selected cards/i) as HTMLSelectElement;
    fireEvent.change(assignSelect, { target: { value: "u-2" } });
    await waitFor(() =>
      expect(onExecute).toHaveBeenCalledWith({ action: "ASSIGN", userId: "u-2" })
    );

    const unassignSelect = screen.getByLabelText(/Unassign member from selected cards/i) as HTMLSelectElement;
    // Only Alice (u-1) is assigned to selected cards
    expect(unassignSelect.querySelector('option[value="u-1"]')).not.toBeNull();
    expect(unassignSelect.querySelector('option[value="u-2"]')).toBeNull();
    fireEvent.change(unassignSelect, { target: { value: "u-1" } });
    await waitFor(() =>
      expect(onExecute).toHaveBeenCalledWith({ action: "UNASSIGN", userId: "u-1" })
    );
  });

  it("disables Unassign when no selected cards have assignees and requires ConfirmDialog for Archive", async () => {
    const onExecute = vi.fn().mockResolvedValue(undefined);
    render(
      <BulkCardActionBar
        selectedCount={2}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );

    expect(
      (screen.getByLabelText(/Unassign member from selected cards/i) as HTMLSelectElement).disabled
    ).toBe(true);

    fireEvent.click(screen.getByRole("button", { name: /Archive/i }));
    expect(await screen.findByText(/Archive 2 cards\?/i)).toBeDefined();
    expect(onExecute).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole("button", { name: "Archive" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    await waitFor(() => expect(onExecute).toHaveBeenCalledWith({ action: "ARCHIVE" }));
  });

  it("disables all controls while isSubmitting is true", () => {
    render(
      <BulkCardActionBar
        selectedCount={2}
        lists={lists}
        members={members}
        unassignableMembers={members}
        isSubmitting={true}
        onExecute={vi.fn()}
        onCancel={vi.fn()}
      />
    );
    expect((screen.getByLabelText(/Move selected cards/i) as HTMLSelectElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Archive/i }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: /Cancel selection/i }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("closes ConfirmDialog after ARCHIVE transitions isSubmitting false -> true -> false (partial failure & re-selection)", async () => {
    let resolveArchive!: () => void;
    const onExecute = vi.fn().mockImplementation(
      () =>
        new Promise<void>((resolve) => {
          resolveArchive = resolve;
        })
    );

    const { rerender: rerenderFn } = render(
      <BulkCardActionBar
        selectedCount={2}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Archive/i }));
    expect(await screen.findByText(/Archive 2 cards\?/i)).toBeDefined();

    // Confirm -> simulate parent immediately setting isSubmitting=true
    const confirmButtons = screen.getAllByRole("button", { name: "Archive" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);
    rerenderFn(
      <BulkCardActionBar
        selectedCount={2}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={true}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );

    // Resolve while stale closure had isSubmitting=true (partial failure keeps selectedCount=1)
    resolveArchive();
    await waitFor(() => {
      expect(screen.queryByRole("dialog")).toBeNull();
    });

    // Now simulate full success (0 selected) then re-selecting 1 card — dialog must stay closed
    rerenderFn(
      <BulkCardActionBar
        selectedCount={0}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );
    rerenderFn(
      <BulkCardActionBar
        selectedCount={1}
        lists={lists}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={onExecute}
        onCancel={vi.fn()}
      />
    );
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows Max 50 badge, hides archived lists, and calls onCancel when clicking X", () => {
    const onCancel = vi.fn();
    const archivedList: KanbanList = { ...lists[0], id: "l-arch", name: "Old", status: "ARCHIVED" };
    render(
      <BulkCardActionBar
        selectedCount={50}
        lists={[...lists, archivedList]}
        members={members}
        unassignableMembers={[]}
        isSubmitting={false}
        onExecute={vi.fn()}
        onCancel={onCancel}
      />
    );

    expect(screen.getByText("Max 50")).toBeDefined();
    const moveSelect = screen.getByLabelText(/Move selected cards/i);
    expect(moveSelect.querySelector('option[value="l-arch"]')).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Cancel selection/i }));
    expect(onCancel).toHaveBeenCalledTimes(1);
  });
});
