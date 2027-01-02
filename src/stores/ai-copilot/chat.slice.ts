import { ApiError } from "@/apis/client";
import { aiApi, normalizeAiCitation } from "@/apis/ai.api";
import { wikiApi } from "@/apis/wiki.api";
import { useWorkspaceStore } from "@/stores/workspace.store";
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
    const wikiContext = get().wikiContext;
    const currentScopeMode = get().scopeMode;
    const workspaceId = useWorkspaceStore.getState().activeWorkspaceId;
    const trimmed = question.trim();
    if (!trimmed) return;

    // Route to Workspace Wiki RAG when wikiContext is attached, workspace scope is chosen, or no board is selected
    if (wikiContext || !targetBoardId || currentScopeMode === "workspace") {
      if (!workspaceId) {
        set({
          chatError: "Select a workspace or board before asking AI Copilot.",
        });
        return;
      }

      const session = captureAuthSession();
      abortActiveStream();
      const reqId = aiCopilotRuntime.chatSeq;
      const timestamp = formatMessageTime();
      const userMsgId = `user-${Date.now()}-${reqId}`;
      const streamMsgId = `stream-${reqId}`;
      const includeSnippet = currentScopeMode === "selected_text" && Boolean(wikiContext?.snippet);
      const ragQuestion = includeSnippet && wikiContext
        ? `Regarding "${wikiContext.title}":\n> ${wikiContext.snippet}\n\n${trimmed}`
        : trimmed;

      set((state) => ({
        messages: [
          ...state.messages,
          { id: userMsgId, sender: "user", text: trimmed, timestamp, isPersisted: false },
          {
            id: streamMsgId,
            sender: "assistant",
            text: "",
            timestamp,
            status: "answered",
            isStreaming: true,
            isPersisted: false,
          },
        ],
        isThinking: true,
        thinkingStep: "Searching workspace wiki...",
        chatError: null,
        lastFailedPrompt: null,
        aiDisabledMessage: null,
      }));

      try {
        const scopePayload =
          currentScopeMode === "selected_text"
            ? {
                ...(wikiContext?.snippet ? { selectedText: wikiContext.snippet } : {}),
                ...(wikiContext?.pageId ? { pageId: wikiContext.pageId } : {}),
                ...(wikiContext?.pageVersion ? { pageVersion: wikiContext.pageVersion } : {}),
              }
            : currentScopeMode === "page"
              ? {
                  ...(wikiContext?.pageId ? { pageId: wikiContext.pageId } : {}),
                  ...(wikiContext?.pageVersion ? { pageVersion: wikiContext.pageVersion } : {}),
                }
              : currentScopeMode === "board"
                ? {
                    ...(targetBoardId ? { boardId: targetBoardId } : {}),
                  }
                : {};

        const res = await wikiApi.queryRag(workspaceId, {
          question: ragQuestion,
          scopeMode: currentScopeMode,
          ...scopePayload,
        });
        if (!isCurrentAuthSession(session) || reqId !== aiCopilotRuntime.chatSeq) return;
        const citations = (res.citations ?? [])
          .map((cit, idx) => normalizeAiCitation(cit, idx))
          .filter((cit): cit is NonNullable<typeof cit> => Boolean(cit));
        const isNoEvidence =
          res.status === "insufficient_evidence" || res.errorCode === "NO_EVIDENCE";
        set((state) => ({
          messages: state.messages.map((msg) =>
            msg.id === streamMsgId
              ? {
                  ...msg,
                  text: isNoEvidence
                    ? res.answer || "Insufficient evidence in the selected scope."
                    : res.answer || "No relevant wiki content found.",
                  status: isNoEvidence ? "insufficient_evidence" : "answered",
                  citations,
                  isStreaming: false,
                }
              : msg
          ),
          isThinking: false,
          thinkingStep: null,
        }));
      } catch (err) {
        if (!isCurrentAuthSession(session) || reqId !== aiCopilotRuntime.chatSeq) return;
        const isOffline =
          err instanceof ApiError && (err.status === 503 || err.code === "AI_OFFLINE");
        set((state) => ({
          messages: state.messages.map((msg) =>
            msg.id === streamMsgId
              ? { ...msg, status: "error", isStreaming: false }
              : msg
          ),
          isThinking: false,
          thinkingStep: null,
          chatError: isOffline
            ? "Dịch vụ AI tạm thời gián đoạn — bạn vẫn đọc, sửa và tìm kiếm Wiki bình thường."
            : formatAiErrorMessage(err, "Failed to query workspace wiki."),
        }));
      }
      return;
    }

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
