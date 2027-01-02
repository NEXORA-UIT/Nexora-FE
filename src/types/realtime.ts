export type RealtimeStatus = "idle" | "connecting" | "connected" | "reconnecting" | "auth-required";

export interface RealtimeEvent {
  event: string;
  boardId?: string;
  workspaceId?: string;
  [key: string]: unknown;
}

export interface WikiIndexUpdatedEventPayload {
  pageId: string;
  workspaceId: string;
  boardId: string | null;
  indexStatus: "IDLE" | "QUEUED" | "INDEXING" | "READY" | "FAILED";
  chunkCount: number;
  indexError: string | null;
  lastIndexedAt: string | null;
}

export interface AiJobUpdatedEventPayload {
  jobId: string;
  workspaceId: string;
  boardId: string | null;
  type: string;
  status: "QUEUED" | "RUNNING" | "COMPLETED" | "FAILED" | "CANCELLED";
  progress: number;
  targetId: string | null;
  resultJson: unknown;
  error: string | null;
}

export interface RealtimeClientOptions {
  token: string;
  origin: string;
  onAuthExpired: () => Promise<void>;
}

export interface RealtimeClient {
  getStatus(): RealtimeStatus;
  onStatus(listener: (status: RealtimeStatus) => void): () => void;
  onEvent(listener: (event: RealtimeEvent) => void): () => void;
  subscribeBoard(boardId: string, onJoined: (joined: boolean) => void): () => void;
  subscribeWorkspace(workspaceId: string, onJoined?: (joined: boolean) => void): () => void;
  reconnect(): void;
  dispose(): void;
}
