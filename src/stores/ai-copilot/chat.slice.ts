import { ApiError } from "@/apis/client";
import { aiApi } from "@/apis/ai.api";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import type { ChatMessage } from "@/types/ai";
import { formatAiErrorMessage, formatMessageTime, isAbortError } from "./helpers";
import {
  abortActiveStream,
  aiCopilotRuntime,
  type AiCopilotSliceCreator,
} from "./types";

export interface ChatSlice {
  sendMessage: (
    question: string,
    boardId?: string,
    options?: { githubEnabled?: boolean | null }
  ) => Promise<void>;
  cancelStream: () => void;
}

export const createChatSlice: AiCopilotSliceCreator<ChatSlice> = (set, get) => ({
  sendMessage: async (
    question: string,
    boardId?: string,
    options?: { githubEnabled?: boolean | null }
  ) => {
    const targetBoardId = boardId || get().activeBoardId;
    const trimmed = question.trim();
    if (!targetBoardId || !trimmed) return;

    const session = captureAuthSession();
    abortActiveStream();
    if (get().activeBoardId !== targetBoardId) {
      get().setActiveBoardId(targetBoardId);
      abortActiveStream();
    }
    const reqId = aiCopilotRuntime.chatSeq;
    const controller = new AbortController();
    aiCopilotRuntime.chatAbortController = controller;

    const startingConversationId = get().activeConversationId;
    const userMsgId = `user-${Date.now()}-${reqId}`;
    const streamMsgId = `stream-${reqId}`;
    aiCopilotRuntime.activeStreamMessageId = streamMsgId;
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
      reqId === aiCopilotRuntime.chatSeq &&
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
          ...(options?.githubEnabled !== undefined ? { githubEnabled: options.githubEnabled } : {}),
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
          onReplace: (payload) => {
            if (!isCurrentChat()) return;
            streamedText = payload.text;
            set((state) => ({
              messages: state.messages.map((msg) =>
                msg.id === currentAssistantId
                  ? { ...msg, text: payload.text, isStreaming: true }
                  : msg
              ),
              thinkingStep: "Verifying sources and rewriting response…",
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
                      githubReferences: payload.githubReferences ?? [],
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
            aiCopilotRuntime.activeStreamMessageId = null;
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
            aiCopilotRuntime.activeStreamMessageId = null;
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
      aiCopilotRuntime.activeStreamMessageId = null;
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
      if (aiCopilotRuntime.chatAbortController === controller) {
        aiCopilotRuntime.chatAbortController = null;
      }
      if (aiCopilotRuntime.activeStreamMessageId === currentAssistantId) {
        aiCopilotRuntime.activeStreamMessageId = null;
      }
    }
  },

  cancelStream: () => {
    const streamId = aiCopilotRuntime.activeStreamMessageId;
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
});
