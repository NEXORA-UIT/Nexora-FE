export type AiAgentStatus = "answered" | "insufficient_evidence" | "error";

export type AiProposalStatus = "PENDING" | "APPROVED" | "REJECTED" | "EXPIRED";

export interface AiCitation {
  chunkId: string;
  documentId?: string;
  fileName: string;
  pageNumber?: number | null;
  snippet: string;
  label?: string; // e.g. "[S1]"
}

export interface ReferencedCard {
  label: string; // e.g. "[C1]"
  card_id: string;
  title: string;
  status?: string;
  list_name?: string;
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
  requestedBy: string;
  actionType: string;
  status: AiProposalStatus;
  summary: string;
  payloadJson?: Record<string, unknown>;
  targetSnapshotsJson?: unknown;
  expiresAt?: string;
  createdAt: string;
  updatedAt?: string;
}

export interface AiPersistedMessageDto {
  id: string;
  conversationId: string;
  role: "USER" | "ASSISTANT" | "SYSTEM" | "TOOL";
  content: string;
  citations?: unknown;
  toolCalls?: unknown;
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
  executionSteps?: string[];
  proposalIds?: string[];
}
