import { apiClient } from "./client";
import type { ApiSuccessResponse } from "@/types";

export type LlmProvider = "deepseek" | "gemini" | "openai";

export interface WorkspaceLlmConfig {
  workspaceId: string;
  provider: LlmProvider;
  fallbackProvider: LlmProvider | null;
  modelName: string | null;
  fallbackModelName: string | null;
  maskedApiKey: string;
  keyLast4: string;
  maskedFallbackApiKey?: string | null;
  fallbackKeyLast4?: string | null;
  keyVersion: number;
  isEnabled: boolean;
  lastTestedAt: string | null;
  lastTestStatus: string | null;
  updatedBy: string;
  updatedAt: string;
}

export interface UpsertWorkspaceLlmConfigRequest {
  provider: LlmProvider;
  fallbackProvider?: LlmProvider | null;
  modelName?: string | null;
  fallbackModelName?: string | null;
  apiKey?: string;
  fallbackApiKey?: string | null;
  isEnabled?: boolean;
}

export interface TestWorkspaceLlmKeyResponse {
  provider: LlmProvider;
  target?: "primary" | "fallback";
  endpoint: string;
  ok: boolean;
  statusCode: number | null;
  latencyMs: number;
  message: string;
  testedAt: string;
}

export const workspaceLlmApi = {
  async getConfig(workspaceId: string): Promise<WorkspaceLlmConfig | null> {
    const response = await apiClient.get<ApiSuccessResponse<WorkspaceLlmConfig | null>>(
      `/workspaces/${workspaceId}/llm-config`
    );
    return response.data.data;
  },

  async saveConfig(
    workspaceId: string,
    payload: UpsertWorkspaceLlmConfigRequest
  ): Promise<WorkspaceLlmConfig> {
    const response = await apiClient.put<ApiSuccessResponse<WorkspaceLlmConfig>>(
      `/workspaces/${workspaceId}/llm-config`,
      payload
    );
    return response.data.data;
  },

  async deleteConfig(workspaceId: string): Promise<void> {
    await apiClient.delete(`/workspaces/${workspaceId}/llm-config`);
  },

  async testKey(
    workspaceId: string,
    payload: {
      provider?: LlmProvider;
      apiKey?: string;
      target?: "primary" | "fallback";
    } = {}
  ): Promise<TestWorkspaceLlmKeyResponse> {
    const response = await apiClient.post<ApiSuccessResponse<TestWorkspaceLlmKeyResponse>>(
      `/workspaces/${workspaceId}/llm-config/test`,
      payload
    );
    return response.data.data;
  },
};
