import type { StateCreator } from "zustand";
import type { BoardMember, KanbanCard, KanbanList } from "@/types";
import type {
  AiConversationSummary,
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
  AiProposalUpdatedEventPayload,
  ChatMessage,
  DecideProposalResponse,
  ProposalActionError,
  WikiCopilotScopeMode,
} from "@/types/ai";

export interface BoardProposalMeta {
  lists: KanbanList[];
  members: BoardMember[];
  cards: KanbanCard[];
  canDecide: boolean;
  roleResolved: boolean;
}

export interface DecideProposalOutcome {
  ok: boolean;
  response?: DecideProposalResponse;
  error?: ProposalActionError;
}

export interface WikiCopilotContext {
  pageId: string;
  title: string;
  snippet?: string;
  pageVersion?: number;
}

export interface AiCopilotStoreState {
  isOpen: boolean;
  activeBoardId: string | null;
  wikiContext: WikiCopilotContext | null;
  scopeMode: WikiCopilotScopeMode;
  activeConversationId: string | null;
  conversations: AiConversationSummary[];
  isLoadingConversations: boolean;
  conversationsError: string | null;
  deletingConversationIds: string[];
  messages: ChatMessage[];
  isLoadingMessages: boolean;
  messagesError: string | null;
  isThinking: boolean;
  thinkingStep: string | null;
  chatError: string | null;
  lastFailedPrompt: {
    boardId: string;
    conversationId: string | null;
    prompt: string;
  } | null;
  aiDisabledMessage: string | null;
  proposalsByBoard: Record<string, AiProposalSummary[]>;
  allProposalsByBoard: Record<string, AiProposalSummary[]>;
  proposalsByConversation: Record<string, AiProposalSummary[]>;
  pendingProposalCount: number;
  isLoadingProposals: boolean;
  decidingProposalIds: string[];
  proposalErrors: Record<string, ProposalActionError>;
  proposalReplays: Record<string, boolean>;
  idempotencyKeys: Record<string, { signature: string; key: string }>;
  boardMetaByBoard: Record<string, BoardProposalMeta>;

  openDrawer: (boardId?: string) => void;
  closeDrawer: () => void;
  toggleDrawer: (boardId?: string) => void;
  setActiveBoardId: (boardId: string) => void;
  clearActiveBoard: () => void;
  setWikiContext: (ctx: WikiCopilotContext | null) => void;
  setScopeMode: (mode: WikiCopilotScopeMode) => void;
  clearWikiContext: () => void;
  openDrawerWithWikiContext: (ctx: WikiCopilotContext, boardId?: string) => void;
  loadConversations: (boardId: string) => Promise<void>;
  createConversation: (boardId?: string, title?: string) => Promise<AiConversationSummary | null>;
  selectConversation: (conversationId: string, boardId?: string) => Promise<void>;
  startNewConversation: () => void;
  deleteConversation: (conversationId: string, boardId?: string) => Promise<void>;
  sendMessage: (
    question: string,
    boardId?: string,
    options?: { githubEnabled?: boolean | null }
  ) => Promise<void>;
  cancelStream: () => void;
  loadPendingProposals: (boardId: string) => Promise<void>;
  loadBoardProposals: (boardId: string, status?: AiProposalFilterStatus) => Promise<void>;
  loadBoardProposalMeta: (
    boardId: string,
    options?: { force?: boolean; isWorkspaceOwner?: boolean }
  ) => Promise<void>;
  decideProposal: (
    boardId: string,
    proposalId: string,
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ) => Promise<DecideProposalOutcome>;
  handleProposalUpdatedEvent: (
    payload: AiProposalUpdatedEventPayload
  ) => { shouldNotify: boolean; message?: string };
  clearProposalError: (proposalId: string) => void;
  clearAiDisabledMessage: () => void;
  resetStore: () => void;
}

export type AiCopilotSliceCreator<T> = StateCreator<AiCopilotStoreState, [], [], T>;

export const initialAiCopilotState = {
  isOpen: false,
  activeBoardId: null as string | null,
  wikiContext: null as WikiCopilotContext | null,
  scopeMode: "workspace" as WikiCopilotScopeMode,
  activeConversationId: null as string | null,
  conversations: [] as AiConversationSummary[],
  isLoadingConversations: false,
  conversationsError: null as string | null,
  deletingConversationIds: [] as string[],
  messages: [] as ChatMessage[],
  isLoadingMessages: false,
  messagesError: null as string | null,
  isThinking: false,
  thinkingStep: null as string | null,
  chatError: null as string | null,
  lastFailedPrompt: null as {
    boardId: string;
    conversationId: string | null;
    prompt: string;
  } | null,
  aiDisabledMessage: null as string | null,
  proposalsByBoard: {} as Record<string, AiProposalSummary[]>,
  allProposalsByBoard: {} as Record<string, AiProposalSummary[]>,
  proposalsByConversation: {} as Record<string, AiProposalSummary[]>,
  pendingProposalCount: 0,
  isLoadingProposals: false,
  decidingProposalIds: [] as string[],
  proposalErrors: {} as Record<string, ProposalActionError>,
  proposalReplays: {} as Record<string, boolean>,
  idempotencyKeys: {} as Record<string, { signature: string; key: string }>,
  boardMetaByBoard: {} as Record<string, BoardProposalMeta>,
};

export const aiCopilotRuntime = {
  chatAbortController: null as AbortController | null,
  conversationsSeq: 0,
  messagesSeq: 0,
  chatSeq: 0,
  proposalsSeq: 0,
  allProposalsSeq: 0,
  metaSeq: 0,
  decideEpoch: 0,
  activeStreamMessageId: null as string | null,
  recentlySelfDecidedIds: new Set<string>(),
};

export function abortActiveStream() {
  aiCopilotRuntime.chatSeq += 1;
  aiCopilotRuntime.activeStreamMessageId = null;
  if (aiCopilotRuntime.chatAbortController) {
    aiCopilotRuntime.chatAbortController.abort();
    aiCopilotRuntime.chatAbortController = null;
  }
}
