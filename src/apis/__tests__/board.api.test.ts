import { describe, it, expect, vi, beforeEach } from "vitest";
import { boardApi } from "../board.api";
import { apiClient, ApiError } from "../client";
import type { BoardDto } from "@/types";

describe("boardApi Suite", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  const mockBoardDto: BoardDto = {
    id: "board-uuid-1",
    workspaceId: "ws-uuid-1",
    name: "Engineering Kanban",
    description: "Core sprint tracking board",
    coverColor: "#3B82F6",
    coverUrl: "https://example.com/cover.png",
    status: "ACTIVE",
    pmId: "user-pm-1",
    archivedAt: null,
    createdAt: "2026-10-09T08:00:00.000Z",
    updatedAt: "2026-10-09T09:30:00.000Z",
  };

  const mockArchivedBoardDto: BoardDto = {
    id: "board-uuid-2",
    workspaceId: "ws-uuid-1",
    name: "Legacy Migration",
    description: null,
    coverColor: null,
    coverUrl: null,
    status: "ARCHIVED",
    pmId: null,
    archivedAt: "2026-10-09T12:00:00.000Z",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-09T12:00:00.000Z",
  };

  describe("boardApi.getBoards", () => {
    it("requests GET /workspaces/:workspaceId/boards with undefined params by default and maps data", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [mockBoardDto],
        },
      });

      const result = await boardApi.getBoards("ws-uuid-1");

      expect(apiClient.get).toHaveBeenCalledWith("/workspaces/ws-uuid-1/boards", {
        params: undefined,
      });
      expect(result).toHaveLength(1);
      expect(result[0].id).toBe("board-uuid-1");
      expect(result[0].title).toBe("Engineering Kanban");
      expect(result[0].status).toBe("active");
      expect(result[0].openTasksCount).toBeUndefined();
      expect(result[0].completedPercent).toBeUndefined();
    });

    it("serializes includeArchived: true as query parameter string 'true'", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [mockBoardDto, mockArchivedBoardDto],
        },
      });

      const result = await boardApi.getBoards("ws-uuid-1", {
        includeArchived: true,
      });

      expect(apiClient.get).toHaveBeenCalledWith("/workspaces/ws-uuid-1/boards", {
        params: { includeArchived: "true" },
      });
      expect(result).toHaveLength(2);
      expect(result[1].id).toBe("board-uuid-2");
      expect(result[1].status).toBe("archived");
    });

    it("serializes includeArchived: false as query parameter string 'false'", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [mockBoardDto],
        },
      });

      await boardApi.getBoards("ws-uuid-1", {
        includeArchived: false,
      });

      expect(apiClient.get).toHaveBeenCalledWith("/workspaces/ws-uuid-1/boards", {
        params: { includeArchived: "false" },
      });
    });

    it("handles empty board list response gracefully", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [],
        },
      });

      const result = await boardApi.getBoards("ws-uuid-1");
      expect(result).toEqual([]);
    });

    it("re-throws error without falling back to mock data", async () => {
      const apiError = new ApiError("Workspace not found", "NOT_FOUND", 404);
      vi.spyOn(apiClient, "get").mockRejectedValueOnce(apiError);

      await expect(boardApi.getBoards("ws-uuid-not-found")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.getBoard", () => {
    it("requests GET /boards/:id and maps response DTO to Board model", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: mockBoardDto,
        },
      });

      const result = await boardApi.getBoard("board-uuid-1");

      expect(apiClient.get).toHaveBeenCalledWith("/boards/board-uuid-1");
      expect(result.id).toBe("board-uuid-1");
      expect(result.title).toBe("Engineering Kanban");
      expect(result.name).toBe("Engineering Kanban");
      expect(result.status).toBe("active");
      expect(result.description).toBe("Core sprint tracking board");
      expect(result.openTasksCount).toBeUndefined();
      expect(result.completedPercent).toBeUndefined();
    });

    it("re-throws error without falling back to mock data", async () => {
      const apiError = new ApiError("Board not found", "NOT_FOUND", 404);
      vi.spyOn(apiClient, "get").mockRejectedValueOnce(apiError);

      await expect(boardApi.getBoard("non-existent-board")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.getBoardMembers", () => {
    const mockMemberDto = {
      id: "mem-uuid-1",
      boardId: "board-uuid-1",
      userId: "user-uuid-1",
      role: "PM" as const,
      createdAt: "2026-10-09T08:00:00.000Z",
      user: {
        id: "user-uuid-1",
        email: "alice@example.com",
        fullName: "Alice Wonderland",
        avatarUrl: "https://example.com/avatar.png",
      },
    };

    it("requests GET /boards/:id/members and maps response DTOs to BoardMember models", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [mockMemberDto],
        },
      });

      const result = await boardApi.getBoardMembers("board-uuid-1");

      expect(apiClient.get).toHaveBeenCalledWith("/boards/board-uuid-1/members");
      expect(result).toHaveLength(1);
      expect(result[0]).toEqual({
        id: "user-uuid-1",
        name: "Alice Wonderland",
        initials: "AW",
        avatarUrl: "https://example.com/avatar.png",
        role: "PM",
      });
    });

    it("handles empty member list gracefully", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: [],
        },
      });

      const result = await boardApi.getBoardMembers("board-uuid-1");
      expect(result).toEqual([]);
    });

    it("re-throws error without returning fake mock data or empty array on failure", async () => {
      const apiError = new ApiError("Forbidden", "FORBIDDEN", 403);
      vi.spyOn(apiClient, "get").mockRejectedValueOnce(apiError);

      await expect(boardApi.getBoardMembers("board-uuid-1")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi membership mutations", () => {
    it("adds a workspace member to the board and maps the returned member", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            id: "board-membership-1",
            boardId: "board-uuid-1",
            userId: "user-uuid-1",
            role: "MEMBER",
            createdAt: "2026-10-09T08:00:00.000Z",
            user: {
              id: "user-uuid-1",
              email: "alice@example.com",
              fullName: "Alice Wonderland",
              avatarUrl: null,
            },
          },
        },
      });

      const result = await boardApi.addBoardMember("board-uuid-1", { userId: "user-uuid-1" });
      expect(apiClient.post).toHaveBeenCalledWith("/boards/board-uuid-1/members", {
        userId: "user-uuid-1",
      });
      expect(result).toMatchObject({ id: "user-uuid-1", name: "Alice Wonderland", role: "MEMBER" });
    });

    it("removes a member from the board", async () => {
      vi.spyOn(apiClient, "delete").mockResolvedValueOnce({ data: { success: true, data: {} } });
      await boardApi.removeBoardMember("board-uuid-1", "user-uuid-1");
      expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-uuid-1/members/user-uuid-1");
    });

    it("lets the current member leave their Board", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: { success: true, data: {} },
      });

      await boardApi.leaveBoard("board-uuid-1");

      expect(apiClient.post).toHaveBeenCalledWith("/boards/board-uuid-1/leave");
    });
  });

  describe("boardApi.createBoard", () => {
    it("sends POST /workspaces/:workspaceId/boards with sanitized payload and maps created board", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: mockBoardDto,
        },
      });

      const input = {
        workspaceId: "ws-uuid-1",
        title: "Engineering Kanban",
        description: "Core sprint tracking board",
      };

      const result = await boardApi.createBoard(input);

      expect(apiClient.post).toHaveBeenCalledWith("/workspaces/ws-uuid-1/boards", {
        name: "Engineering Kanban",
        description: "Core sprint tracking board",
      });
      expect(result.id).toBe("board-uuid-1");
      expect(result.status).toBe("active");
    });

    it("supports direct workspaceId and payload call signature", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: {
          success: true,
          data: mockBoardDto,
        },
      });

      const result = await boardApi.createBoard("ws-uuid-1", {
        name: "Engineering Kanban",
        description: "Core sprint tracking board",
        coverColor: "#3B82F6",
      });

      expect(apiClient.post).toHaveBeenCalledWith("/workspaces/ws-uuid-1/boards", {
        name: "Engineering Kanban",
        description: "Core sprint tracking board",
        coverColor: "#3B82F6",
      });
      expect(result.id).toBe("board-uuid-1");
    });

    it("re-throws ApiError when board creation fails (e.g. frozen workspace)", async () => {
      const apiError = new ApiError("Workspace is frozen", "WORKSPACE_FROZEN", 403);
      vi.spyOn(apiClient, "post").mockRejectedValueOnce(apiError);

      await expect(
        boardApi.createBoard({
          workspaceId: "ws-frozen",
          title: "New Board",
        })
      ).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.updateBoard", () => {
    it("sends PATCH /boards/:id with update payload and maps updated board", async () => {
      const updatedDto = { ...mockBoardDto, name: "Updated Kanban Board" };
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: updatedDto,
        },
      });

      const result = await boardApi.updateBoard("board-uuid-1", {
        name: "Updated Kanban Board",
      });

      expect(apiClient.patch).toHaveBeenCalledWith("/boards/board-uuid-1", {
        name: "Updated Kanban Board",
      });
      expect(result.title).toBe("Updated Kanban Board");
    });

    it("re-throws ApiError when update fails", async () => {
      const apiError = new ApiError("Forbidden", "FORBIDDEN", 403);
      vi.spyOn(apiClient, "patch").mockRejectedValueOnce(apiError);

      await expect(
        boardApi.updateBoard("board-uuid-1", { name: "Forbidden Name" })
      ).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.archiveBoard", () => {
    it("sends PATCH /boards/:id/archive without body", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: {},
        },
      });

      await boardApi.archiveBoard("board-uuid-1");

      expect(apiClient.patch).toHaveBeenCalledWith("/boards/board-uuid-1/archive");
    });

    it("re-throws ApiError when archive fails", async () => {
      const apiError = new ApiError("Forbidden", "FORBIDDEN", 403);
      vi.spyOn(apiClient, "patch").mockRejectedValueOnce(apiError);

      await expect(boardApi.archiveBoard("board-uuid-1")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.restoreBoard", () => {
    it("sends PATCH /boards/:id/unarchive (specifically /unarchive, NOT /restore)", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: {},
        },
      });

      await boardApi.restoreBoard("board-uuid-2");

      expect(apiClient.patch).toHaveBeenCalledWith("/boards/board-uuid-2/unarchive");
    });

    it("re-throws ApiError when restore fails", async () => {
      const apiError = new ApiError("Workspace is frozen", "WORKSPACE_FROZEN", 403);
      vi.spyOn(apiClient, "patch").mockRejectedValueOnce(apiError);

      await expect(boardApi.restoreBoard("board-uuid-2")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.deleteBoard", () => {
    it("sends DELETE /boards/:id with confirmationName in config.data", async () => {
      vi.spyOn(apiClient, "delete").mockResolvedValueOnce({
        data: {
          success: true,
          data: {},
        },
      });

      await boardApi.deleteBoard("board-uuid-2", "Legacy Migration");

      expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-uuid-2", {
        data: { confirmationName: "Legacy Migration" },
      });
    });

    it("supports object payload confirmationName parameter", async () => {
      vi.spyOn(apiClient, "delete").mockResolvedValueOnce({
        data: {
          success: true,
          data: {},
        },
      });

      await boardApi.deleteBoard("board-uuid-2", {
        confirmationName: "Legacy Migration",
      });

      expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-uuid-2", {
        data: { confirmationName: "Legacy Migration" },
      });
    });

    it("re-throws ApiError when deletion fails (e.g. non-archived conflict)", async () => {
      const apiError = new ApiError(
        "Only archived boards can be permanently deleted",
        "CONFLICT",
        409
      );
      vi.spyOn(apiClient, "delete").mockRejectedValueOnce(apiError);

      await expect(boardApi.deleteBoard("board-uuid-1", "Engineering Kanban")).rejects.toThrow(
        apiError
      );
    });
  });

  describe("boardApi.assignBoardPm", () => {
    it("sends PATCH /boards/:id/pm with pmId payload", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: {},
        },
      });

      await boardApi.assignBoardPm("board-uuid-1", "user-pm-123");

      expect(apiClient.patch).toHaveBeenCalledWith("/boards/board-uuid-1/pm", {
        pmId: "user-pm-123",
      });
    });

    it("re-throws ApiError when assigning PM fails (e.g. not workspace owner)", async () => {
      const apiError = new ApiError("Forbidden", "FORBIDDEN", 403);
      vi.spyOn(apiClient, "patch").mockRejectedValueOnce(apiError);

      await expect(boardApi.assignBoardPm("board-uuid-1", "user-pm-123")).rejects.toThrow(apiError);
    });
  });

  describe("boardApi.getBoardDashboard", () => {
    it("requests the dashboard endpoint and maps canonical response fields", async () => {
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            totalCards: 12,
            todoCards: 4,
            inProgressCards: 5,
            completedCards: 3,
            overdueCards: 2,
            completionRate: 25,
            todo: 4,
            inProgress: 5,
            done: 3,
            overdue: 2,
            completionPercent: 25,
          },
        },
      });

      await expect(boardApi.getBoardDashboard("board-uuid-1")).resolves.toEqual({
        totalCards: 12,
        todoCards: 4,
        inProgressCards: 5,
        completedCards: 3,
        overdueCards: 2,
        completionRate: 25,
      });
      expect(apiClient.get).toHaveBeenCalledWith("/boards/board-uuid-1/dashboard");
    });
  });

  describe("boardApi.updateBoardMember", () => {
    it("sends PATCH /boards/:boardId/members/:userId with normalized payload and maps response", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            id: "mem-1",
            boardId: "board-uuid-1",
            userId: "user-1",
            role: "MEMBER",
            specialty: "Frontend Engineering",
            skills: ["React", "TypeScript"],
            maxActiveCards: 6,
            githubUsername: "phangiadat",
            createdAt: "2026-10-09T08:00:00.000Z",
            user: {
              id: "user-1",
              email: "dat@example.com",
              fullName: "Dat Phan",
              avatarUrl: null,
            },
          },
        },
      });

      const result = await boardApi.updateBoardMember("board-uuid-1", "user-1", {
        specialty: "  Frontend Engineering  ",
        skills: ["  React ", "TypeScript", "react"],
        maxActiveCards: 6,
        githubUsername: "  @phangiadat  ",
      });

      expect(apiClient.patch).toHaveBeenCalledWith(
        "/boards/board-uuid-1/members/user-1",
        {
          specialty: "Frontend Engineering",
          skills: ["React", "TypeScript"],
          maxActiveCards: 6,
          githubUsername: "phangiadat",
        }
      );
      expect(result.specialty).toBe("Frontend Engineering");
      expect(result.skills).toEqual(["React", "TypeScript"]);
      expect(result.maxActiveCards).toBe(6);
      expect(result.githubUsername).toBe("phangiadat");
    });

    it("normalizes empty specialty and githubUsername strings to null", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: {
            id: "mem-1",
            boardId: "board-uuid-1",
            userId: "user-1",
            role: "MEMBER",
            specialty: null,
            skills: [],
            maxActiveCards: 5,
            githubUsername: null,
            createdAt: "2026-10-09T08:00:00.000Z",
            user: {
              id: "user-1",
              email: "dat@example.com",
              fullName: "Dat Phan",
              avatarUrl: null,
            },
          },
        },
      });

      await boardApi.updateBoardMember("board-uuid-1", "user-1", {
        specialty: "   ",
        githubUsername: " @ ",
        skills: [],
      });

      expect(apiClient.patch).toHaveBeenCalledWith(
        "/boards/board-uuid-1/members/user-1",
        {
          specialty: null,
          githubUsername: null,
          skills: [],
        }
      );
    });
  });

  describe("boardApi media & background", () => {
    const mediaPayload = {
      id: "board-uuid-1",
      coverUrl: "/api/v1/boards/board-uuid-1/cover/cover-key.png",
      coverStorageKey: "cover-key.png",
      backgroundUrl: "/api/v1/boards/board-uuid-1/background/bg-key.webp",
      backgroundStorageKey: "bg-key.webp",
      backgroundPreset: "coast" as const,
    };

    it("uploads board cover via multipart/form-data with field 'file'", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: { success: true, data: mediaPayload },
      });

      const file = new File(["png"], "cover.png", { type: "image/png" });
      const result = await boardApi.uploadBoardCover("board-uuid-1", file);

      expect(apiClient.post).toHaveBeenCalledWith(
        "/boards/board-uuid-1/cover",
        expect.any(FormData),
        { timeout: 120_000, headers: { "Content-Type": "multipart/form-data" } }
      );
      const sentFormData = vi.mocked(apiClient.post).mock.calls[0]![1] as FormData;
      expect(sentFormData.get("file")).toBe(file);
      expect(result).toEqual(mediaPayload);
    });

    it("deletes board cover", async () => {
      vi.spyOn(apiClient, "delete").mockResolvedValueOnce({
        data: { success: true, data: { ...mediaPayload, coverUrl: null, coverStorageKey: null } },
      });

      const result = await boardApi.deleteBoardCover("board-uuid-1");
      expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-uuid-1/cover");
      expect(result.coverUrl).toBeNull();
    });

    it("uploads and deletes board background", async () => {
      vi.spyOn(apiClient, "post").mockResolvedValueOnce({
        data: { success: true, data: mediaPayload },
      });
      const file = new File(["webp"], "bg.webp", { type: "image/webp" });
      const uploaded = await boardApi.uploadBoardBackground("board-uuid-1", file);
      expect(apiClient.post).toHaveBeenCalledWith(
        "/boards/board-uuid-1/background",
        expect.any(FormData),
        { timeout: 120_000, headers: { "Content-Type": "multipart/form-data" } }
      );
      const sentFormData = vi.mocked(apiClient.post).mock.calls[0]![1] as FormData;
      expect(sentFormData.get("file")).toBe(file);
      expect(uploaded.backgroundUrl).toBe(mediaPayload.backgroundUrl);

      vi.spyOn(apiClient, "delete").mockResolvedValueOnce({
        data: {
          success: true,
          data: { ...mediaPayload, backgroundUrl: null, backgroundStorageKey: null },
        },
      });
      const deleted = await boardApi.deleteBoardBackground("board-uuid-1");
      expect(apiClient.delete).toHaveBeenCalledWith("/boards/board-uuid-1/background");
      expect(deleted.backgroundUrl).toBeNull();
    });

    it("sends backgroundPreset and backgroundUrl on updateBoard", async () => {
      vi.spyOn(apiClient, "patch").mockResolvedValueOnce({
        data: {
          success: true,
          data: { ...mockBoardDto, backgroundPreset: "dusk", backgroundUrl: null },
        },
      });

      const result = await boardApi.updateBoard("board-uuid-1", {
        backgroundPreset: "dusk",
        backgroundUrl: null,
      });

      expect(apiClient.patch).toHaveBeenCalledWith("/boards/board-uuid-1", {
        backgroundPreset: "dusk",
        backgroundUrl: null,
      });
      expect(result.backgroundPreset).toBe("dusk");
      expect(result.backgroundUrl).toBeNull();
    });

    it("fetches authenticated board media blob with /api/v1 stripped", async () => {
      const mockBlob = new Blob(["img"], { type: "image/png" });
      vi.spyOn(apiClient, "get").mockResolvedValueOnce({ data: mockBlob });

      const result = await boardApi.fetchBoardMediaBlob("/api/v1/boards/board-uuid-1/cover/k.png");

      expect(apiClient.get).toHaveBeenCalledWith("/boards/board-uuid-1/cover/k.png", {
        responseType: "blob",
      });
      expect(result).toBe(mockBlob);
    });
  });
});
