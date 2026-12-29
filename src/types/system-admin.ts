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

export interface PromptFirewallMetrics {
  totalScans?: number;
  blockedInjections?: number;
  redactedSecrets?: number;
  canaryAlerts?: number;
  [key: string]: unknown;
}

export interface SecurityOverviewResponse {
  firewall: {
    configured: boolean;
    reachable: boolean;
    metrics: PromptFirewallMetrics | null;
  };
  vault: {
    provider: "infisical" | "local-aes-256-gcm";
    healthy: boolean;
    configured: boolean;
  };
  gateway: {
    litellmConfigured: boolean;
    promptFirewallConfigured: boolean;
  };
  tokens: {
    activeGithubConnections: number;
    activeOAuthAccounts: number;
  };
}

export interface PanicRevokeTokensResponse {
  revokedGithubTokens: number;
  revokedOAuthTokens: number;
  revokedAt: string;
}

export type SecurityIncidentType =
  | "PROMPT_INJECTION"
  | "OUTPUT_DLP"
  | "CANARY_LEAK"
  | "PANIC_REVOKE";

export type SecurityIncidentSeverity = "MEDIUM" | "HIGH" | "CRITICAL";

export interface SecurityIncidentItem {
  id: string;
  userId: string | null;
  user: {
    id: string;
    email: string;
    fullName: string;
    status: AdminUserStatus;
  } | null;
  workspaceId: string | null;
  boardId: string | null;
  incidentType: SecurityIncidentType | string;
  severity: SecurityIncidentSeverity | string;
  actionTaken: string;
  summary: string;
  isSynthetic: boolean;
  promptHash?: string | null;
  bypassApprovedAt?: string | null;
  bypassExpiresAt?: string | null;
  bypassApprovedBy?: string | null;
  createdAt: string;
}

export interface ApproveIncidentBypassRequest {
  ttlMinutes?: number;
  note?: string;
}

export interface SecurityIncidentListParams {
  page?: number;
  limit?: number;
  incidentType?: string;
  severity?: string;
  includeSynthetic?: boolean;
}

export interface SecurityIncidentListResponse {
  items: SecurityIncidentItem[];
  total: number;
  page: number;
  limit: number;
}

export interface AiUsageWindowSummary {
  totalPromptTokens: number;
  totalCompletionTokens: number;
  totalEstimatedCostUsd: number;
  requestCount: number;
  estimatedRequestCount?: number;
  byProvider: Array<{
    provider: string;
    promptTokens: number;
    completionTokens: number;
    estimatedCostUsd: number;
    requestCount: number;
  }>;
}

export interface AiUsageSummaryResponse {
  last24h: AiUsageWindowSummary;
  last7d: AiUsageWindowSummary;
}

export interface SystemAuditLogActor {
  id: string;
  email: string;
  fullName: string;
}

export interface SystemAuditLogItem {
  id: string;
  actorId?: string | null;
  actor?: SystemAuditLogActor | string | null;
  action: string;
  targetType?: string | null;
  targetId?: string | null;
  target?: string | null;
  details?: Record<string, unknown> | string | null;
  metadata?: Record<string, unknown> | null;
  ipAddress?: string | null;
  createdAt: string;
}

export interface SystemAuditLogListParams {
  page?: number;
  limit?: number;
  action?: string;
  actorId?: string;
  q?: string;
}

export interface SystemAuditLogListResponse {
  items: SystemAuditLogItem[];
  total: number;
  page: number;
  limit: number;
}
