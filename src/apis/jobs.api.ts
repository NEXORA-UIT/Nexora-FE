import { apiClient } from "@/apis/client";
import type { ApiSuccessResponse } from "@/types";

export type AsyncJobStatus = "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";

export interface AsyncJobItem {
  id: string;
  workspaceId?: string | null;
  boardId?: string | null;
  createdBy?: string | null;
  type: string;
  status: AsyncJobStatus;
  progress: number;
  resultJson?: {
    pageId?: string;
    slug?: string;
    title?: string;
    proposalId?: string;
  } | null;
  error?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export const jobsApi = {
  async listJobs(params?: {
    workspaceId?: string;
    status?: string;
    limit?: number;
  }): Promise<AsyncJobItem[]> {
    const response = await apiClient.get<ApiSuccessResponse<AsyncJobItem[]>>("/jobs", {
      params,
    });
    return Array.isArray(response.data.data) ? response.data.data : [];
  },

  async cancelJob(jobId: string): Promise<AsyncJobItem> {
    const response = await apiClient.post<ApiSuccessResponse<AsyncJobItem>>(
      `/jobs/${jobId}/cancel`
    );
    return response.data.data;
  },
};
