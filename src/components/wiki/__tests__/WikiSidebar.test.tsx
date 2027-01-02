import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { WikiSidebar } from "../WikiSidebar";
import type { WikiPageSummary } from "@/types/wiki";

function makePage(overrides: Partial<WikiPageSummary>): WikiPageSummary {
  return {
    id: "p-1",
    workspaceId: "ws-1",
    boardId: null,
    parentId: null,
    slug: "overview",
    title: "Overview",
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

describe("WikiSidebar", () => {
  it("renders nav items, grouped spaces, filters pages, and triggers Ask AI", () => {
    const onSelectView = vi.fn();
    const onAskAi = vi.fn();
    const onSearchChange = vi.fn();

    render(
      <WikiSidebar
        workspacePages={[
          makePage({ id: "p-1", slug: "overview", title: "Overview", isPinned: true }),
          makePage({ id: "p-2", slug: "glossary", title: "Glossary" }),
        ]}
        boardSpaces={[
          {
            boardId: "b-1",
            boardName: "Core Board",
            pages: [makePage({ id: "p-3", boardId: "b-1", slug: "runbook", title: "Runbook" })],
          },
        ]}
        uploadedFilesCount={4}
        activeView={{ kind: "home" }}
        searchQuery=""
        onSearchChange={onSearchChange}
        onAskAi={onAskAi}
        onSelectView={onSelectView}
        onNewPage={vi.fn()}
        isMobileOpen={false}
        onCloseMobile={vi.fn()}
      />
    );

    expect(screen.getByRole("button", { name: "Home" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Graph" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Trash" })).toBeDefined();
    expect(screen.getByText("Overview")).toBeDefined();
    expect(screen.getByText("Runbook")).toBeDefined();
    expect(screen.getByText("4")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Trash" }));
    expect(onSelectView).toHaveBeenCalledWith({ kind: "trash" });

    fireEvent.click(screen.getByRole("button", { name: /Ask AI/i }));
    expect(onAskAi).toHaveBeenCalled();
  });

  it("shows matching child pages whose parent is filtered out or inaccessible", () => {
    render(
      <WikiSidebar
        workspacePages={[
          makePage({ id: "parent-1", slug: "hidden-parent", title: "Hidden Parent" }),
          makePage({
            id: "child-1",
            parentId: "parent-1",
            slug: "deploy-guide",
            title: "Deploy Guide",
          }),
        ]}
        boardSpaces={[]}
        uploadedFilesCount={0}
        activeView={{ kind: "home" }}
        searchQuery="deploy"
        onSearchChange={vi.fn()}
        onAskAi={vi.fn()}
        onSelectView={vi.fn()}
        onNewPage={vi.fn()}
        isMobileOpen={false}
        onCloseMobile={vi.fn()}
      />
    );

    expect(screen.getByText("Deploy Guide")).toBeDefined();
    expect(screen.queryByText("Hidden Parent")).toBeNull();
  });
});
