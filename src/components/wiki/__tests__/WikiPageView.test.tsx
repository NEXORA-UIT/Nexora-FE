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

describe("WikiPageView", () => {
  it("renders Synced with AI status pill with chunk tooltip and hides edit controls when read-only", () => {
    render(
      <WikiPageView
        page={page}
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

    const pill = screen.getByText(/Synced with AI/i);
    expect(pill.getAttribute("title")).toContain("4 chunks");
    expect(screen.queryByRole("group", { name: /Editor view mode/i })).toBeNull();
  });

  it("shows Index failed pill with Retry index button for writers", () => {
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

    expect(screen.getByText("Index failed")).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Retry index/i }));
    expect(onReindex).toHaveBeenCalledTimes(1);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows stale banner with Update with AI and Dismiss only for writers", () => {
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

    expect(screen.getByText(/Possibly outdated/i)).toBeDefined();
    expect(screen.getByText(/PR #42 changed auth middleware/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /Update with AI/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Dismiss$/i })).toBeNull();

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

    const heading = screen.getByText("RBAC Policy");
    expect(heading.className).toContain("bg-amber-200/70");

    act(() => {
      vi.advanceTimersByTime(3000);
    });

    expect(heading.className).not.toContain("bg-amber-200/70");
  });

  it("renders Ask AI about this page button and opens copilot drawer with wiki context", async () => {
    const { useAiCopilotStore } = await import("@/stores/ai-copilot.store");
    useAiCopilotStore.getState().resetStore();

    render(
      <WikiPageView
        page={page}
        workspaceId="ws-1"
        scopeLabel="Workspace Wiki"
        canEdit={false}
        boards={[]}
        members={[]}
        onUpdatePermissions={vi.fn()}
        onDeleteToTrash={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Ask AI about this page/i }));
    const state = useAiCopilotStore.getState();
    expect(state.isOpen).toBe(true);
    expect(state.wikiContext).toEqual({ pageId: "p-1", title: "Overview" });
  });
});
