import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiHomeView } from "../WikiHomeView";
import type { WikiBoardSpace, WikiPageSummary } from "@/types/wiki";

function makePage(overrides: Partial<WikiPageSummary> = {}): WikiPageSummary {
  return {
    id: "p-1",
    workspaceId: "ws-1",
    boardId: null,
    parentId: null,
    slug: "overview",
    title: "Architecture Overview",
    visibility: "WORKSPACE",
    allowedUserIds: [],
    allowedFunctionalRoles: [],
    isPinned: false,
    indexStatus: "READY",
    lastIndexedAt: null,
    chunkCount: 2,
    version: 1,
    createdBy: "u-1",
    updatedBy: "u-1",
    deletedAt: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

const spaces: WikiBoardSpace[] = [
  {
    boardId: "b-1",
    boardName: "Core Platform",
    pages: [makePage({ id: "p-2", boardId: "b-1", title: "API Spec", slug: "api-spec" })],
  },
];

describe("WikiHomeView", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders calm empty state when there are zero pages", () => {
    const onSeed = vi.fn();
    const onCreate = vi.fn();

    render(
      <WikiHomeView
        workspacePages={[]}
        boardSpaces={[]}
        pinnedIds={new Set()}
        onTogglePin={vi.fn()}
        onOpenPage={vi.fn()}
        onOpenSpace={vi.fn()}
        onUseSuggestedStructure={onSeed}
        onCreateBlankPage={onCreate}
      />
    );

    expect(screen.getByText("Keep what the team needs to know")).toBeDefined();
    expect(screen.queryByText(/AI Knowledge Center/i)).toBeNull();
    expect(screen.queryByText(/VECTOR KNOWLEDGE INDEX/i)).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Use suggested structure/i }));
    expect(onSeed).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Blank page/i }));
    expect(onCreate).toHaveBeenCalledTimes(1);
  });

  it("renders Continue reading, Pinned, Needs review, and Board Spaces sections", () => {
    const onOpenPage = vi.fn();
    const onOpenSpace = vi.fn();
    const onTogglePin = vi.fn();

    render(
      <WikiHomeView
        workspacePages={[
          makePage({
            id: "p-1",
            title: "Architecture Overview",
            isPotentiallyStale: true,
            staleReason: "PR #42 changed auth middleware",
          }),
        ]}
        boardSpaces={spaces}
        pinnedIds={new Set(["p-1"])}
        onTogglePin={onTogglePin}
        onOpenPage={onOpenPage}
        onOpenSpace={onOpenSpace}
        onUseSuggestedStructure={vi.fn()}
        onCreateBlankPage={vi.fn()}
      />
    );

    expect(screen.getByText("Continue reading")).toBeDefined();
    expect(screen.getByText("Pinned")).toBeDefined();
    expect(screen.getByText("Needs review")).toBeDefined();
    expect(screen.getByText("Board Spaces")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Review$/i }));
    expect(onOpenPage).toHaveBeenCalledWith("p-1");

    fireEvent.click(screen.getByRole("button", { name: /Core Platform/i }));
    expect(onOpenSpace).toHaveBeenCalledWith("b-1");
  });
});
