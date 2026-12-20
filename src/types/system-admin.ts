export type AdminUserStatus = "ACTIVE" | "LOCKED";
export type AdminSystemRole = "USER" | "SYSTEM_ADMIN";
export type AdminWorkspaceFilterStatus = "ACTIVE" | "FROZEN" | "ARCHIVED";

export interface AiKillSwitchStatus {
  isAiDisabled: boolean;
  maintenanceMessage: string | null;
  updatedBy: string | null;
  updatedAt: string;
}

export interface SetAiKillSwitchRequest {
  isAiDisabled: boolean;
  maintenanceMessage?: string | null;
}

export interface AdminUserItem {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  systemRole: AdminSystemRole | string;
  status: AdminUserStatus;
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserListParams {
  q?: string;
  status?: AdminUserStatus;
  page?: number;
  limit?: number;
}

export interface AdminUserListResponse {
  items: AdminUserItem[];
  total: number;
  page: number;
  limit: number;
}

export interface UpdateAdminUserStatusRequest {
  status: AdminUserStatus;
}

export interface UpdateAdminUserStatusResponse {
  id: string;
  email: string;
  fullName: string;
  avatarUrl: string | null;
  systemRole: AdminSystemRole | string;
  status: AdminUserStatus;
  updatedAt: string;
}

export interface AdminWorkspaceItem {
  id: string;
  name: string;
  description: string | null;
  domainCategory: string | null;
  isFrozen: boolean;
  archivedAt: string | null;
  memberCount: number;
  boardCount: number;
  createdAt: string;
  updatedAt: string;
}

export interface AdminWorkspaceListParams {
  q?: string;
  status?: AdminWorkspaceFilterStatus;
  page?: number;
  limit?: number;
}

export interface AdminWorkspaceListResponse {
  items: AdminWorkspaceItem[];
  total: number;
  page: number;
  limit: number;
}

export interface UpdateWorkspaceFreezeRequest {
  isFrozen: boolean;
}

export interface UpdateWorkspaceFreezeResponse {
  id: string;
  name: string;
  isFrozen: boolean;
  archivedAt: string | null;
  updatedAt: string;
}
