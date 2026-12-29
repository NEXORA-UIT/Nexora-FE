import { ApiError } from "@/apis/client";
import { aiApi } from "@/apis/ai.api";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import type { AiConversationSummary, ChatMessage } from "@/types/ai";
import { formatAiErrorMessage, mapPersistedMessage } from "./helpers";
import {
  abortActiveStream,
  aiCopilotRuntime,
  type AiCopilotSliceCreator,
} from "./types";

export interface ConversationsSlice {
  loadConversations: (boardId: string) => Promise<void>;
  createConversation: (boardId?: string, title?: string) => Promise<AiConversationSummary | null>;
  selectConversation: (conversationId: string, boardId?: string) => Promise<void>;
  startNewConversation: () => void;
  deleteConversation: (conversationId: string, boardId?: string) => Promise<void>;
}

export const createConversationsSlice: AiCopilotSliceCreator<ConversationsSlice> = (set, get) => ({
  loadConversations: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++aiCopilotRuntime.conversationsSeq;
    set({ isLoadingConversations: true, conversationsError: null });
    try {
      const items = await aiApi.listConversations(boardId);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.conversationsSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set({ conversations: items, isLoadingConversations: false, conversationsError: null });
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.conversationsSeq ||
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
    const reqId = ++aiCopilotRuntime.messagesSeq;
    set({
      isLoadingMessages: true,
      messagesError: null,
      chatError: null,
      lastFailedPrompt: null,
      isThinking: false,
      thinkingStep: null,
    });
    try {
      const created = await aiApi.createConversation(targetBoardId, title);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.messagesSeq ||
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
        reqId !== aiCopilotRuntime.messagesSeq ||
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
    const reqId = ++aiCopilotRuntime.messagesSeq;

    set({
      activeConversationId: conversationId,
      messages: [],
      isLoadingMessages: true,
      messagesError: null,
      chatError: null,
      lastFailedPrompt: null,
      isThinking: false,
      thinkingStep: null,
    });

    try {
      const detail = await aiApi.getConversation(targetBoardId, conversationId);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.messagesSeq ||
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
        reqId !== aiCopilotRuntime.messagesSeq ||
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
    aiCopilotRuntime.messagesSeq += 1;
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
});
