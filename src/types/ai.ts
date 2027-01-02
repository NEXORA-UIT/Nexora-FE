export type AiAgentStatus = "answered" | "insufficient_evidence" | "error";

export type AiProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export type AiProposalFilterStatus = "ALL" | AiProposalStatus;

export type AiActionType =
  | "CREATE_CARD"
  | "CREATE_CARDS_BATCH"
  | "BREAKDOWN_CARD_TASKS"
  | "RESCHEDULE_CARD"
  | "REASSIGN_CARD"
  | "MOVE_CARD"
  | "LINK_DEPENDENCIES"
  | "UPDATE_CARD"
  | "ADD_CARD_COMMENT"
  | "CREATE_QUICK_NOTE"
  | "ARCHIVE_CARD";

export type AiProposalDecision = "APPROVE" | "REJECT";

export type AiCardPriority = "LOW" | "MEDIUM" | "HIGH" | "URGENT";

export type WikiCopilotScopeMode = "selected_text" | "page" | "board" | "workspace";

export interface AiCitation {
  chunkId: string;
  documentId?: string;
  fileName: string;
  pageNumber?: number | null;
  snippet: string;
  label?: string; // e.g. "[S1]"
  type?: string;
  sourceType?: string;
  pageId?: string;
  boardId?: string | null;
  slug?: string;
  headingAnchor?: string | null;
  pageVersion?: number | null;
  versionMismatch?: boolean;
}

export interface ReferencedCard {
  label: string; // e.g. "[C1]"
  card_id: string;
  title: string;
  status?: string;
  list_name?: string;
}

export type GitHubReferenceKind = "repo" | "file" | "commit" | "pull_request";

export interface GitHubReference {
  label: string; // e.g. "[G1]"
  repo: string; // e.g. "NEXORA-UIT/ai"
  kind: GitHubReferenceKind;
  url: string | null; // strictly https://github.com/... or null
  path?: string | null;
  identifier?: string | null;
  title?: string | null;
}

export interface AiChatReplacePayload {
  requestId: string;
  text: string;
}

export interface AiConversationSummary {
  id: string;
  boardId: string;
  userId: string;
  title: string;
  createdAt: string;
  updatedAt: string;
}

export interface AiProposalSummary {
  id: string;
  boardId: string;
  conversationId: string | null;
  messageId?: string | null;
  requestedBy: string;
  decidedBy?: string | null;
  decidedAt?: string | null;
  actionType: string;
  status: AiProposalStatus;
  summary: string;
  reason?: string | null;
  assignmentWarning?: string | null;
  payloadJson?: Record<string, unknown>;
  editedPayload?: Record<string, unknown> | null;
  decisionResultJson?: Record<string, unknown> | null;
  idempotencyKey?: string | null;
  targetSnapshotsJson?: unknown;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface DecideProposalRequest {
  decision: AiProposalDecision;
  editedPayload?: Record<string, unknown>;
}

export interface DecideProposalResponse {
  proposal: AiProposalSummary;
  result: Record<string, unknown> | null;
  idempotentReplay: boolean;
}

export interface AiProposalUpdatedEventPayload {
  boardId: string;
  proposalId: string;
  status: AiProposalStatus;
}

export interface ProposalActionError {
  kind: string;
  message: string;
  status?: number;
  shouldRefresh: boolean;
  lockActions: boolean;
  disableAi: boolean;
  preserveIdempotencyKey: boolean;
}

export interface AiPersistedMessageDto {
  id: string;
  conversationId: string;
  role: "USER" | "ASSISTANT" | "SYSTEM" | "TOOL";
  content: string;
  citations?: unknown;
  toolCalls?: unknown;
  githubReferences?: unknown;
  proposalIds?: string[];
  createdAt: string;
}

export interface AiConversationDetail extends AiConversationSummary {
  messages: AiPersistedMessageDto[];
  proposals: AiProposalSummary[];
}

export interface AiChatStreamRequest {
  question: string;
  conversationId?: string;
  topK?: number;
  githubEnabled?: boolean | null;
}

export interface AiChatDonePayload {
  answer: string;
  status: AiAgentStatus;
  citations: AiCitation[];
  referencedCards: ReferencedCard[];
  githubReferences?: GitHubReference[];
  executionSteps: string[];
  proposalCount: number;
}

export interface AiChatPersistedPayload {
  conversationId: string;
  messageId: string;
  proposalIds: string[];
}

export interface AiChatErrorPayload {
  code: string;
  message: string;
}

export interface AiChatStreamCallbacks {
  onStatus?: (step: string) => void;
  onDelta?: (text: string) => void;
  onReplace?: (payload: AiChatReplacePayload) => void;
  onDone?: (payload: AiChatDonePayload) => void;
  onPersisted?: (payload: AiChatPersistedPayload) => void;
  onError?: (payload: AiChatErrorPayload) => void;
}

export interface DownloadedAiDocument {
  blob: Blob;
  fileName: string;
  mimeType: string;
}

export interface AiAssistantSeedCitation {
  chunkId?: string;
  documentId?: string;
  fileName: string;
  pageNumber?: number | null;
  snippet?: string | null;
}

export interface AiAssistantSeedContext {
  boardId: string;
  question: string;
  citations: AiAssistantSeedCitation[];
}

export interface ChatMessage {
  id: string;
  sender: "user" | "assistant";
  text: string;
  timestamp: string;
  status?: AiAgentStatus;
  isStreaming?: boolean;
  isPersisted?: boolean;
  stopped?: boolean;
  citations?: AiCitation[];
  referencedCards?: ReferencedCard[];
  githubReferences?: GitHubReference[];
  executionSteps?: string[];
  proposalIds?: string[];
}
