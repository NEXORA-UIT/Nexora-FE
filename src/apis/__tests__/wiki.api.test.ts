import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/apis/client";
import { wikiApi } from "../wiki.api";

describe("wikiApi", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls getTree, getTrash, getGraph, and seedStructure with expected paths", async () => {
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValue({
      data: { success: true, data: { workspacePages: [], boardSpaces: [] } },
    });
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue({
      data: { success: true, data: { created: 5, existing: 0, pages: [] } },
    });

    await wikiApi.getTree("ws-1", { includeTrash: true, boardId: "b-1" });
    expect(getSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/tree", {
      params: { includeTrash: "true", boardId: "b-1" },
    });

    await wikiApi.getTrash("ws-1");
    expect(getSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/trash");

    await wikiApi.getGraph("ws-1");
    expect(getSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/graph");

    await wikiApi.seedStructure("ws-1");
    expect(postSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/seed-structure");
  });

  it("calls CRUD, OCC update, restore, versions, rollback, reindex, and convert endpoints", async () => {
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValue({
      data: { success: true, data: {} },
    });
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValue({
      data: { success: true, data: {} },
    });
    const patchSpy = vi.spyOn(apiClient, "patch").mockResolvedValue({
      data: { success: true, data: {} },
    });
    const deleteSpy = vi.spyOn(apiClient, "delete").mockResolvedValue({
      data: { success: true, data: {} },
    });

    await wikiApi.createPage("ws-1", { title: "Overview" });
    expect(postSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages", { title: "Overview" });

    await wikiApi.getPage("ws-1", "p-1");
    expect(getSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1");

    await wikiApi.updatePage("ws-1", "p-1", { version: 2, visibility: "RESTRICTED" });
    expect(patchSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1", {
      version: 2,
      visibility: "RESTRICTED",
    });

    await wikiApi.deletePage("ws-1", "p-1");
    expect(deleteSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1");

    await wikiApi.restorePage("ws-1", "p-1");
    expect(postSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1/restore");

    await wikiApi.getVersions("ws-1", "p-1");
    expect(getSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1/versions");

    await wikiApi.rollbackPage("ws-1", "p-1", { targetVersion: 1 });
    expect(postSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1/rollback", {
      targetVersion: 1,
    });

    await wikiApi.reindexPage("ws-1", "p-1");
    expect(postSpy).toHaveBeenCalledWith("/workspaces/ws-1/wiki/pages/p-1/reindex");

    await wikiApi.convertDocumentToPage("ws-1", "d-1");
    expect(postSpy).toHaveBeenCalledWith(
      "/workspaces/ws-1/wiki/documents/d-1/convert-to-page"
    );
  });
});
