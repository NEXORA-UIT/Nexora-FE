import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { CardDetailDescription } from "../CardDetailDescription";
import { CardDetailChecklist } from "../CardDetailChecklist";
import { CardDetailDependencies } from "../CardDetailDependencies";
import { useCardEditConflict } from "@/hooks/board/useCardEditConflict";
import { MOCK_BOARD_DETAIL } from "@/mocks/data/kanban.mock";
import type { KanbanCard, UpdateCardInput } from "@/types";
import type { FC } from "react";

const DescriptionWithEditModel: FC<{
  card: KanbanCard;
  onUpdate: (payload: UpdateCardInput) => Promise<void | KanbanCard>;
}> = ({ card, onUpdate }) => {
  const editModel = useCardEditConflict(card, onUpdate);
  return <CardDetailDescription card={card} editModel={editModel} />;
};

describe("Card Detail Content Sections", () => {
  const card101 = MOCK_BOARD_DETAIL.lists[0].cards.find((c) => c.id === "card-101")!;
  const card103 = MOCK_BOARD_DETAIL.lists[0].cards.find((c) => c.id === "card-103")!;

  it("renders Description and handles input change", () => {
    const handleUpdate = vi.fn();
    render(<DescriptionWithEditModel card={card101} onUpdate={handleUpdate} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    const textarea = screen.getByPlaceholderText(/Add a detailed description/i);
    expect(textarea).toBeDefined();

    fireEvent.change(textarea, { target: { value: "New draft description" } });
    expect(screen.getByText("Unsaved changes...")).toBeDefined();
  });

  it("commits description immediately on blur", async () => {
    const handleUpdate = vi.fn().mockResolvedValue(undefined);
    render(<DescriptionWithEditModel card={card101} onUpdate={handleUpdate} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    const textarea = screen.getByPlaceholderText(/Add a detailed description/i);
    fireEvent.change(textarea, { target: { value: "Immediate blur save test" } });
    fireEvent.blur(textarea);

    expect(handleUpdate).toHaveBeenCalledWith({
      description: "Immediate blur save test",
      updatedAt: card101.updatedAt,
    });
  });

  it("keeps a failed description draft and does not retry it automatically", async () => {
    const handleUpdate = vi.fn().mockRejectedValueOnce(new Error("Network error"));
    render(<DescriptionWithEditModel card={card101} onUpdate={handleUpdate} />);

    fireEvent.click(screen.getByRole("button", { name: "Edit description" }));
    const textarea = screen.getByPlaceholderText(/Add a detailed description/i);
    fireEvent.change(textarea, { target: { value: "Failing text" } });
    fireEvent.blur(textarea);

    // Should show error state
    const errorText = await screen.findByText(/Unable to save changes/i);
    expect(errorText).toBeDefined();

    expect((textarea as HTMLTextAreaElement).value).toBe("Failing text");
    expect(screen.queryByRole("button", { name: /Retry/i })).toBeNull();
    expect(handleUpdate).toHaveBeenCalledTimes(1);
  });

  it("renders Checklist progress and tasks", () => {
    const handleAdd = vi.fn();
    const handleToggle = vi.fn();
    const handleDelete = vi.fn();

    render(
      <CardDetailChecklist
        card={card101}
        onAddItem={handleAdd}
        onToggleItem={handleToggle}
        onDeleteItem={handleDelete}
      />
    );

    expect(screen.getByText(/Checklist/i)).toBeDefined();
    expect(screen.getByText("Draft quotes")).toBeDefined();
    expect(screen.getByText("Legal review")).toBeDefined();
  });

  it("renders empty checklist helper state when checklist is empty", () => {
    const emptyCard = { ...card101, checklist: [] };
    render(
      <CardDetailChecklist
        card={emptyCard}
        onAddItem={vi.fn()}
        onToggleItem={vi.fn()}
        onDeleteItem={vi.fn()}
      />
    );

    expect(screen.getByText("No checklist items yet.")).toBeDefined();
    expect(screen.getByText(/Add a task to break this card into smaller steps/i)).toBeDefined();
  });

  it("renders loading indicator when isLoading is true", () => {
    const emptyCard = { ...card101, checklist: [] };
    render(
      <CardDetailChecklist
        card={emptyCard}
        onAddItem={vi.fn()}
        onToggleItem={vi.fn()}
        onDeleteItem={vi.fn()}
        isLoading={true}
      />
    );

    expect(screen.getByText("Loading tasks...")).toBeDefined();
  });

  it("keeps loaded checklist items visible while refreshing", () => {
    render(
      <CardDetailChecklist
        card={card101}
        onAddItem={vi.fn()}
        onToggleItem={vi.fn()}
        onDeleteItem={vi.fn()}
        isLoading
      />
    );

    expect(screen.getByRole("status").textContent).toContain("Refreshing checklist...");
    expect(screen.getByText("Draft quotes")).toBeDefined();
  });

  it("renders error message and retry button when error is provided", () => {
    const handleRetry = vi.fn();
    render(
      <CardDetailChecklist
        card={card101}
        onAddItem={vi.fn()}
        onToggleItem={vi.fn()}
        onDeleteItem={vi.fn()}
        error="Failed to load tasks from server"
        onRetry={handleRetry}
      />
    );

    expect(screen.getByText("Failed to load tasks from server")).toBeDefined();
    const retryBtn = screen.getByRole("button", { name: "Retry" });
    expect(retryBtn).toBeDefined();
    retryBtn.click();
    expect(handleRetry).toHaveBeenCalledOnce();
  });

  it("renders both error banner with retry and existing checklist items when error occurs", () => {
    const handleRetry = vi.fn();
    render(
      <CardDetailChecklist
        card={card101}
        onAddItem={vi.fn()}
        onToggleItem={vi.fn()}
        onDeleteItem={vi.fn()}
        error="Unable to sync latest card timestamp. Click Retry to sync."
        onRetry={handleRetry}
      />
    );

    expect(
      screen.getByText("Unable to sync latest card timestamp. Click Retry to sync.")
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Retry" })).toBeDefined();
    // Existing checklist item should still be rendered
    expect(screen.getByText("Draft quotes")).toBeDefined();
  });

  it("does NOT show blocked alert for card-101 with completed prerequisite", () => {
    render(<CardDetailDependencies card={card101} />);
    expect(screen.queryByText(/Blocked by an incomplete prerequisite/i)).toBeNull();
    expect(screen.getByText("NEX-107")).toBeDefined();
    expect(screen.getByText("Done")).toBeDefined();
  });

  it("SHOWS blocked alert for card-103 with incomplete prerequisite", () => {
    render(<CardDetailDependencies card={card103} />);
    expect(screen.getByText(/Blocked by an incomplete prerequisite/i)).toBeDefined();
    expect(screen.getByText("NEX-102")).toBeDefined();
    expect(screen.getByText("In Progress")).toBeDefined();
  });
});
