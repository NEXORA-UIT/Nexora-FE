import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient, ApiError } from "../client";
import { githubApi } from "../github.api";

describe("githubApi", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("lists connected repositories for a board", async () => {
    const connections = [
      {
        id: "conn-1",
        boardId: "board-1",
        repoOwner: "NEXORA-UIT",
        repoName: "be",
        repoFullName: "NEXORA-UIT/be",
        webhookStatus: "LOCAL_SKIPPED",
        lastSyncedAt: "2026-10-15T10:00:00.000Z",
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-15T10:00:00.000Z",
      },
    ];
    vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: { success: true, data: connections },
    });

    await expect(githubApi.listConnections("board-1")).resolves.toEqual(connections);
    expect(apiClient.get).toHaveBeenCalledWith("/boards/board-1/github/connections");
  });

  it("connects a repository with optional Fine-grained PAT fallback", async () => {
    const request = { repoFullName: "NEXORA-UIT/be", personalAccessToken: "github_pat_secret" };
    const created = {
      id: "conn-1",
      boardId: "board-1",
      repoOwner: "NEXORA-UIT",
      repoName: "be",
      repoFullName: "NEXORA-UIT/be",
      webhookStatus: "ACTIVE",
      lastSyncedAt: null,
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    vi.spyOn(apiClient, "post").mockResolvedValueOnce({
      data: { success: true, data: created },
    });

    await expect(githubApi.connectRepository("board-1", request)).resolves.toEqual(created);
    expect(apiClient.post).toHaveBeenCalledWith("/boards/board-1/github/connections", request);
  });

  it("triggers manual sync for a connected repository", async () => {
    const syncResult = {
      connectionId: "conn-1",
      commitsSynced: 8,
      pullRequestsSynced: 2,
      lastSyncedAt: "2026-10-16T12:00:00.000Z",
    };
    vi.spyOn(apiClient, "post").mockResolvedValueOnce({
      data: { success: true, data: syncResult },
    });

    await expect(githubApi.syncConnection("board-1", "conn-1")).resolves.toEqual(syncResult);
    expect(apiClient.post).toHaveBeenCalledWith("/boards/board-1/github/connections/conn-1/sync");
  });

  it("disconnects a specific repository connection", async () => {
    vi.spyOn(apiClient, "delete").mockResolvedValueOnce({ data: { success: true } });

    await expect(githubApi.disconnectConnection("board-1", "conn-1")).resolves.toBeUndefined();
    expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-1/github/connections/conn-1");
  });

  it("normalizes CardGitActivity items from backend schema including prState", async () => {
    vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: {
        success: true,
        data: [
          {
            id: "act-1",
            cardId: "card-1",
            repoFullName: "NEXORA-UIT/be",
            activityType: "PULL_REQUEST",
            externalId: "42",
            title: "feat: add GitHub multi-repo #NEX-101",
            authorName: "jack1e2401",
            authorAvatarUrl: "https://avatars.githubusercontent.com/u/1",
            branchName: "feat/ws3",
            prState: "merged",
            url: "https://github.com/NEXORA-UIT/be/pull/42",
            occurredAt: "2026-10-16T13:45:00.000Z",
          },
          {
            id: "act-2",
            cardId: "card-1",
            activityType: "COMMIT",
            externalId: "8f2c1ab9999999999",
            title: "fix: webhook hmac #NEX-101",
            authorName: "datphan",
            url: "https://github.com/NEXORA-UIT/be/commit/8f2c1ab9999999999",
            occurredAt: "2026-10-15T09:30:00.000Z",
          },
        ],
      },
    });

    const result = await githubApi.getCardGitActivity("card-1", "NEX-101");
    expect(result.source).toBe("API");
    expect(result.items).toEqual([
      {
        id: "act-1",
        cardId: "card-1",
        connectionId: undefined,
        repoFullName: "NEXORA-UIT/be",
        type: "PULL_REQUEST",
        identifier: "#42",
        message: "feat: add GitHub multi-repo #NEX-101",
        author: "jack1e2401",
        authorAvatarUrl: "https://avatars.githubusercontent.com/u/1",
        branchName: "feat/ws3",
        prState: "MERGED",
        url: "https://github.com/NEXORA-UIT/be/pull/42",
        timestamp: "2026-10-16T13:45:00.000Z",
      },
      {
        id: "act-2",
        cardId: "card-1",
        connectionId: undefined,
        repoFullName: undefined,
        type: "COMMIT",
        identifier: "8f2c1ab",
        message: "fix: webhook hmac #NEX-101",
        author: "datphan",
        authorAvatarUrl: null,
        branchName: null,
        prState: null,
        url: "https://github.com/NEXORA-UIT/be/commit/8f2c1ab9999999999",
        timestamp: "2026-10-15T09:30:00.000Z",
      },
    ]);
  });

  it("propagates API errors instead of falling back to demo data", async () => {
    const unauthorized = new ApiError("Unauthorized", "UNAUTHORIZED", 401);
    vi.spyOn(apiClient, "get").mockRejectedValueOnce(unauthorized);
    await expect(githubApi.getCardGitActivity("card-1", "NEX-101")).rejects.toBe(unauthorized);
  });
});
