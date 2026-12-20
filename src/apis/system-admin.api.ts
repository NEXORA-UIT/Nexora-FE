import { apiClient } from "./client";
import type {
  AdminUserListParams,
  AdminUserListResponse,
  AdminWorkspaceListParams,
  AdminWorkspaceListResponse,
  AiKillSwitchStatus,
  AiUsageSummaryResponse,
  ApiSuccessResponse,
  ApproveIncidentBypassRequest,
  PanicRevokeTokensResponse,
  SecurityIncidentItem,
  SecurityIncidentListParams,
  SecurityIncidentListResponse,
  SecurityOverviewResponse,
  SetAiKillSwitchRequest,
  SystemAuditLogListParams,
  SystemAuditLogListResponse,
  UpdateAdminUserStatusRequest,
  UpdateAdminUserStatusResponse,
  UpdateWorkspaceFreezeRequest,
  UpdateWorkspaceFreezeResponse,
} from "@/types";

export const systemAdminApi = {
  async getAiKillSwitch(): Promise<AiKillSwitchStatus> {
    const response = await apiClient.get<ApiSuccessResponse<AiKillSwitchStatus>>(
      "/system-admin/ai/kill-switch"
    );
    return response.data.data;
  },

  async setAiKillSwitch(payload: SetAiKillSwitchRequest): Promise<AiKillSwitchStatus> {
    const response = await apiClient.post<ApiSuccessResponse<AiKillSwitchStatus>>(
      "/system-admin/ai/kill-switch",
      payload
    );
    return response.data.data;
  },

  async listUsers(params: AdminUserListParams = {}): Promise<AdminUserListResponse> {
    const query: Record<string, string | number> = {};
    if (params.q && params.q.trim().length > 0) {
      query.q = params.q.trim();
    }
    if (params.status) {
      query.status = params.status;
    }
    if (params.page !== undefined) {
      query.page = params.page;
    }
    if (params.limit !== undefined) {
      query.limit = params.limit;
    }

    const response = await apiClient.get<ApiSuccessResponse<AdminUserListResponse>>(
      "/system-admin/users",
      { params: query }
    );
    return response.data.data;
  },

  async updateUserStatus(
    userId: string,
    payload: UpdateAdminUserStatusRequest
  ): Promise<UpdateAdminUserStatusResponse> {
    const response = await apiClient.patch<
      ApiSuccessResponse<UpdateAdminUserStatusResponse>
    >(`/system-admin/users/${userId}/status`, payload);
    return response.data.data;
  },

  async listWorkspaces(
    params: AdminWorkspaceListParams = {}
  ): Promise<AdminWorkspaceListResponse> {
    const query: Record<string, string | number> = {};
    if (params.q && params.q.trim().length > 0) {
      query.q = params.q.trim();
    }
    if (params.status) {
      query.status = params.status;
    }
    if (params.page !== undefined) {
      query.page = params.page;
    }
    if (params.limit !== undefined) {
      query.limit = params.limit;
    }

    const response = await apiClient.get<
      ApiSuccessResponse<AdminWorkspaceListResponse>
    >("/system-admin/workspaces", { params: query });
    return response.data.data;
  },

  async updateWorkspaceFreeze(
    workspaceId: string,
    payload: UpdateWorkspaceFreezeRequest
  ): Promise<UpdateWorkspaceFreezeResponse> {
    const response = await apiClient.patch<
      ApiSuccessResponse<UpdateWorkspaceFreezeResponse>
    >(`/system-admin/workspaces/${workspaceId}/freeze`, payload);
    return response.data.data;
  },

  async getSecurityOverview(): Promise<SecurityOverviewResponse> {
    const response = await apiClient.get<
      ApiSuccessResponse<SecurityOverviewResponse>
    >("/system-admin/security/overview");
    return response.data.data;
  },

  async panicRevokeTokens(
    confirm: "REVOKE_ALL" = "REVOKE_ALL"
  ): Promise<PanicRevokeTokensResponse> {
    const response = await apiClient.post<
      ApiSuccessResponse<PanicRevokeTokensResponse>
    >("/system-admin/security/panic-revoke", { confirm });
    return response.data.data;
  },

  async listSecurityIncidents(
    params: SecurityIncidentListParams = {}
  ): Promise<SecurityIncidentListResponse> {
    const query: Record<string, string | number | boolean> = {};
    if (params.page !== undefined) query.page = params.page;
    if (params.limit !== undefined) query.limit = params.limit;
    if (params.incidentType) query.incidentType = params.incidentType;
    if (params.severity) query.severity = params.severity;
    if (params.includeSynthetic !== undefined) {
      query.includeSynthetic = params.includeSynthetic;
    }

    const response = await apiClient.get<
      ApiSuccessResponse<SecurityIncidentListResponse>
    >("/system-admin/security/incidents", { params: query });
    return response.data.data;
  },

  async approveIncidentBypass(
    incidentId: string,
    body?: ApproveIncidentBypassRequest
  ): Promise<SecurityIncidentItem> {
    const response = await apiClient.post<
      ApiSuccessResponse<SecurityIncidentItem>
    >(`/system-admin/security/incidents/${incidentId}/approve-bypass`, body ?? {});
    return response.data.data;
  },

  async revokeIncidentBypass(
    incidentId: string
  ): Promise<SecurityIncidentItem> {
    const response = await apiClient.post<
      ApiSuccessResponse<SecurityIncidentItem>
    >(`/system-admin/security/incidents/${incidentId}/revoke-bypass`);
    return response.data.data;
  },

  async getAiUsageSummary(): Promise<AiUsageSummaryResponse> {
    const response = await apiClient.get<
      ApiSuccessResponse<AiUsageSummaryResponse>
    >("/system-admin/ai-usage/summary");
    return response.data.data;
  },

  async listAuditLogs(
    params: SystemAuditLogListParams = {}
  ): Promise<SystemAuditLogListResponse> {
    const query: Record<string, string | number> = {};
    if (params.page !== undefined) query.page = params.page;
    if (params.limit !== undefined) query.limit = params.limit;
    if (params.action && params.action.trim().length > 0) {
      query.action = params.action.trim();
    }
    if (params.actorId && params.actorId.trim().length > 0) {
      query.actorId = params.actorId.trim();
    }
    if (params.q && params.q.trim().length > 0) {
      query.q = params.q.trim();
    }

    const response = await apiClient.get<
      ApiSuccessResponse<SystemAuditLogListResponse>
    >("/system-admin/audit-logs", { params: query });
    return response.data.data;
  },
};
