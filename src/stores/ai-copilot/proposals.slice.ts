import { aiApi } from "@/apis/ai.api";
import { boardApi } from "@/apis/board.api";
import { cardCoreApi } from "@/apis/card";
import { listApi } from "@/apis/list.api";
import {
  canonicalizeDecisionSignature,
  generateIdempotencyKey,
  mapProposalError,
} from "@/components/ai-copilot/proposal-utils";
import { useAuthStore } from "@/stores/auth.store";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import type {
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
  AiProposalUpdatedEventPayload,
} from "@/types/ai";
import {
  aiCopilotRuntime,
  type AiCopilotSliceCreator,
  type DecideProposalOutcome,
} from "./types";

export interface ProposalsSlice {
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
}

export const createProposalsSlice: AiCopilotSliceCreator<ProposalsSlice> = (set, get) => ({
  loadPendingProposals: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++aiCopilotRuntime.proposalsSeq;
    try {
      const items = await aiApi.listProposals(boardId, "PENDING");
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.proposalsSeq ||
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
    const reqId = ++aiCopilotRuntime.allProposalsSeq;
    set({ isLoadingProposals: true });
    try {
      const items = await aiApi.listProposals(boardId, status === "ALL" ? undefined : status);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== aiCopilotRuntime.allProposalsSeq ||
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
      if (isCurrentAuthSession(session) && reqId === aiCopilotRuntime.allProposalsSeq) {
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
    const reqId = ++aiCopilotRuntime.metaSeq;
    const [listsRes, membersRes, cardsRes] = await Promise.allSettled([
      listApi.getBoardLists(boardId, { includeArchived: false }),
      boardApi.getBoardMembers(boardId),
      cardCoreApi.getBoardCards(boardId, { includeArchived: false }),
    ]);

    if (
      !isCurrentAuthSession(session) ||
      reqId !== aiCopilotRuntime.metaSeq ||
      get().activeBoardId !== boardId
    ) {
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
    const epoch = aiCopilotRuntime.decideEpoch;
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
        epoch !== aiCopilotRuntime.decideEpoch ||
        get().activeBoardId !== boardId
      ) {
        return { ok: false };
      }

      aiCopilotRuntime.recentlySelfDecidedIds.add(proposalId);
      setTimeout(() => aiCopilotRuntime.recentlySelfDecidedIds.delete(proposalId), 5_000);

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
        epoch !== aiCopilotRuntime.decideEpoch ||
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
      aiCopilotRuntime.recentlySelfDecidedIds.has(payload.proposalId);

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
});
