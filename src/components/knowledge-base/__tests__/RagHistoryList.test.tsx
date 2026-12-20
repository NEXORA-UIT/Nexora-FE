import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { RagHistoryEntry } from "@/types/knowledge-base";
import { RagHistoryList } from "../RagHistoryList";

function makeEntry(overrides: Partial<RagHistoryEntry> = {}): RagHistoryEntry {
  return {
    id: "hist-1",
    boardId: "b-1",
    question: "How does authentication work?",
    answer: "JWT cookies are used.",
    refused: false,
    citations: [],
    createdAt: "2026-12-20T09:00:00.000Z",
    ...overrides,
  };
}

describe("RagHistoryList", () => {
  it("selects entry on click and deletes single entry immediately", () => {
    const entry = makeEntry();
    const onSelect = vi.fn();
    const onDelete = vi.fn();

    render(
      <RagHistoryList
        entries={[entry]}
        isLoading={false}
        error={null}
        onSelect={onSelect}
        onDelete={onDelete}
        onClearAll={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^How does authentication work/i }));
    expect(onSelect).toHaveBeenCalledWith(entry);

    fireEvent.click(screen.getByRole("button", { name: /Delete history entry: How does authentication work/i }));
    expect(onDelete).toHaveBeenCalledWith("hist-1");
  });

  it("requires inline confirmation before calling onClearAll", () => {
    const onClearAll = vi.fn();

    render(
      <RagHistoryList
        entries={[makeEntry()]}
        isLoading={false}
        error={null}
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onClearAll={onClearAll}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Clear all$/i }));
    expect(onClearAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Cancel$/i }));
    expect(onClearAll).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Clear all$/i }));
    fireEvent.click(screen.getByRole("button", { name: /Confirm clear/i }));
    expect(onClearAll).toHaveBeenCalledTimes(1);
  });

  it("renders error state with retry button", () => {
    const onRetryLoad = vi.fn();
    render(
      <RagHistoryList
        entries={[]}
        isLoading={false}
        error="History request failed"
        onSelect={vi.fn()}
        onDelete={vi.fn()}
        onClearAll={vi.fn()}
        onRetryLoad={onRetryLoad}
      />
    );

    expect(screen.getByText(/History request failed/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    expect(onRetryLoad).toHaveBeenCalledTimes(1);
  });
});
