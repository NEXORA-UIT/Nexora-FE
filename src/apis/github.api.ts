import { apiClient } from "./client";
import type {
  ApiSuccessResponse,
  GitActivityFeed,
  GitActivityItem,
  GitActivityType,
  GitHubConnection,
  GitHubConnectRepoRequest,
  GitHubSyncResult,
  PullRequestState,
} from "@/types";

const apiBaseUrl = (import.meta.env.VITE_API_BASE_URL as string | undefined)?.replace(/\/+$/, "");
export const GITHUB_WEBHOOK_URL = apiBaseUrl ? `${apiBaseUrl}/github/webhooks` : "";

interface RawGitActivityItem {
  id: string;
  cardId?: string | null;
  connectionId?: string;
  repoFullName?: string | null;
  type?: GitActivityType;
  activityType?: GitActivityType;
  identifier?: string;
  externalId?: string;
  message?: string;
  title?: string;
  author?: string | null;
  authorName?: string | null;
  authorAvatarUrl?: string | null;
  branchName?: string | null;
  prState?: string | null;
  url: string;
  timestamp?: string;
  occurredAt?: string;
}

function normalizePrState(state?: string | null): PullRequestState | null {
  if (!state) return null;
  const upper = state.toUpperCase();
  if (upper === "OPEN" || upper === "MERGED" || upper === "CLOSED") {
    return upper;
  }
  return null;
}

function normalizeGitActivityItem(raw: RawGitActivityItem, fallbackCardId: string): GitActivityItem {
  const type: GitActivityType = raw.type ?? raw.activityType ?? "COMMIT";
  const rawIdentifier = raw.identifier ?? raw.externalId ?? "";
  const identifier =
    type === "PULL_REQUEST" && rawIdentifier && !rawIdentifier.startsWith("#")
      ? `#${rawIdentifier}`
      : type === "COMMIT" && rawIdentifier.length > 7
        ? rawIdentifier.slice(0, 7)
        : rawIdentifier;

  return {
    id: raw.id,
    cardId: raw.cardId ?? fallbackCardId,
    connectionId: raw.connectionId,
    repoFullName: raw.repoFullName ?? undefined,
    type,
    identifier,
    message: raw.message ?? raw.title ?? "",
    author: raw.author ?? raw.authorName ?? "Unknown",
    authorAvatarUrl: raw.authorAvatarUrl ?? null,
    branchName: raw.branchName ?? null,
    prState: type === "PULL_REQUEST" ? normalizePrState(raw.prState) : null,
    url: raw.url,
    timestamp: raw.timestamp ?? raw.occurredAt ?? "",
  };
}

export const githubApi = {
  async listConnections(boardId: string): Promise<GitHubConnection[]> {
    const response = await apiClient.get<ApiSuccessResponse<GitHubConnection[]>>(
      `/boards/${boardId}/github/connections`
    );
    return response.data.data;
  },

  async connectRepository(
    boardId: string,
    request: GitHubConnectRepoRequest
  ): Promise<GitHubConnection> {
    const response = await apiClient.post<ApiSuccessResponse<GitHubConnection>>(
      `/boards/${boardId}/github/connections`,
      request
    );
    return response.data.data;
  },

  async syncConnection(boardId: string, connectionId: string): Promise<GitHubSyncResult> {
    const response = await apiClient.post<ApiSuccessResponse<GitHubSyncResult>>(
      `/boards/${boardId}/github/connections/${connectionId}/sync`
    );
    return response.data.data;
  },

  async disconnectConnection(boardId: string, connectionId: string): Promise<void> {
    await apiClient.delete(`/boards/${boardId}/github/connections/${connectionId}`);
  },

  async getCardGitActivity(cardId: string, _cardCode?: string): Promise<GitActivityFeed> {
    const response = await apiClient.get<ApiSuccessResponse<RawGitActivityItem[]>>(
      `/cards/${cardId}/git-activity`
    );
    const items = (response.data.data ?? []).map((item) =>
      normalizeGitActivityItem(item, cardId)
    );
    return { items, source: "API" };
  },
};
