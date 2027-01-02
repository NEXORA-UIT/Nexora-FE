import { apiClient } from "@/apis/client";
import type { ApiSuccessResponse } from "@/types";
import type {
  CreateWikiPageInput,
  RollbackWikiPageInput,
  UpdateWikiPageInput,
  WikiAsyncJobRef,
  WikiGraphResponse,
  WikiPageDetail,
  WikiPageSummary,
  WikiPageVersion,
  WikiProposal,
  WikiProposalDecisionResponse,
  WikiSeedResponse,
  WikiTreeResponse,
} from "@/types/wiki";

export const wikiApi = {
  async getTree(
    wsId: string,
    options?: { includeTrash?: boolean; boardId?: string }
  ): Promise<WikiTreeResponse> {
    const params: Record<string, string> = {};
    if (options?.includeTrash !== undefined) {
      params.includeTrash = options.includeTrash ? "true" : "false";
    }
    if (options?.boardId) {
      params.boardId = options.boardId;
    }

    const response = await apiClient.get<ApiSuccessResponse<WikiTreeResponse>>(
      `/workspaces/${wsId}/wiki/tree`,
      { params: Object.keys(params).length > 0 ? params : undefined }
    );
    return response.data.data;
  },

  async getTrash(wsId: string): Promise<WikiPageSummary[]> {
    const response = await apiClient.get<ApiSuccessResponse<WikiPageSummary[]>>(
      `/workspaces/${wsId}/wiki/trash`
    );
    return response.data.data;
  },

  async createPage(wsId: string, payload: CreateWikiPageInput): Promise<WikiPageDetail> {
    const response = await apiClient.post<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages`,
      payload
    );
    return response.data.data;
  },

  async getPage(wsId: string, pageId: string): Promise<WikiPageDetail> {
    const response = await apiClient.get<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}`
    );
    return response.data.data;
  },

  async updatePage(
    wsId: string,
    pageId: string,
    payload: UpdateWikiPageInput
  ): Promise<WikiPageDetail> {
    const response = await apiClient.patch<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}`,
      payload
    );
    return response.data.data;
  },

  async deletePage(wsId: string, pageId: string): Promise<WikiPageSummary> {
    const response = await apiClient.delete<ApiSuccessResponse<WikiPageSummary>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}`
    );
    return response.data.data;
  },

  async restorePage(wsId: string, pageId: string): Promise<WikiPageDetail> {
    const response = await apiClient.post<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/restore`
    );
    return response.data.data;
  },

  async seedStructure(wsId: string): Promise<WikiSeedResponse> {
    const response = await apiClient.post<ApiSuccessResponse<WikiSeedResponse>>(
      `/workspaces/${wsId}/wiki/seed-structure`
    );
    return response.data.data;
  },

  async getVersions(wsId: string, pageId: string): Promise<WikiPageVersion[]> {
    const response = await apiClient.get<ApiSuccessResponse<WikiPageVersion[]>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/versions`
    );
    return response.data.data;
  },

  async rollbackPage(
    wsId: string,
    pageId: string,
    payload: RollbackWikiPageInput
  ): Promise<WikiPageDetail> {
    const response = await apiClient.post<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/rollback`,
      payload
    );
    return response.data.data;
  },

  async getGraph(wsId: string): Promise<WikiGraphResponse> {
    const response = await apiClient.get<ApiSuccessResponse<WikiGraphResponse>>(
      `/workspaces/${wsId}/wiki/graph`
    );
    return response.data.data;
  },

  async reindexPage(wsId: string, pageId: string): Promise<WikiAsyncJobRef> {
    const response = await apiClient.post<ApiSuccessResponse<WikiAsyncJobRef>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/reindex`
    );
    return response.data.data;
  },

  async convertDocumentToPage(wsId: string, docId: string): Promise<WikiAsyncJobRef> {
    const response = await apiClient.post<ApiSuccessResponse<WikiAsyncJobRef>>(
      `/workspaces/${wsId}/wiki/documents/${docId}/convert-to-page`
    );
    return response.data.data;
  },

  async getJob(wsId: string, jobId: string): Promise<{
    id: string;
    status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
    progress: number;
    resultJson: { pageId?: string; slug?: string; title?: string; proposalId?: string } | null;
    error: string | null;
  }> {
    const response = await apiClient.get<
      ApiSuccessResponse<{
        id: string;
        status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
        progress: number;
        resultJson: { pageId?: string; slug?: string; title?: string; proposalId?: string } | null;
        error: string | null;
      }>
    >(`/workspaces/${wsId}/wiki/jobs/${jobId}`);
    return response.data.data;
  },

  async requestAiUpdate(wsId: string, pageId: string): Promise<WikiAsyncJobRef> {
    const response = await apiClient.post<ApiSuccessResponse<WikiAsyncJobRef>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/ai-update`
    );
    return response.data.data;
  },

  async dismissStale(wsId: string, pageId: string): Promise<WikiPageDetail> {
    const response = await apiClient.post<ApiSuccessResponse<WikiPageDetail>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/stale/dismiss`
    );
    return response.data.data;
  },

  async getPageProposals(wsId: string, pageId: string): Promise<WikiProposal[]> {
    const response = await apiClient.get<ApiSuccessResponse<WikiProposal[]>>(
      `/workspaces/${wsId}/wiki/pages/${pageId}/proposals`
    );
    return response.data.data;
  },

  async decideProposal(
    wsId: string,
    proposalId: string,
    payload: {
      decision: "APPROVE" | "REJECT";
      editedPayload?: { title?: string; proposedContentMarkdown?: string };
    }
  ): Promise<WikiProposalDecisionResponse> {
    const response = await apiClient.post<ApiSuccessResponse<WikiProposalDecisionResponse>>(
      `/workspaces/${wsId}/wiki/proposals/${proposalId}/decide`,
      payload
    );
    return response.data.data;
  },

  async searchWorkspace(
    wsId: string,
    params: { q: string; types?: string; boardId?: string; limit?: number; offset?: number }
  ): Promise<{
    items: Array<{
      id: string;
      type: "page" | "file" | "card";
      title: string;
      boardId?: string | null;
      boardName?: string | null;
      slug?: string;
      snippet?: string;
      matchedHeading?: string | null;
      cardKey?: string | null;
      status?: string;
      fileName?: string;
    }>;
    total: number;
    counts: { page: number; file: number; card: number };
  }> {
    const response = await apiClient.get<
      ApiSuccessResponse<{
        items: Array<{
          id: string;
          type: "page" | "file" | "card";
          title: string;
          boardId?: string | null;
          boardName?: string | null;
          slug?: string;
          snippet?: string;
          matchedHeading?: string | null;
          cardKey?: string | null;
          status?: string;
          fileName?: string;
        }>;
        total: number;
        counts: { page: number; file: number; card: number };
      }>
    >(`/workspaces/${wsId}/wiki/search`, { params });
    return response.data.data;
  },

  async listWorkspaceFiles(
    wsId: string,
    params?: {
      q?: string;
      boardId?: string;
      source?: "all" | "wiki_upload" | "card_attachment";
      status?: string;
      limit?: number;
      offset?: number;
    }
  ): Promise<{
    items: Array<{
      id: string;
      fileName: string;
      mimeType?: string;
      sizeBytes?: number;
      status: string;
      chunkCount?: number;
      boardId: string;
      boardName?: string;
      sourceType?: string;
      sourceCardId?: string | null;
      sourceCardKey?: string | null;
      attachmentId?: string | null;
      usedInCount?: number;
      sources?: Array<{
        type?: string;
        cardId?: string | null;
        cardKey?: string | null;
        attachmentId?: string | null;
      }>;
      createdAt?: string;
      updatedAt?: string;
    }>;
    boards?: Array<{ id: string; name: string }>;
    total: number;
  }> {
    const response = await apiClient.get<
      ApiSuccessResponse<{
        items: Array<{
          id: string;
          fileName: string;
          mimeType?: string;
          sizeBytes?: number;
          status: string;
          chunkCount?: number;
          boardId: string;
          boardName?: string;
          sourceType?: string;
          sourceCardId?: string | null;
          sourceCardKey?: string | null;
          attachmentId?: string | null;
          usedInCount?: number;
          sources?: Array<{
            type?: string;
            cardId?: string | null;
            cardKey?: string | null;
            attachmentId?: string | null;
          }>;
          createdAt?: string;
          updatedAt?: string;
        }>;
        boards?: Array<{ id: string; name: string }>;
        total: number;
      }>
    >(`/workspaces/${wsId}/files`, { params });
    return response.data.data;
  },

  async retryWorkspaceFile(
    wsId: string,
    documentId: string
  ): Promise<{ id: string; status: string }> {
    const response = await apiClient.post<ApiSuccessResponse<{ id: string; status: string }>>(
      `/workspaces/${wsId}/files/${documentId}/retry`
    );
    return response.data.data;
  },

  async queryRag(
    wsId: string,
    payload: {
      question: string;
      scopeMode?: "selected_text" | "page" | "board" | "workspace";
      selectedText?: string;
      pageId?: string;
      pageVersion?: number;
      boardId?: string;
      topK?: number;
    }
  ): Promise<{
    answer: string;
    status?: "answered" | "insufficient_evidence";
    errorCode?: string;
    synthesisMode?: string;
    scopeMode?: string;
    citations: Array<{
      type?: string;
      pageId?: string;
      documentId?: string;
      boardId?: string | null;
      title?: string;
      slug?: string;
      headingAnchor?: string | null;
      pageNumber?: number | null;
      pageVersion?: number | null;
      versionMismatch?: boolean;
      snippet?: string;
      score?: number;
      label?: string;
    }>;
  }> {
    const response = await apiClient.post<
      ApiSuccessResponse<{
        answer: string;
        status?: "answered" | "insufficient_evidence";
        errorCode?: string;
        synthesisMode?: string;
        scopeMode?: string;
        citations: Array<{
          type?: string;
          pageId?: string;
          documentId?: string;
          boardId?: string | null;
          title?: string;
          slug?: string;
          headingAnchor?: string | null;
          pageNumber?: number | null;
          pageVersion?: number | null;
          versionMismatch?: boolean;
          snippet?: string;
          score?: number;
          label?: string;
        }>;
      }>
    >(`/workspaces/${wsId}/wiki/rag/query`, payload);
    return response.data.data;
  },
};
