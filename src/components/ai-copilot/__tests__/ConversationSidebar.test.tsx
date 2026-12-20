import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AiConversationSummary } from "@/types/ai";
import { ConversationSidebar } from "../ConversationSidebar";

const sampleConv: AiConversationSummary = {
  id: "conv-1",
  boardId: "b-1",
  userId: "u-1",
  title: "Sprint 42 Risks",
  createdAt: "2026-12-20T09:00:00.000Z",
  updatedAt: "2026-12-20T10:00:00.000Z",
};

describe("ConversationSidebar", () => {
  it("renders conversation list with pending proposal badge and selects/creates", () => {
    const onSelect = vi.fn();
    const onCreateNew = vi.fn();

    render(
      <ConversationSidebar
        conversations={[sampleConv]}
        activeConversationId="conv-1"
        isLoading={false}
        error={null}
        pendingCountByConversation={{ "conv-1": 3 }}
        onSelect={onSelect}
        onCreateNew={onCreateNew}
        onDelete={vi.fn()}
      />
    );

    expect(screen.getByText("Sprint 42 Risks")).toBeDefined();
    expect(screen.getByText("3")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Sprint 42 Risks/i }));
    expect(onSelect).toHaveBeenCalledWith("conv-1");

    fireEvent.click(screen.getByRole("button", { name: /^New$/i }));
    expect(onCreateNew).toHaveBeenCalledTimes(1);
  });

  it("requires inline confirmation before deleting conversation", () => {
    const onDelete = vi.fn();

    render(
      <ConversationSidebar
        conversations={[sampleConv]}
        activeConversationId={null}
        isLoading={false}
        error={null}
        onSelect={vi.fn()}
        onCreateNew={vi.fn()}
        onDelete={onDelete}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Delete conversation: Sprint 42 Risks/i }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Cancel/i }));
    expect(onDelete).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Delete conversation: Sprint 42 Risks/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm/i }));
    expect(onDelete).toHaveBeenCalledWith("conv-1");
  });

  it("disables delete trigger while deleting and shows error retry", () => {
    const onRetryLoad = vi.fn();
    const { rerender } = render(
      <ConversationSidebar
        conversations={[sampleConv]}
        activeConversationId={null}
        isLoading={false}
        error={null}
        deletingIds={["conv-1"]}
        onSelect={vi.fn()}
        onCreateNew={vi.fn()}
        onDelete={vi.fn()}
      />
    );

    const deleteBtn = screen.getByRole("button", {
      name: /Delete conversation: Sprint 42 Risks/i,
    }) as HTMLButtonElement;
    expect(deleteBtn.disabled).toBe(true);

    rerender(
      <ConversationSidebar
        conversations={[]}
        activeConversationId={null}
        isLoading={false}
        error="Failed to load"
        onSelect={vi.fn()}
        onCreateNew={vi.fn()}
        onDelete={vi.fn()}
        onRetryLoad={onRetryLoad}
      />
    );

    expect(screen.getByText("Failed to load")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });
});
