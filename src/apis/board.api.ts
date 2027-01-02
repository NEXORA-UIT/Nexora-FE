import { apiClient } from "@/apis/client";
import {
  mapBoardDtoToBoard,
  mapBoardDtosToBoards,
  mapBoardMemberDtoToBoardMember,
  mapBoardDashboardDtoToBoardDashboard,
} from "@/mappers/board.mapper";
import { normalizeSkills } from "@/constants/domain-specialties";
import { stripApiV1Prefix } from "@/utils/board-media";
import type {
  Board,
  BoardDto,
  BoardMediaPayload,
  BoardMember,
  BoardMemberDto,
  CreateBoardInput,
  CreateBoardRequest,
  UpdateBoardRequest,
  UpdateBoardMemberRequest,
  ConfirmDeleteBoardRequest,
  AssignBoardPmRequest,
  BoardDashboard,
  BoardDashboardDto,
  ListBoardsQuery,
  ApiSuccessResponse,
  AddBoardMemberRequest,
} from "@/types";

export const boardApi = {
  /**
   * Retrieves all boards in a given workspace
   * GET /api/v1/workspaces/:workspaceId/boards
   */
  async getBoards(workspaceId: string, options?: ListBoardsQuery): Promise<Board[]> {
    const params: Record<string, string> = {};
    if (options?.includeArchived !== undefined) {
      params.includeArchived = options.includeArchived ? "true" : "false";
    }

    const response = await apiClient.get<ApiSuccessResponse<BoardDto[]>>(
      `/workspaces/${workspaceId}/boards`,
      {
        params: Object.keys(params).length > 0 ? params : undefined,
      }
    );

    return mapBoardDtosToBoards(response.data.data || []);
  },

  /**
   * Retrieves board metadata by ID
   * GET /api/v1/boards/:id
   */
  async getBoard(boardId: string): Promise<Board> {
    const response = await apiClient.get<ApiSuccessResponse<BoardDto>>(`/boards/${boardId}`);

    return mapBoardDtoToBoard(response.data.data);
  },

  /**
   * Retrieves all members of a board
   * GET /api/v1/boards/:id/members
   */
  async getBoardMembers(boardId: string): Promise<BoardMember[]> {
    const response = await apiClient.get<ApiSuccessResponse<BoardMemberDto[]>>(
      `/boards/${boardId}/members`
    );

    return (response.data.data || []).map(mapBoardMemberDtoToBoardMember);
  },

  async addBoardMember(boardId: string, payload: AddBoardMemberRequest): Promise<BoardMember> {
    const response = await apiClient.post<ApiSuccessResponse<BoardMemberDto>>(
      `/boards/${boardId}/members`,
      payload
    );
    return mapBoardMemberDtoToBoardMember(response.data.data);
  },

  /**
   * Updates board member specialty, skills, workload cap, or GitHub username (Owner/PM only)
   * PATCH /api/v1/boards/:boardId/members/:userId
   */
  async updateBoardMember(
    boardId: string,
    userId: string,
    payload: UpdateBoardMemberRequest
  ): Promise<BoardMember> {
    const body: UpdateBoardMemberRequest = {};
    if (payload.functionalRole !== undefined) {
      body.functionalRole = payload.functionalRole;
    }
    if (payload.specialty !== undefined) {
      const trimmed = payload.specialty?.trim() ?? "";
      body.specialty = trimmed || null;
    }
    if (payload.skills !== undefined) {
      body.skills = normalizeSkills(payload.skills);
    }
    if (payload.maxActiveCards !== undefined) {
      body.maxActiveCards = payload.maxActiveCards;
    }
    if (payload.githubUsername !== undefined) {
      const stripped = (payload.githubUsername ?? "").trim().replace(/^@+/, "").trim();
      body.githubUsername = stripped || null;
    }

    const response = await apiClient.patch<ApiSuccessResponse<BoardMemberDto>>(
      `/boards/${boardId}/members/${userId}`,
      body
    );
    return mapBoardMemberDtoToBoardMember(response.data.data);
  },

  async removeBoardMember(boardId: string, userId: string): Promise<void> {
    await apiClient.delete<ApiSuccessResponse<Record<string, never>>>(
      `/boards/${boardId}/members/${userId}`
    );
  },

  async leaveBoard(boardId: string): Promise<void> {
    await apiClient.post<ApiSuccessResponse<Record<string, never>>>(`/boards/${boardId}/leave`);
  },

  /**
   * Creates a new board in a given workspace (Workspace Owner only)
   * POST /api/v1/workspaces/:workspaceId/boards
   */
  async createBoard(
    workspaceIdOrInput: string | CreateBoardInput,
    payload?: CreateBoardRequest
  ): Promise<Board> {
    let workspaceId: string;
    let rawBody: CreateBoardRequest;

    if (typeof workspaceIdOrInput === "string") {
      if (!payload) {
        throw new Error("Board creation payload is required when specifying workspaceId.");
      }
      workspaceId = workspaceIdOrInput;
      rawBody = payload;
    } else {
      workspaceId = workspaceIdOrInput.workspaceId;
      rawBody = {
        name: (workspaceIdOrInput.name || workspaceIdOrInput.title || "").trim(),
      };
      rawBody.templateColumns = workspaceIdOrInput.templateColumns;
      if (workspaceIdOrInput.description !== undefined) {
        rawBody.description = workspaceIdOrInput.description?.trim() || null;
      }
      if (workspaceIdOrInput.coverColor !== undefined) {
        rawBody.coverColor = workspaceIdOrInput.coverColor;
      }
    }

    const trimmedName = (rawBody?.name || "").trim();
    if (!trimmedName) {
      throw new Error("Board name is required and cannot be empty.");
    }

    const cleanBody: CreateBoardRequest = {
      name: trimmedName,
    };
    if (rawBody.templateColumns !== undefined) cleanBody.templateColumns = rawBody.templateColumns;
    if (rawBody.description !== undefined) {
      cleanBody.description = rawBody.description?.trim() || null;
    }
    if (rawBody.coverColor !== undefined && rawBody.coverColor !== "") {
      cleanBody.coverColor = rawBody.coverColor;
    }
    if (rawBody.coverUrl !== undefined && rawBody.coverUrl !== "") {
      cleanBody.coverUrl = rawBody.coverUrl;
    }
    if (rawBody.backgroundUrl !== undefined && rawBody.backgroundUrl !== "") {
      cleanBody.backgroundUrl = rawBody.backgroundUrl;
    }
    if (rawBody.backgroundPreset !== undefined) {
      cleanBody.backgroundPreset = rawBody.backgroundPreset;
    }
    if (rawBody.pmId !== undefined && rawBody.pmId !== "") {
      cleanBody.pmId = rawBody.pmId;
    }

    const response = await apiClient.post<ApiSuccessResponse<BoardDto>>(
      `/workspaces/${workspaceId}/boards`,
      cleanBody
    );

    return mapBoardDtoToBoard(response.data.data);
  },

  /**
   * Updates board metadata (Workspace Owner or Board PM only)
   * PATCH /api/v1/boards/:id
   */
  async updateBoard(boardId: string, data: UpdateBoardRequest): Promise<Board> {
    const cleanBody: UpdateBoardRequest = {};
    if (data.name !== undefined) {
      cleanBody.name = data.name.trim();
    }
    if (data.description !== undefined) {
      cleanBody.description = data.description?.trim() || null;
    }
    if (data.coverColor !== undefined) {
      cleanBody.coverColor = data.coverColor;
    }
    if (data.coverUrl !== undefined) {
      cleanBody.coverUrl = data.coverUrl;
    }
    if (data.backgroundUrl !== undefined) {
      cleanBody.backgroundUrl = data.backgroundUrl;
    }
    if (data.backgroundPreset !== undefined) {
      cleanBody.backgroundPreset = data.backgroundPreset;
    }

    const response = await apiClient.patch<ApiSuccessResponse<BoardDto>>(
      `/boards/${boardId}`,
      cleanBody
    );

    return mapBoardDtoToBoard(response.data.data);
  },

  /**
   * Uploads or replaces a board cover image (<= 10 MB, PNG/JPEG/WEBP)
   * POST /api/v1/boards/:boardId/cover
   */
  async uploadBoardCover(boardId: string, file: File): Promise<BoardMediaPayload> {
    const formData = new FormData();
    formData.append("file", file);

    const response = await apiClient.post<ApiSuccessResponse<BoardMediaPayload>>(
      `/boards/${boardId}/cover`,
      formData,
      {
        timeout: 120_000,
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );

    return response.data.data;
  },

  /**
   * Removes the board cover image
   * DELETE /api/v1/boards/:boardId/cover
   */
  async deleteBoardCover(boardId: string): Promise<BoardMediaPayload> {
    const response = await apiClient.delete<ApiSuccessResponse<BoardMediaPayload>>(
      `/boards/${boardId}/cover`
    );

    return response.data.data;
  },

  /**
   * Uploads or replaces a board canvas background image (<= 10 MB, PNG/JPEG/WEBP)
   * POST /api/v1/boards/:boardId/background
   */
  async uploadBoardBackground(boardId: string, file: File): Promise<BoardMediaPayload> {
    const formData = new FormData();
    formData.append("file", file);

    const response = await apiClient.post<ApiSuccessResponse<BoardMediaPayload>>(
      `/boards/${boardId}/background`,
      formData,
      {
        timeout: 120_000,
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );

    return response.data.data;
  },

  /**
   * Removes the custom board canvas background image
   * DELETE /api/v1/boards/:boardId/background
   */
  async deleteBoardBackground(boardId: string): Promise<BoardMediaPayload> {
    const response = await apiClient.delete<ApiSuccessResponse<BoardMediaPayload>>(
      `/boards/${boardId}/background`
    );

    return response.data.data;
  },

  /**
   * Fetches an authenticated board media binary (cover/background) as a Blob.
   * Strips leading `/api/v1` so `apiClient` does not double-prefix.
   */
  async fetchBoardMediaBlob(mediaUrl: string, signal?: AbortSignal): Promise<Blob> {
    const path = stripApiV1Prefix(mediaUrl);
    const response = await apiClient.get<Blob>(path, {
      responseType: "blob",
      signal,
    });
    return response.data;
  },

  /**
   * Archives an active board (Workspace Owner or Board PM only)
   * PATCH /api/v1/boards/:id/archive
   */
  async archiveBoard(boardId: string): Promise<void> {
    await apiClient.patch<ApiSuccessResponse<Record<string, never>>>(`/boards/${boardId}/archive`);
  },

  /**
   * Restores an archived board to active status (Workspace Owner or Board PM only)
   * PATCH /api/v1/boards/:id/unarchive
   */
  async restoreBoard(boardId: string): Promise<void> {
    await apiClient.patch<ApiSuccessResponse<Record<string, never>>>(
      `/boards/${boardId}/unarchive`
    );
  },

  /**
   * Permanently deletes an archived board (Workspace Owner only)
   * DELETE /api/v1/boards/:id
   */
  async deleteBoard(
    boardId: string,
    confirmation: string | ConfirmDeleteBoardRequest
  ): Promise<void> {
    const body: ConfirmDeleteBoardRequest =
      typeof confirmation === "string" ? { confirmationName: confirmation } : confirmation;

    await apiClient.delete<ApiSuccessResponse<Record<string, never>>>(`/boards/${boardId}`, {
      data: body,
    });
  },

  /**
   * Assigns or changes Project Manager (PM) for a board (Workspace Owner only)
   * PATCH /api/v1/boards/:id/pm
   */
  async assignBoardPm(boardId: string, payload: string | AssignBoardPmRequest): Promise<void> {
    const body: AssignBoardPmRequest = typeof payload === "string" ? { pmId: payload } : payload;

    await apiClient.patch<ApiSuccessResponse<Record<string, never>>>(`/boards/${boardId}/pm`, body);
  },

  /**
   * Retrieves aggregated statistical metrics of a project board
   * GET /api/v1/boards/:id/dashboard
   */
  async getBoardDashboard(boardId: string): Promise<BoardDashboard> {
    const response = await apiClient.get<ApiSuccessResponse<BoardDashboardDto>>(
      `/boards/${boardId}/dashboard`
    );

    return mapBoardDashboardDtoToBoardDashboard(response.data.data);
  },
};
