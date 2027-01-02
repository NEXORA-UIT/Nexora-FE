import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiPagesView } from "../WikiPagesView";
import type { WikiPageSummary } from "@/types/wiki";

function makePage(overrides: Partial<WikiPageSummary> = {}): WikiPageSummary {
  return {
    id: "p-1",
    workspaceId: "ws-1",
    boardId: null,
    parentId: null,
    slug: "root-page",
    title: "Root Page",
    visibility: "WORKSPACE",
    allowedUserIds: [],
    allowedFunctionalRoles: [],
    isPinned: false,
    indexStatus: "READY",
    lastIndexedAt: null,
    chunkCount: 1,
    version: 1,
    createdBy: "u-1",
    updatedBy: "u-1",
    deletedAt: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("WikiPagesView", () => {
  it("filters by Pinned, Created by me, and Unlinked, and toggles pin", () => {
    const onTogglePin = vi.fn();
    const pages: WikiPageSummary[] = [
      makePage({ id: "p-1", title: "Root Page", createdBy: "u-1", boardId: null }),
      makePage({ id: "p-2", title: "Child Spec", parentId: "p-1", createdBy: "u-2", boardId: null }),
    ];

    render(
      <WikiPagesView
        workspacePages={pages}
        boardSpaces={[
          {
            boardId: "b-1",
            boardName: "Core Board",
            pages: [makePage({ id: "p-3", title: "Board Doc", boardId: "b-1", createdBy: "u-2" })],
          },
        ]}
        currentUserId="u-1"
        pinnedIds={new Set(["p-2"])}
        onTogglePin={onTogglePin}
        onOpenPage={vi.fn()}
      />
    );

    expect(screen.getByText("Root Page")).toBeDefined();
    expect(screen.getByText("Child Spec")).toBeDefined();
    expect(screen.getByText("Board Doc")).toBeDefined();

    // Pinned filter
    fireEvent.click(screen.getByRole("button", { name: /^Pinned$/i }));
    expect(screen.getByText("Child Spec")).toBeDefined();
    expect(screen.queryByText("Root Page")).toBeNull();

    // Created by me filter
    fireEvent.click(screen.getByRole("button", { name: /^Created by me$/i }));
    expect(screen.getByText("Root Page")).toBeDefined();
    expect(screen.queryByText("Child Spec")).toBeNull();

    // Unlinked filter
    fireEvent.click(screen.getByRole("button", { name: /^Unlinked$/i }));
    expect(screen.getByText("Root Page")).toBeDefined();
    expect(screen.queryByText("Board Doc")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Pin Root Page/i }));
    expect(onTogglePin).toHaveBeenCalledWith("p-1");
  });
});
