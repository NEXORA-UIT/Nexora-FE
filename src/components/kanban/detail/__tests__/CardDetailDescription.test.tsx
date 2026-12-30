import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardDetailDescription } from "../CardDetailDescription";
import type { KanbanCard } from "@/types";
import type { CardEditConflictModel } from "@/hooks/board/useCardEditConflict";

function makeCard(description: string): KanbanCard {
  return {
    id: "card-1",
    boardId: "board-1",
    listId: "list-1",
    code: "NX-1",
    title: "Test card",
    description,
    priority: "MEDIUM",
    status: "ACTIVE",
    position: 0,
    assignees: [],
    labels: [],
    checklist: [],
    commentsCount: 0,
    attachmentsCount: 0,
    tasksCount: 0,
    completedTasksCount: 0,
    createdAt: "2026-12-01T00:00:00.000Z",
    updatedAt: "2026-12-01T00:00:00.000Z",
  } as KanbanCard;
}

function makeEditModel(initialDesc: string, snapshotDesc = initialDesc): CardEditConflictModel {
  return {
    draft: { title: "Test card", description: initialDesc },
    latestSnapshot: { title: "Test card", description: snapshotDesc },
    isConflict: false,
    isSaving: false,
    setDescription: vi.fn(),
    setTitle: vi.fn(),
    saveDescription: vi.fn().mockResolvedValue(undefined),
    saveTitle: vi.fn().mockResolvedValue(undefined),
  } as unknown as CardEditConflictModel;
}

describe("CardDetailDescription", () => {
  it("renders Markdown preview by default and switches to MarkdownEditor on Edit", () => {
    const model = makeEditModel("## Scope\n\n**Important** item");
    render(<CardDetailDescription card={makeCard(model.draft.description)} editModel={model} />);

    expect(screen.getByRole("heading", { level: 2, name: "Scope" })).toBeDefined();
    expect(screen.getByText("Important").tagName).toBe("STRONG");
    expect(screen.queryByLabelText("Card description")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    expect(screen.getByLabelText("Card description")).toBeDefined();
    expect(screen.getByRole("button", { name: "Bold" })).toBeDefined();
  });

  it("flushes save immediately when clicking Done with dirty draft", () => {
    const model = makeEditModel("Updated text", "Old text");
    render(<CardDetailDescription card={makeCard("Old text")} editModel={model} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    fireEvent.click(screen.getByRole("button", { name: "Done" }));
    expect(model.saveDescription).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Card description")).toBeNull();
  });
});
