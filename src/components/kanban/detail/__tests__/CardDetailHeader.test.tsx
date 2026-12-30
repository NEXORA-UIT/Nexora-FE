import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { CardDetailHeader } from "../CardDetailHeader";
import type { KanbanCard } from "@/types";
import type { CardEditConflictModel } from "@/hooks/board/useCardEditConflict";

describe("CardDetailHeader", () => {
  it("exposes a visible Copy card link button that copies the canonical ?cardId= URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const card = {
      id: "card-42",
      boardId: "board-7",
      listId: "list-1",
      code: "NX-42",
      title: "Header copy test",
      description: "",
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

    const editModel = {
      draft: { title: card.title, description: "" },
      latestSnapshot: { title: card.title, description: "" },
      isConflict: false,
      isSaving: false,
      setTitle: vi.fn(),
      setDescription: vi.fn(),
      saveTitle: vi.fn().mockResolvedValue(undefined),
      saveDescription: vi.fn().mockResolvedValue(undefined),
    } as unknown as CardEditConflictModel;

    render(
      <CardDetailHeader card={card} editModel={editModel} onDelete={vi.fn()} onClose={vi.fn()} />
    );

    fireEvent.click(screen.getByRole("button", { name: "Copy card link" }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/boards/board-7?cardId=card-42`
    );
  });
});
