import { afterEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { WikiPageView } from "../WikiPageView";
import type { WikiPageDetail } from "@/types/wiki";

const page: WikiPageDetail = {
  id: "p-1",
  workspaceId: "ws-1",
  boardId: null,
  parentId: null,
  slug: "overview",
  title: "Overview",
  contentMarkdown: "Hello [[architecture-api]] and #CARD-001",
  visibility: "WORKSPACE",
  allowedUserIds: [],
  allowedFunctionalRoles: [],
  isPinned: false,
  indexStatus: "READY",
  lastIndexedAt: "2026-12-20T10:00:00.000Z",
  chunkCount: 4,
  version: 1,
  createdBy: "u-1",
  updatedBy: "u-1",
  deletedAt: null,
  createdAt: "2026-12-20T00:00:00.000Z",
  updatedAt: "2026-12-20T00:00:00.000Z",
};

describe("WikiPageView (Editorial Canvas)", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("renders single H1, separated Saved and Synced with AI dots, Verified badge, and bottom Context Strip", () => {
    render(
      <WikiPageView
        page={{
          ...page,
          backlinks: [{ id: "bl-1", sourcePageId: "p-2", title: "Architecture & API", slug: "architecture-api", boardId: null }],
        }}
        workspaceId="ws-1"
        allPages={[
          page,
          { ...page, id: "p-2", slug: "architecture-api", title: "Architecture & API" },
        ]}
        scopeLabel="Workspace Wiki"
        canEdit={false}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onSaveContent={vi.fn()}
        onDeleteToTrash={vi.fn()}
      />
    );

    expect(screen.getByRole("heading", { name: "Overview", level: 1 })).toBeDefined();
    expect(screen.getByText("Saved")).toBeDefined();
    const syncLabel = screen.getByText("Synced with AI");
    expect(syncLabel.getAttribute("title")).toContain("4 chunks");
    expect(screen.getByText("Up to date")).toBeDefined();
    expect(screen.getByText("Linked cards (1)")).toBeDefined();
    expect(screen.getByText("Backlinks (1)")).toBeDefined();
    expect(screen.queryByRole("group", { name: /Editor view mode/i })).toBeNull();
  });

  it("shows clickable Retry sync button for writers when indexStatus is FAILED", () => {
    const onReindex = vi.fn().mockResolvedValueOnce(undefined);
    render(
      <WikiPageView
        page={{ ...page, indexStatus: "FAILED", indexError: "AI offline" }}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={true}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onReindex={onReindex}
        onDeleteToTrash={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Retry sync/i }));
    expect(onReindex).toHaveBeenCalledTimes(1);
  });

  it("hides Move to Trash inside overflow menu and opens Ask AI about this page from menu", async () => {
    const { useAiCopilotStore } = await import("@/stores/ai-copilot.store");
    useAiCopilotStore.getState().resetStore();
    const onDeleteToTrash = vi.fn().mockResolvedValueOnce(undefined);

    render(
      <WikiPageView
        page={page}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={true}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onDeleteToTrash={onDeleteToTrash}
      />
    );

    // Move to Trash should NOT sit loudly next to the title
    expect(screen.queryByRole("button", { name: /Delete to Trash/i })).toBeNull();
    expect(screen.queryByRole("menuitem", { name: /Move to Trash/i })).toBeNull();

    // Open overflow menu
    fireEvent.click(screen.getByRole("button", { name: /More page actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Ask AI about this page/i }));
    expect(useAiCopilotStore.getState().isOpen).toBe(true);
    expect(useAiCopilotStore.getState().wikiContext).toEqual({ pageId: "p-1", title: "Overview" });

    // Reopen overflow menu and click Move to Trash
    fireEvent.click(screen.getByRole("button", { name: /More page actions/i }));
    fireEvent.click(screen.getByRole("menuitem", { name: /Move to Trash/i }));
    expect(onDeleteToTrash).toHaveBeenCalledTimes(1);
  });

  it("shows stale banner with Needs review badge and writer-only Update with AI / Dismiss", () => {
    const onRequestAiUpdate = vi.fn().mockResolvedValueOnce(undefined);
    const onDismissStale = vi.fn().mockResolvedValueOnce(undefined);

    const { rerender } = render(
      <WikiPageView
        page={{
          ...page,
          isPotentiallyStale: true,
          staleReason: "PR #42 changed auth middleware",
        }}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={false}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onRequestAiUpdate={onRequestAiUpdate}
        onDismissStale={onDismissStale}
        onDeleteToTrash={vi.fn()}
      />
    );

    expect(screen.getByText("Needs review")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Update with AI/i })).toBeNull();

    rerender(
      <WikiPageView
        page={{
          ...page,
          isPotentiallyStale: true,
          staleReason: "PR #42 changed auth middleware",
        }}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={true}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onRequestAiUpdate={onRequestAiUpdate}
        onDismissStale={onDismissStale}
        onDeleteToTrash={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Update with AI/i }));
    expect(onRequestAiUpdate).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: /^Dismiss$/i }));
    expect(onDismissStale).toHaveBeenCalledTimes(1);
  });

  it("applies and clears citation highlight pulse after 3 seconds", () => {
    vi.useFakeTimers();

    render(
      <WikiPageView
        page={{
          ...page,
          contentMarkdown: "## RBAC Policy\nEnforce permissions in SQL.",
        }}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={false}
        boards={[]}
        members={[]}
        highlightAnchor="rbac-policy"
        onUpdatePermissions={vi.fn()}
        onDeleteToTrash={vi.fn()}
      />
    );

    const heading = screen.getByRole("heading", { name: "RBAC Policy" });
    expect(heading.className).toContain("bg-amber-200/70");

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(heading.className).not.toContain("bg-amber-200/70");
  });
});
