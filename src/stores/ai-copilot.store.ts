import { create } from "zustand";
import { subscribeAuthSessionChange } from "@/utils/auth-session-generation";
import { createChatSlice } from "./ai-copilot/chat.slice";
import { createConversationsSlice } from "./ai-copilot/conversations.slice";
import { createProposalsSlice } from "./ai-copilot/proposals.slice";
import {
  abortActiveStream,
  aiCopilotRuntime,
  initialAiCopilotState,
  type AiCopilotStoreState,
} from "./ai-copilot/types";

export { formatAiErrorMessage } from "./ai-copilot/helpers";
export type {
  AiCopilotStoreState,
  BoardProposalMeta,
  DecideProposalOutcome,
  WikiCopilotContext,
} from "./ai-copilot/types";

export const useAiCopilotStore = create<AiCopilotStoreState>((set, get, store) => ({
  ...initialAiCopilotState,
  ...createConversationsSlice(set, get, store),
  ...createChatSlice(set, get, store),
  ...createProposalsSlice(set, get, store),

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
      aiCopilotRuntime.conversationsSeq += 1;
      aiCopilotRuntime.messagesSeq += 1;
      aiCopilotRuntime.proposalsSeq += 1;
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
    aiCopilotRuntime.conversationsSeq += 1;
    aiCopilotRuntime.messagesSeq += 1;
    aiCopilotRuntime.proposalsSeq += 1;
    set({
      ...initialAiCopilotState,
      isOpen: get().isOpen,
    });
  },

  setWikiContext: (ctx) => {
    set({
      wikiContext: ctx,
      scopeMode: ctx?.snippet ? "selected_text" : ctx ? "page" : get().activeBoardId ? "board" : "workspace",
    });
  },

  setScopeMode: (mode) => {
    set({ scopeMode: mode });
  },

  clearWikiContext: () => {
    set({
      wikiContext: null,
      scopeMode: get().activeBoardId ? "board" : "workspace",
    });
  },

  openDrawerWithWikiContext: (ctx, boardId) => {
    set({
      wikiContext: ctx,
      scopeMode: ctx.snippet ? "selected_text" : "page",
      isOpen: true,
    });
    if (boardId && boardId !== get().activeBoardId) {
      get().setActiveBoardId(boardId);
    } else if (
      boardId &&
      !get().isLoadingConversations &&
      get().conversations.length === 0
    ) {
      void get().loadConversations(boardId);
      void get().loadPendingProposals(boardId);
    }
  },

  clearAiDisabledMessage: () => set({ aiDisabledMessage: null }),

  resetStore: () => {
    abortActiveStream();
    aiCopilotRuntime.conversationsSeq += 1;
    aiCopilotRuntime.messagesSeq += 1;
    aiCopilotRuntime.proposalsSeq += 1;
    aiCopilotRuntime.allProposalsSeq += 1;
    aiCopilotRuntime.metaSeq += 1;
    aiCopilotRuntime.decideEpoch += 1;
    aiCopilotRuntime.recentlySelfDecidedIds.clear();
    set({ ...initialAiCopilotState });
  },
}));

subscribeAuthSessionChange(() => {
  useAiCopilotStore.getState().resetStore();
});
