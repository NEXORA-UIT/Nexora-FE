export type GitHubWebhookStatus =
  | "ACTIVE"
  | "REGISTERED"
  | "LOCAL_SKIPPED"
  | "PENDING"
  | "FAILED"
  | "REVOKED"
  | (string & {});

export type GitHubAuthMode = "PAT" | "OAUTH";

export interface GitHubConnection {
  id: string;
  boardId: string;
  connectedBy?: string;
  repoOwner: string;
  repoName: string;
  repoFullName: string;
  defaultBranch?: string | null;
  webhookId?: string | null;
  webhookUrl?: string | null;
  webhookStatus: GitHubWebhookStatus;
  authMode?: GitHubAuthMode;
  hasToken?: boolean;
  lastSyncedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface GitHubConnectRepoRequest {
  repoFullName: string;
  personalAccessToken?: string;
  webhookSecret?: string;
}

export interface GitHubSyncResult {
  connectionId: string;
  repoFullName?: string;
  commitsSynced: number;
  pullRequestsSynced: number;
  matchedCards?: number;
  lastSyncedAt: string;
}

/** @deprecated Kept for legacy single-config compatibility */
export interface GitHubConfig {
  boardId: string;
  repositoryName: string;
  webhookUrl: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

/** @deprecated Kept for legacy single-config compatibility */
export interface GitHubConfigRequest {
  repositoryName: string;
  webhookSecret: string;
}

export type GitActivityType = "COMMIT" | "PULL_REQUEST";

export type PullRequestState = "OPEN" | "MERGED" | "CLOSED";

export interface GitActivityItem {
  id: string;
  cardId: string;
  connectionId?: string;
  repoFullName?: string;
  type: GitActivityType;
  identifier: string;
  message: string;
  author: string;
  authorAvatarUrl?: string | null;
  branchName?: string | null;
  prState?: PullRequestState | null;
  url: string;
  timestamp: string;
}

export interface GitActivityFeed {
  items: GitActivityItem[];
  source: "API" | "DEMO";
}

export interface MockGitActivityItem extends GitActivityItem {
  cardCode: string;
}
