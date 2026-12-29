import { create } from "zustand";
import { ApiError } from "@/apis/client";
import { aiApi, normalizeAiCitation, normalizeReferencedCard } from "@/apis/ai.api";
import { boardApi } from "@/apis/board.api";
import { cardCoreApi } from "@/apis/card";
import { listApi } from "@/apis/list.api";
import {
  canonicalizeDecisionSignature,
  generateIdempotencyKey,
  mapProposalError,
} from "@/components/ai-copilot/proposal-utils";
import { useAuthStore } from "@/stores/auth.store";
import {
  captureAuthSession,
  isCurrentAuthSession,
  subscribeAuthSessionChange,
} from "@/utils/auth-session-generation";
import type { BoardMember, KanbanCard, KanbanList } from "@/types";
import type {
  AiAgentStatus,
  AiCitation,
  AiConversationSummary,
  AiPersistedMessageDto,
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
  AiProposalUpdatedEventPayload,
  ChatMessage,
  DecideProposalResponse,
  ProposalActionError,
  ReferencedCard,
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

export interface AiCopilotStoreState {
  isOpen: boolean;
  activeBoardId: string | null;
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
  loadConversations: (boardId: string) => Promise<void>;
  createConversation: (boardId?: string, title?: string) => Promise<AiConversationSummary | null>;
  selectConversation: (conversationId: string, boardId?: string) => Promise<void>;
  startNewConversation: () => void;
  deleteConversation: (conversationId: string, boardId?: string) => Promise<void>;
  sendMessage: (question: string, boardId?: string) => Promise<void>;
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

const initialState = {
  isOpen: false,
  activeBoardId: null as string | null,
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

let chatAbortController: AbortController | null = null;
let conversationsSeq = 0;
let messagesSeq = 0;
let chatSeq = 0;
let proposalsSeq = 0;
let allProposalsSeq = 0;
let metaSeq = 0;
let decideEpoch = 0;
let activeStreamMessageId: string | null = null;
const recentlySelfDecidedIds = new Set<string>();

export function formatAiErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "FORBIDDEN":
        return "You do not have permission to use AI Assistant on this board.";
      case "RESOURCE_ARCHIVED":
        return "This board or workspace is archived. AI Assistant is unavailable.";
      case "WORKSPACE_FROZEN":
        return "This workspace is frozen. AI Assistant is temporarily disabled.";
      case "PROMPT_INJECTION_BLOCKED":
        return "Your message was blocked by the security filter. Please rephrase and try again.";
      case "AI_SERVICE_UNREACHABLE":
      case "AI_SERVICE_UNAVAILABLE":
        return "AI service is temporarily unavailable. Please try again in a moment.";
      case "NOT_FOUND":
        return "The requested conversation could not be found.";
      default:
        break;
    }
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function formatMessageTime(iso?: string): string {
  const date = iso ? new Date(iso) : new Date();
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

function mapPersistedMessage(
  dto: AiPersistedMessageDto,
  proposalsForConv: AiProposalSummary[]
): ChatMessage | null {
  if (dto.role !== "USER" && dto.role !== "ASSISTANT") return null;

  const citations: AiCitation[] = [];
  if (Array.isArray(dto.citations)) {
    dto.citations.forEach((raw, idx) => {
      const normalized = normalizeAiCitation(raw, idx);
      if (normalized) citations.push(normalized);
    });
  }

  const referencedCards: ReferencedCard[] = [];
  const toolCallsObj =
    dto.toolCalls && typeof dto.toolCalls === "object" && !Array.isArray(dto.toolCalls)
      ? (dto.toolCalls as Record<string, unknown>)
      : null;
  if (toolCallsObj && Array.isArray(toolCallsObj.referenced_cards)) {
    toolCallsObj.referenced_cards.forEach((raw, idx) => {
      const normalized = normalizeReferencedCard(raw, idx);
      if (normalized) referencedCards.push(normalized);
    });
  }

  return {
    id: dto.id,
    sender: dto.role === "USER" ? "user" : "assistant",
    text: dto.content,
    timestamp: formatMessageTime(dto.createdAt),
    status: "answered" as AiAgentStatus,
    isStreaming: false,
    isPersisted: true,
    citations,
    referencedCards,
    ...(proposalsForConv.length > 0 ? { proposalIds: [] } : {}),
  };
}

function abortActiveStream() {
  chatSeq += 1;
  activeStreamMessageId = null;
  if (chatAbortController) {
    chatAbortController.abort();
    chatAbortController = null;
  }
}

export const useAiCopilotStore = create<AiCopilotStoreState>((set, get) => ({
  ...initialState,

  openDrawer: (boardId) => {
    set({ isOpen: true });
    if (boardId && boardId !== get().activeBoardId) {
      get().setActiveBoardId(boardId);
    } else if (boardId && !get().isLoadingConversations && get().conversations.length === 0) {
      void get().loadConversations(boardId);
      void get().loadPendingProposals(boardId);
    }
  },

  closeDrawer: () => {
    set({ isOpen: false });
  },

  toggleDrawer: (boardId) => {
    const willOpen = !get().isOpen;
    if (willOpen) {
      get().openDrawer(boardId);
    } else {
      get().closeDrawer();
    }
  },

  setActiveBoardId: (boardId: string) => {
    if (!boardId) return;
    const changed = get().activeBoardId !== boardId;
    if (changed) {
      abortActiveStream();
      conversationsSeq += 1;
      messagesSeq += 1;
      proposalsSeq += 1;
      set({
        activeBoardId: boardId,
        activeConversationId: null,
        conversations: [],
        conversationsError: null,
        deletingConversationIds: [],
        messages: [],
        messagesError: null,
        isLoadingMessages: false,
        isThinking: false,
        thinkingStep: null,
        chatError: null,
        aiDisabledMessage: null,
        pendingProposalCount: (get().proposalsByBoard[boardId] ?? []).filter(
          (p) => p.status === "PENDING"
        ).length,
      });
    }
    void get().loadConversations(boardId);
    void get().loadPendingProposals(boardId);
  },

  clearActiveBoard: () => {
    abortActiveStream();
    conversationsSeq += 1;
    messagesSeq += 1;
    proposalsSeq += 1;
    set({
      ...initialState,
      isOpen: get().isOpen,
    });
  },

  loadConversations: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++conversationsSeq;
    set({ isLoadingConversations: true, conversationsError: null });
    try {
      const items = await aiApi.listConversations(boardId);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== conversationsSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set({ conversations: items, isLoadingConversations: false, conversationsError: null });
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== conversationsSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set({
          aiDisabledMessage: err.message,
          isLoadingConversations: false,
          conversationsError: null,
        });
        return;
      }
      set({
        conversationsError: formatAiErrorMessage(err, "Failed to load conversations."),
        isLoadingConversations: false,
      });
    }
  },

  createConversation: async (boardId?: string, title?: string) => {
    const targetBoardId = boardId || get().activeBoardId;
    if (!targetBoardId) return null;

    const session = captureAuthSession();
    abortActiveStream();
    const reqId = ++messagesSeq;
    set({
      isLoadingMessages: true,
      messagesError: null,
      chatError: null,
      isThinking: false,
      thinkingStep: null,
    });
    try {
      const created = await aiApi.createConversation(targetBoardId, title);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== messagesSeq ||
        get().activeBoardId !== targetBoardId
      ) {
        return null;
      }
      set((state) => ({
        conversations: [created, ...state.conversations.filter((c) => c.id !== created.id)],
        activeConversationId: created.id,
        messages: [],
        isLoadingMessages: false,
      }));
      return created;
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== messagesSeq ||
        get().activeBoardId !== targetBoardId
      ) {
        return null;
      }
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set({ aiDisabledMessage: err.message, isLoadingMessages: false });
      } else {
        set({
          chatError: formatAiErrorMessage(err, "Failed to create conversation."),
          isLoadingMessages: false,
        });
      }
      return null;
    }
  },

  selectConversation: async (conversationId: string, boardId?: string) => {
    const targetBoardId = boardId || get().activeBoardId;
    if (!targetBoardId) return;

    const session = captureAuthSession();
    abortActiveStream();
    const reqId = ++messagesSeq;

    set({
      activeConversationId: conversationId,
      messages: [],
      isLoadingMessages: true,
      messagesError: null,
      chatError: null,
      isThinking: false,
      thinkingStep: null,
    });

    try {
      const detail = await aiApi.getConversation(targetBoardId, conversationId);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== messagesSeq ||
        get().activeBoardId !== targetBoardId ||
        get().activeConversationId !== conversationId
      ) {
        return;
      }
      const mapped: ChatMessage[] = [];
      for (const msg of detail.messages) {
        const converted = mapPersistedMessage(msg, detail.proposals);
        if (converted) mapped.push(converted);
      }
      set((state) => ({
        messages: mapped,
        isLoadingMessages: false,
        messagesError: null,
        proposalsByConversation: {
          ...state.proposalsByConversation,
          [conversationId]: detail.proposals,
        },
      }));
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== messagesSeq ||
        get().activeBoardId !== targetBoardId ||
        get().activeConversationId !== conversationId
      ) {
        return;
      }
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set({ aiDisabledMessage: err.message, isLoadingMessages: false });
        return;
      }
      set({
        messagesError: formatAiErrorMessage(err, "Failed to load conversation messages."),
        isLoadingMessages: false,
      });
    }
  },

  startNewConversation: () => {
    abortActiveStream();
    messagesSeq += 1;
    set({
      activeConversationId: null,
      messages: [],
      messagesError: null,
      chatError: null,
      lastFailedPrompt: null,
      isLoadingMessages: false,
      isThinking: false,
      thinkingStep: null,
    });
  },

  deleteConversation: async (conversationId: string, boardId?: string) => {
    const targetBoardId = boardId || get().activeBoardId;
    if (!targetBoardId || get().deletingConversationIds.includes(conversationId)) return;

    const session = captureAuthSession();
    const isStillActive = () =>
      isCurrentAuthSession(session) && get().activeBoardId === targetBoardId;

    set((state) => ({
      deletingConversationIds: [...state.deletingConversationIds, conversationId],
    }));

    try {
      await aiApi.deleteConversation(targetBoardId, conversationId);
      if (!isStillActive()) return;
      const wasActive = get().activeConversationId === conversationId;
      if (wasActive) abortActiveStream();
      set((state) => {
        const nextByConv = { ...state.proposalsByConversation };
        delete nextByConv[conversationId];
        return {
          conversations: state.conversations.filter((c) => c.id !== conversationId),
          proposalsByConversation: nextByConv,
          ...(wasActive
            ? {
                activeConversationId: null,
                messages: [],
                messagesError: null,
                chatError: null,
                lastFailedPrompt: null,
                isThinking: false,
                thinkingStep: null,
              }
            : {}),
        };
      });
      void get().loadPendingProposals(targetBoardId);
    } finally {
      if (isStillActive()) {
        set((state) => ({
          deletingConversationIds: state.deletingConversationIds.filter(
            (id) => id !== conversationId
          ),
        }));
      }
    }
  },

  sendMessage: async (question: string, boardId?: string) => {
    const targetBoardId = boardId || get().activeBoardId;
    const trimmed = question.trim();
    if (!targetBoardId || !trimmed) return;

    const session = captureAuthSession();
    abortActiveStream();
    if (get().activeBoardId !== targetBoardId) {
      get().setActiveBoardId(targetBoardId);
      abortActiveStream();
    }
    const reqId = chatSeq;
    const controller = new AbortController();
    chatAbortController = controller;

    const startingConversationId = get().activeConversationId;
    const userMsgId = `user-${Date.now()}-${reqId}`;
    const streamMsgId = `stream-${reqId}`;
    activeStreamMessageId = streamMsgId;
    const timestamp = formatMessageTime();

    const userMessage: ChatMessage = {
      id: userMsgId,
      sender: "user",
      text: trimmed,
      timestamp,
      isPersisted: false,
    };

    const assistantPlaceholder: ChatMessage = {
      id: streamMsgId,
      sender: "assistant",
      text: "",
      timestamp,
      status: "answered",
      isStreaming: true,
      isPersisted: false,
    };

    let currentAssistantId = streamMsgId;
    let streamedText = "";
    let receivedError = false;

    const isCurrentChat = () =>
      isCurrentAuthSession(session) &&
      reqId === chatSeq &&
      get().activeBoardId === targetBoardId;

    set((state) => ({
      messages: [...state.messages, userMessage, assistantPlaceholder],
      isThinking: true,
      thinkingStep: "Analyzing your question...",
      chatError: null,
      lastFailedPrompt: null,
      aiDisabledMessage: null,
    }));

    try {
      await aiApi.streamAgentChat(
        targetBoardId,
        {
          question: trimmed,
          ...(startingConversationId ? { conversationId: startingConversationId } : {}),
        },
        {
          onStatus: (step) => {
            if (!isCurrentChat()) return;
            set({ thinkingStep: step });
          },
          onDelta: (delta) => {
            if (!isCurrentChat()) return;
            streamedText += delta;
            set((state) => ({
              messages: state.messages.map((msg) =>
                msg.id === currentAssistantId ? { ...msg, text: streamedText } : msg
              ),
            }));
          },
          onDone: (payload) => {
            if (!isCurrentChat()) return;
            const finalText = payload.answer || streamedText;
            streamedText = finalText;
            set((state) => ({
              messages: state.messages.map((msg) =>
                msg.id === currentAssistantId
                  ? {
                      ...msg,
                      text: finalText,
                      status: payload.status,
                      citations: payload.citations,
                      referencedCards: payload.referencedCards,
                      executionSteps: payload.executionSteps,
                      isStreaming: false,
                    }
                  : msg
              ),
              isThinking: false,
              thinkingStep: null,
            }));
          },
          onPersisted: (payload) => {
            if (!isCurrentChat()) return;
            const resolvedMessageId = payload.messageId || currentAssistantId;
            const prevId = currentAssistantId;
            currentAssistantId = resolvedMessageId;
            activeStreamMessageId = null;
            set((state) => ({
              activeConversationId: payload.conversationId || state.activeConversationId,
              messages: state.messages.map((msg) =>
                msg.id === prevId
                  ? {
                      ...msg,
                      id: resolvedMessageId,
                      isStreaming: false,
                      isPersisted: true,
                      proposalIds: payload.proposalIds,
                    }
                  : msg
              ),
            }));
            void get().loadConversations(targetBoardId);
            if (payload.proposalIds.length > 0) {
              void get().loadPendingProposals(targetBoardId);
            }
          },
          onError: (payload) => {
            if (!isCurrentChat()) return;
            receivedError = true;
            activeStreamMessageId = null;
            if (payload.code === "AI_SERVICE_DISABLED") {
              set((state) => ({
                aiDisabledMessage: payload.message,
                chatError: null,
                lastFailedPrompt: null,
                isThinking: false,
                thinkingStep: null,
                messages: state.messages.filter((msg) => msg.id !== currentAssistantId),
              }));
              return;
            }
            const friendly = formatAiErrorMessage(
              new ApiError(payload.message, payload.code, 502),
              payload.message
            );
            set((state) => ({
              chatError: friendly,
              lastFailedPrompt: {
                boardId: targetBoardId,
                conversationId: state.activeConversationId,
                prompt: trimmed,
              },
              isThinking: false,
              thinkingStep: null,
              messages: state.messages.map((msg) =>
                msg.id === currentAssistantId
                  ? {
                      ...msg,
                      text: streamedText || friendly,
                      status: "error",
                      isStreaming: false,
                      isPersisted: false,
                    }
                  : msg
              ),
            }));
          },
        },
        { signal: controller.signal }
      );

      if (isCurrentChat() && !receivedError && get().isThinking) {
        set({ isThinking: false, thinkingStep: null });
      }
    } catch (err) {
      if (isAbortError(err) || !isCurrentChat()) {
        return;
      }
      activeStreamMessageId = null;
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set((state) => ({
          aiDisabledMessage: err.message,
          chatError: null,
          lastFailedPrompt: null,
          isThinking: false,
          thinkingStep: null,
          messages: state.messages.filter((msg) => msg.id !== currentAssistantId),
        }));
        return;
      }
      const friendly = formatAiErrorMessage(err, "Failed to reach AI Assistant.");
      set((state) => ({
        chatError: friendly,
        lastFailedPrompt: {
          boardId: targetBoardId,
          conversationId: state.activeConversationId,
          prompt: trimmed,
        },
        isThinking: false,
        thinkingStep: null,
        messages: state.messages.map((msg) =>
          msg.id === currentAssistantId
            ? {
                ...msg,
                text: streamedText || friendly,
                status: "error",
                isStreaming: false,
                isPersisted: false,
              }
            : msg
        ),
      }));
    } finally {
      if (chatAbortController === controller) {
        chatAbortController = null;
      }
      if (activeStreamMessageId === currentAssistantId) {
        activeStreamMessageId = null;
      }
    }
  },

  cancelStream: () => {
    const streamId = activeStreamMessageId;
    abortActiveStream();
    if (!streamId) {
      set({ isThinking: false, thinkingStep: null });
      return;
    }
    set((state) => ({
      isThinking: false,
      thinkingStep: null,
      messages: state.messages.flatMap((msg) => {
        if (msg.id !== streamId) return [msg];
        if (!msg.text.trim()) return [];
        return [{ ...msg, isStreaming: false, isPersisted: false, stopped: true }];
      }),
    }));
  },

  loadPendingProposals: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++proposalsSeq;
    try {
      const items = await aiApi.listProposals(boardId, "PENDING");
      if (
        !isCurrentAuthSession(session) ||
        reqId !== proposalsSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set((state) => ({
        proposalsByBoard: { ...state.proposalsByBoard, [boardId]: items },
        pendingProposalCount: items.length,
      }));
    } catch {
      // Non-fatal: keep existing proposal counts without blocking chat
    }
  },

  loadBoardProposals: async (boardId: string, status: AiProposalFilterStatus = "ALL") => {
    const session = captureAuthSession();
    const reqId = ++allProposalsSeq;
    set({ isLoadingProposals: true });
    try {
      const items = await aiApi.listProposals(boardId, status === "ALL" ? undefined : status);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== allProposalsSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set((state) => {
        const nextPending =
          status === "PENDING"
            ? items
            : status === "ALL"
              ? items.filter((p) => p.status === "PENDING")
              : state.proposalsByBoard[boardId] ?? [];
        return {
          allProposalsByBoard: { ...state.allProposalsByBoard, [boardId]: items },
          ...(status === "PENDING" || status === "ALL"
            ? {
                proposalsByBoard: { ...state.proposalsByBoard, [boardId]: nextPending },
                pendingProposalCount: nextPending.length,
              }
            : {}),
          isLoadingProposals: false,
        };
      });
    } catch {
      if (isCurrentAuthSession(session) && reqId === allProposalsSeq) {
        set({ isLoadingProposals: false });
      }
    }
  },

  loadBoardProposalMeta: async (
    boardId: string,
    options?: { force?: boolean; isWorkspaceOwner?: boolean }
  ) => {
    const existing = get().boardMetaByBoard[boardId];
    if (existing && !options?.force) {
      if (options?.isWorkspaceOwner && !existing.canDecide) {
        set((state) => ({
          boardMetaByBoard: {
            ...state.boardMetaByBoard,
            [boardId]: { ...existing, canDecide: true, roleResolved: true },
          },
        }));
      }
      return;
    }

    const session = captureAuthSession();
    const currentUserId = useAuthStore.getState().user?.id ?? null;
    const reqId = ++metaSeq;
    const [listsRes, membersRes, cardsRes] = await Promise.allSettled([
      listApi.getBoardLists(boardId, { includeArchived: false }),
      boardApi.getBoardMembers(boardId),
      cardCoreApi.getBoardCards(boardId, { includeArchived: false }),
    ]);

    if (!isCurrentAuthSession(session) || reqId !== metaSeq || get().activeBoardId !== boardId) {
      return;
    }

    const lists = listsRes.status === "fulfilled" ? listsRes.value : existing?.lists ?? [];
    const members = membersRes.status === "fulfilled" ? membersRes.value : existing?.members ?? [];
    const cards = cardsRes.status === "fulfilled" ? cardsRes.value : existing?.cards ?? [];

    let roleResolved = false;
    let canDecide = false;
    if (options?.isWorkspaceOwner) {
      roleResolved = true;
      canDecide = true;
    } else if (membersRes.status === "fulfilled") {
      roleResolved = true;
      const selfMember = currentUserId
        ? members.find((m) => m.id === currentUserId)
        : undefined;
      const role = selfMember?.role?.toUpperCase();
      canDecide = role === "OWNER" || role === "PM";
    } else {
      // Fail-closed when role lookup fails
      roleResolved = false;
      canDecide = false;
    }

    set((state) => ({
      boardMetaByBoard: {
        ...state.boardMetaByBoard,
        [boardId]: { lists, members, cards, canDecide, roleResolved },
      },
    }));
  },

  decideProposal: async (
    boardId: string,
    proposalId: string,
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ): Promise<DecideProposalOutcome> => {
    if (get().decidingProposalIds.includes(proposalId)) {
      return { ok: false };
    }

    const session = captureAuthSession();
    const epoch = decideEpoch;
    const signature = canonicalizeDecisionSignature(decision, editedPayload);
    const existingEntry = get().idempotencyKeys[proposalId];
    const idempotencyKey =
      existingEntry && existingEntry.signature === signature
        ? existingEntry.key
        : generateIdempotencyKey();

    set((state) => {
      const nextErrors = { ...state.proposalErrors };
      delete nextErrors[proposalId];
      return {
        decidingProposalIds: [...state.decidingProposalIds, proposalId],
        proposalErrors: nextErrors,
        idempotencyKeys: {
          ...state.idempotencyKeys,
          [proposalId]: { signature, key: idempotencyKey },
        },
      };
    });

    try {
      const response = await aiApi.decideProposal(
        boardId,
        proposalId,
        { decision, editedPayload },
        idempotencyKey
      );
      if (
        !isCurrentAuthSession(session) ||
        epoch !== decideEpoch ||
        get().activeBoardId !== boardId
      ) {
        return { ok: false };
      }

      recentlySelfDecidedIds.add(proposalId);
      setTimeout(() => recentlySelfDecidedIds.delete(proposalId), 5_000);

      const updated = response.proposal;
      set((state) => {
        const nextKeys = { ...state.idempotencyKeys };
        delete nextKeys[proposalId];
        const nextErrors = { ...state.proposalErrors };
        delete nextErrors[proposalId];

        const updateList = (list: AiProposalSummary[]) =>
          list.map((item) => (item.id === updated.id ? { ...item, ...updated } : item));

        const nextAll = state.allProposalsByBoard[boardId]
          ? updateList(state.allProposalsByBoard[boardId])
          : [updated];
        const prevPending = state.proposalsByBoard[boardId] ?? [];
        const nextPending =
          updated.status === "PENDING"
            ? updateList(prevPending)
            : prevPending.filter((item) => item.id !== updated.id);

        const nextByConv: Record<string, AiProposalSummary[]> = {};
        for (const [convId, items] of Object.entries(state.proposalsByConversation)) {
          nextByConv[convId] = updateList(items);
        }

        return {
          decidingProposalIds: state.decidingProposalIds.filter((id) => id !== proposalId),
          idempotencyKeys: nextKeys,
          proposalErrors: nextErrors,
          proposalReplays: response.idempotentReplay
            ? { ...state.proposalReplays, [proposalId]: true }
            : state.proposalReplays,
          allProposalsByBoard: { ...state.allProposalsByBoard, [boardId]: nextAll },
          proposalsByBoard: { ...state.proposalsByBoard, [boardId]: nextPending },
          proposalsByConversation: nextByConv,
          pendingProposalCount: nextPending.length,
        };
      });

      return { ok: true, response };
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        epoch !== decideEpoch ||
        get().activeBoardId !== boardId
      ) {
        return { ok: false };
      }

      const mapped = mapProposalError(err);
      set((state) => {
        const nextKeys = { ...state.idempotencyKeys };
        if (!mapped.preserveIdempotencyKey) {
          delete nextKeys[proposalId];
        }
        return {
          decidingProposalIds: state.decidingProposalIds.filter((id) => id !== proposalId),
          idempotencyKeys: nextKeys,
          proposalErrors: { ...state.proposalErrors, [proposalId]: mapped },
          ...(mapped.disableAi ? { aiDisabledMessage: mapped.message } : {}),
        };
      });

      if (mapped.shouldRefresh) {
        void get().loadPendingProposals(boardId);
        void get().loadBoardProposals(boardId, "ALL");
        const activeConvId = get().activeConversationId;
        if (activeConvId) {
          void get().selectConversation(activeConvId, boardId);
        }
      }

      return { ok: false, error: mapped };
    }
  },

  handleProposalUpdatedEvent: (payload: AiProposalUpdatedEventPayload) => {
    const activeBoardId = get().activeBoardId;
    if (!activeBoardId || payload.boardId !== activeBoardId) {
      return { shouldNotify: false };
    }

    const isSelfTriggered =
      get().decidingProposalIds.includes(payload.proposalId) ||
      recentlySelfDecidedIds.has(payload.proposalId);

    void get().loadPendingProposals(activeBoardId);
    if (get().allProposalsByBoard[activeBoardId]) {
      void get().loadBoardProposals(activeBoardId, "ALL");
    }

    set((state) => {
      const nextByConv: Record<string, AiProposalSummary[]> = {};
      for (const [convId, items] of Object.entries(state.proposalsByConversation)) {
        nextByConv[convId] = items.map((item) =>
          item.id === payload.proposalId ? { ...item, status: payload.status } : item
        );
      }
      return { proposalsByConversation: nextByConv };
    });

    if (isSelfTriggered) {
      return { shouldNotify: false };
    }
    return {
      shouldNotify: true,
      message: `An AI proposal was updated to ${payload.status}.`,
    };
  },

  clearProposalError: (proposalId: string) => {
    set((state) => {
      const next = { ...state.proposalErrors };
      delete next[proposalId];
      return { proposalErrors: next };
    });
  },

  clearAiDisabledMessage: () => set({ aiDisabledMessage: null }),

  resetStore: () => {
    abortActiveStream();
    conversationsSeq += 1;
    messagesSeq += 1;
    proposalsSeq += 1;
    allProposalsSeq += 1;
    metaSeq += 1;
    decideEpoch += 1;
    recentlySelfDecidedIds.clear();
    set({ ...initialState });
  },
}));

subscribeAuthSessionChange(() => {
  useAiCopilotStore.getState().resetStore();
});
