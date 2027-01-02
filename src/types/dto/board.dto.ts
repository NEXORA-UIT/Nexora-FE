import type { BoardBackgroundPreset, FunctionalRole } from "@/types/board";

export type BackendBoardStatus = "ACTIVE" | "ARCHIVED";

export interface BoardDto {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  coverColor: string | null;
  coverUrl: string | null;
  backgroundUrl?: string | null;
  backgroundPreset?: BoardBackgroundPreset | null;
  status: BackendBoardStatus;
  pmId: string | null;
  archivedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface BoardMediaPayload {
  id: string;
  coverUrl: string | null;
  coverStorageKey: string | null;
  backgroundUrl: string | null;
  backgroundStorageKey: string | null;
  backgroundPreset: BoardBackgroundPreset | null;
}

export interface BoardMemberDto {
  id: string;
  boardId: string;
  userId: string;
  role: "PM" | "MEMBER";
  functionalRole?: FunctionalRole | null;
  appointedBy?: string | null;
  specialty?: string | null;
  skills?: string[] | null;
  maxActiveCards?: number | null;
  githubUsername?: string | null;
  createdAt: string;
  user: {
    id: string;
    email: string;
    fullName: string;
    avatarUrl?: string | null;
  };
}

export interface UpdateBoardMemberRequest {
  functionalRole?: FunctionalRole | null;
  specialty?: string | null;
  skills?: string[];
  maxActiveCards?: number;
  githubUsername?: string | null;
}

export interface ListBoardsQuery {
  includeArchived?: boolean;
}

export interface CreateBoardRequest {
  templateColumns?: import("../board").CreateBoardInput["templateColumns"];
  name: string;
  description?: string | null;
  coverColor?: string | null;
  coverUrl?: string | null;
  backgroundUrl?: string | null;
  backgroundPreset?: BoardBackgroundPreset | null;
  pmId?: string;
}

export interface UpdateBoardRequest {
  name?: string;
  description?: string | null;
  coverColor?: string | null;
  coverUrl?: string | null;
  backgroundUrl?: string | null;
  backgroundPreset?: BoardBackgroundPreset | null;
}

export interface ConfirmDeleteBoardRequest {
  confirmationName: string;
}

export interface AssignBoardPmRequest {
  pmId: string;
}

export interface AddBoardMemberRequest {
  userId: string;
}
