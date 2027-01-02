import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { wikiApi } from "@/apis/wiki.api";
import { WikiVersionHistoryDrawer } from "../WikiVersionHistoryDrawer";

describe("WikiVersionHistoryDrawer", () => {
  it("loads versions, shows inline diff, and rolls back on Restore", async () => {
    vi.spyOn(wikiApi, "getVersions").mockResolvedValueOnce([
      {
        id: "ver-2",
        pageId: "p-1",
        version: 2,
        title: "Overview",
        contentMarkdown: "Line 1\nLine 2 new",
        editedBy: "u-1",
        createdAt: "2026-12-21T10:00:00.000Z",
        editor: { id: "u-1", fullName: "Alice", email: "a@nexora.dev" },
      },
      {
        id: "ver-1",
        pageId: "p-1",
        version: 1,
        title: "Overview",
        contentMarkdown: "Line 1\nLine 2 old",
        editedBy: "u-1",
        createdAt: "2026-12-20T10:00:00.000Z",
        editor: { id: "u-1", fullName: "Alice", email: "a@nexora.dev" },
      },
    ]);
    const rollbackSpy = vi.spyOn(wikiApi, "rollbackPage").mockResolvedValueOnce({
      id: "p-1",
      workspaceId: "ws-1",
      boardId: null,
      parentId: null,
      slug: "overview",
      title: "Overview",
      contentMarkdown: "Line 1\nLine 2 old",
      visibility: "WORKSPACE",
      allowedUserIds: [],
      allowedFunctionalRoles: [],
      isPinned: false,
      indexStatus: "QUEUED",
      lastIndexedAt: null,
      chunkCount: 1,
      version: 3,
      createdBy: "u-1",
      updatedBy: "u-1",
      deletedAt: null,
      createdAt: "2026-12-20T10:00:00.000Z",
      updatedAt: "2026-12-22T10:00:00.000Z",
    });
    const onRolledBack = vi.fn();

    render(
      <WikiVersionHistoryDrawer
        isOpen={true}
        workspaceId="ws-1"
        pageId="p-1"
        currentContent="Line 1\nLine 2 new"
        currentVersion={3}
        canEdit={true}
        onClose={vi.fn()}
        onRolledBack={onRolledBack}
      />
    );

    fireEvent.click(await screen.findByRole("button", { name: /v1/i }));
    expect(screen.getByText(/Line 2 old/i)).toBeDefined();
    expect(screen.getByText(/Line 2 new/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Restore v1/i }));
    await waitFor(() => {
      expect(rollbackSpy).toHaveBeenCalledWith("ws-1", "p-1", { targetVersion: 1, version: 3 });
      expect(onRolledBack).toHaveBeenCalled();
    });
  });
});
