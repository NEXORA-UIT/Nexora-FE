import * as React from "react";
import { toast } from "sonner";
import { boardApi, cardApi, listApi } from "@/apis";
import { associateCardsWithLists } from "@/mappers/card.mapper";
import { filterCards, filterCardsByQuery, getUserFacingApiError } from "@/utils";
import type {
  BoardCardFilters,
  BoardDetail,
  KanbanCard,
  KanbanList,
  UpdateBoardRequest,
} from "@/types";
import { useBoardCardMutations, useCardSubEntities } from "./board";
import { useBoardRealtime } from "@/providers/realtime-hooks";
import { getAuthSessionGeneration } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";

const subscribeToAuthSession = (onChange: () => void) => useAuthStore.subscribe(() => onChange());

const getHttpStatus = (error: unknown): number | undefined =>
  typeof error === "object" && error !== null && "status" in error
    ? (error as { status?: number }).status
    : undefined;

export function useBoardDetail(boardId?: string) {
  const sessionGeneration = React.useSyncExternalStore(
    subscribeToAuthSession,
    getAuthSessionGeneration,
    getAuthSessionGeneration
  );
  const [board, setBoard] = React.useState<BoardDetail | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [refreshError, setRefreshError] = React.useState<string | null>(null);
  const [boardRefreshVersion, setBoardRefreshVersion] = React.useState(0);
  const [dependenciesSync, setDependenciesSync] = React.useState<{
    cardId: string;
    seq: number;
  } | null>(null);
  const handleDependenciesChanged = React.useCallback((cardId: string) => {
    setDependenciesSync((prev) => ({ cardId, seq: (prev?.seq ?? 0) + 1 }));
  }, []);
  const loadRequestIdRef = React.useRef(0);
  const refreshRequestIdRef = React.useRef(0);
  const snapshotRequestSequenceRef = React.useRef(0);
  const lastAppliedSnapshotRequestSequenceRef = React.useRef(0);
  const snapshotBarrierGenerationRef = React.useRef(0);
  const loadedBoardIdRef = React.useRef<string | undefined>(undefined);
  const loadedSessionGenerationRef = React.useRef(sessionGeneration);
  const boardIdRef = React.useRef(boardId);
  const boardMutationVersionRef = React.useRef(0);
  const boardMutationCountRef = React.useRef(0);
  const pendingRefreshAfterMutationRef = React.useRef(false);
  const refreshBoardRef = React.useRef<() => Promise<void>>(async () => undefined);
  boardIdRef.current = boardId;

  // Search & View tab state
  const [searchQuery, setSearchQuery] = React.useState<string>("");
  const [cardFilters, setCardFilters] = React.useState<BoardCardFilters>({
    statusGroup: "ALL",
    priority: "ALL",
    assigneeIds: [],
    dueDate: "ALL",
    labelIds: [],
  });
  const [serverFilteredCardIds, setServerFilteredCardIds] = React.useState<Set<string> | null>(
    null
  );
  const cardFilterRequestId = React.useRef(0);
  const [activeView, setActiveView] = React.useState<"board" | "list" | "calendar" | "planning">("board");

  // Selected Card for Drawer
  const [selectedCardId, setSelectedCardId] = React.useState<string | null>(null);
  const boardRef = React.useRef<BoardDetail | null>(board);
  const selectedCardIdRef = React.useRef(selectedCardId);
  boardRef.current = board;
  selectedCardIdRef.current = selectedCardId;

  const fetchBoardSnapshot = React.useCallback(async (targetBoardId: string) => {
    const [boardData, allLists, members, boardLabels] = await Promise.all([
      boardApi.getBoard(targetBoardId),
      listApi.getBoardLists(targetBoardId, { includeArchived: true }),
      boardApi.getBoardMembers(targetBoardId),
      cardApi.getBoardLabels(targetBoardId),
    ]);
    const allCards = await cardApi.getBoardCards(targetBoardId, undefined, members);
    const activeLists = allLists.filter((list) => list.status === "ACTIVE");
    const archivedListsCount = allLists.filter((list) => list.status === "ARCHIVED").length;
    const { lists: populatedLists } = associateCardsWithLists(activeLists, allCards);
    const selectedId = selectedCardIdRef.current;
    const previousSelectedCard =
      selectedId && boardRef.current?.id === targetBoardId
        ? boardRef.current.lists
            .flatMap((list) => list.cards)
            .find((card) => card.id === selectedId)
        : undefined;
    const refreshedLists = previousSelectedCard
      ? populatedLists.map((list) => ({
          ...list,
          cards: list.cards.map((card) =>
            card.id === previousSelectedCard.id
              ? {
                  ...card,
                  checklist: previousSelectedCard.checklist,
                  dependencies: previousSelectedCard.dependencies,
                  attachments: previousSelectedCard.attachments,
                  comments: previousSelectedCard.comments,
                }
              : card
          ),
        }))
      : populatedLists;

    return {
      id: boardData.id,
      workspaceId: boardData.workspaceId,
      name: boardData.name || boardData.title,
      description: boardData.description,
      status: boardData.status === "active" ? "ACTIVE" : "ARCHIVED",
      coverColor: boardData.coverColor ?? null,
      coverUrl: boardData.coverUrl ?? null,
      backgroundUrl: boardData.backgroundUrl ?? null,
      backgroundPreset: boardData.backgroundPreset ?? null,
      members,
      labels: boardLabels,
      lists: refreshedLists,
      archivedListsCount,
      createdAt: boardData.createdAt,
      updatedAt: boardData.updatedAt,
    } satisfies BoardDetail;
  }, []);

  const isCurrentBoardContext = React.useCallback(
    (requestedBoardId: string, requestedSessionGeneration: number) =>
      requestedBoardId === boardIdRef.current &&
      requestedSessionGeneration === getAuthSessionGeneration(),
    []
  );

  const finishBoardMutation = React.useCallback(() => {
    boardMutationCountRef.current = Math.max(0, boardMutationCountRef.current - 1);
    if (boardMutationCountRef.current === 0 && pendingRefreshAfterMutationRef.current) {
      pendingRefreshAfterMutationRef.current = false;
      void refreshBoardRef.current();
    }
  }, []);

  const beginBoardMutation = React.useCallback(() => {
    boardMutationVersionRef.current += 1;
    boardMutationCountRef.current += 1;
  }, []);

  const setBoardFromMutation = React.useCallback<
    React.Dispatch<React.SetStateAction<BoardDetail | null>>
  >((nextBoard) => {
    boardMutationVersionRef.current += 1;
    setBoard(nextBoard);
  }, []);

  const refreshBoard = React.useCallback(async () => {
    const targetBoardId = boardId;
    const requestedSessionGeneration = sessionGeneration;
    if (!targetBoardId) {
      setRefreshError(null);
      setBoard(null);
      setSelectedCardId(null);
      setError("Board ID is required");
      setIsLoading(false);
      return;
    }

    if (boardMutationCountRef.current > 0) {
      pendingRefreshAfterMutationRef.current = true;
      setRefreshError(null);
      return;
    }

    const requestId = ++refreshRequestIdRef.current;
    const snapshotRequestSequence = ++snapshotRequestSequenceRef.current;
    const snapshotBarrierGeneration = snapshotBarrierGenerationRef.current;
    const mutationVersion = boardMutationVersionRef.current;
    setRefreshError(null);
    try {
      const refreshedBoard = await fetchBoardSnapshot(targetBoardId);
      if (
        requestId !== refreshRequestIdRef.current ||
        snapshotBarrierGeneration !== snapshotBarrierGenerationRef.current ||
        !isCurrentBoardContext(targetBoardId, requestedSessionGeneration)
      ) {
        return;
      }
      if (mutationVersion !== boardMutationVersionRef.current) {
        pendingRefreshAfterMutationRef.current = true;
        if (boardMutationCountRef.current === 0) {
          pendingRefreshAfterMutationRef.current = false;
          void refreshBoardRef.current();
        }
        return;
      }
      if (snapshotRequestSequence < lastAppliedSnapshotRequestSequenceRef.current) return;
      if (refreshedBoard.id !== targetBoardId) return;
      lastAppliedSnapshotRequestSequenceRef.current = snapshotRequestSequence;
      setBoard(refreshedBoard);
      setBoardRefreshVersion((version) => version + 1);
      setError(null);
      setRefreshError(null);
    } catch (err) {
      if (
        requestId !== refreshRequestIdRef.current ||
        snapshotBarrierGeneration !== snapshotBarrierGenerationRef.current ||
        !isCurrentBoardContext(targetBoardId, requestedSessionGeneration)
      ) {
        return;
      }
      const status = getHttpStatus(err);
      const message = getUserFacingApiError(err, "Could not refresh this board.");
      if (status === 401 || status === 403 || status === 404) {
        snapshotBarrierGenerationRef.current += 1;
        setBoard(null);
        setSelectedCardId(null);
        setError(message);
        setRefreshError(null);
      } else if (boardRef.current?.id === targetBoardId) {
        setError(null);
        setRefreshError(message);
      } else {
        setRefreshError(message);
      }
    }
  }, [boardId, fetchBoardSnapshot, isCurrentBoardContext, sessionGeneration]);
  refreshBoardRef.current = refreshBoard;

  const loadBoard = React.useCallback(async () => {
    const requestId = ++loadRequestIdRef.current;
    const snapshotRequestSequence = ++snapshotRequestSequenceRef.current;
    const snapshotBarrierGeneration = snapshotBarrierGenerationRef.current;
    if (!boardId) {
      setBoard(null);
      setSelectedCardId(null);
      setError("Board ID is required");
      setRefreshError(null);
      setIsLoading(false);
      return;
    }

    if (
      loadedBoardIdRef.current !== boardId ||
      loadedSessionGenerationRef.current !== sessionGeneration
    ) {
      loadedBoardIdRef.current = boardId;
      loadedSessionGenerationRef.current = sessionGeneration;
      setBoard(null);
      setSelectedCardId(null);
    }
    setIsLoading(true);
    setError(null);
    setRefreshError(null);
    try {
      const loadedBoard = await fetchBoardSnapshot(boardId);
      if (
        requestId !== loadRequestIdRef.current ||
        snapshotBarrierGeneration !== snapshotBarrierGenerationRef.current ||
        !isCurrentBoardContext(boardId, sessionGeneration)
      ) {
        return;
      }
      if (snapshotRequestSequence < lastAppliedSnapshotRequestSequenceRef.current) return;
      if (loadedBoard.id !== boardId) return;
      lastAppliedSnapshotRequestSequenceRef.current = snapshotRequestSequence;
      setBoard(loadedBoard);
      setBoardRefreshVersion((version) => version + 1);
      setError(null);
      setRefreshError(null);
    } catch (err) {
      if (
        requestId !== loadRequestIdRef.current ||
        snapshotBarrierGeneration !== snapshotBarrierGenerationRef.current ||
        !isCurrentBoardContext(boardId, sessionGeneration) ||
        snapshotRequestSequence < lastAppliedSnapshotRequestSequenceRef.current
      ) {
        return;
      }
      const status = getHttpStatus(err);
      if (status === 401 || status === 403 || status === 404) {
        snapshotBarrierGenerationRef.current += 1;
      }
      setBoard(null);
      setSelectedCardId(null);
      setError(getUserFacingApiError(err, "Failed to load board"));
    } finally {
      if (
        requestId === loadRequestIdRef.current &&
        isCurrentBoardContext(boardId, sessionGeneration)
      ) {
        setIsLoading(false);
      }
    }
  }, [boardId, fetchBoardSnapshot, isCurrentBoardContext, sessionGeneration]);

  React.useEffect(() => {
    void loadBoard();
  }, [loadBoard]);

  const realtime = useBoardRealtime(boardId, refreshBoard);

  React.useEffect(() => {
    if (!board || !boardId) return;
    const query = searchQuery.trim();
    const hasServerFilters = Boolean(
      query ||
      cardFilters.statusGroup !== "ALL" ||
      cardFilters.assigneeIds.length > 0 ||
      cardFilters.labelIds.length > 0 ||
      cardFilters.dueDate === "OVERDUE"
    );
    const requestId = ++cardFilterRequestId.current;
    if (!hasServerFilters) {
      setServerFilteredCardIds(null);
      return;
    }

    const timeout = window.setTimeout(
      () => {
        void cardApi
          .getBoardCards(
            boardId,
            {
              q: query || undefined,
              statusGroup: cardFilters.statusGroup === "ALL" ? undefined : cardFilters.statusGroup,
              isOverdue: cardFilters.dueDate === "OVERDUE" ? true : undefined,
              assigneeId: cardFilters.assigneeIds.length ? cardFilters.assigneeIds : undefined,
              labelId: cardFilters.labelIds.length ? cardFilters.labelIds : undefined,
            },
            board.members
          )
          .then((cards) => {
            if (requestId === cardFilterRequestId.current) {
              setServerFilteredCardIds(new Set(cards.map((card) => card.id)));
            }
          })
          .catch(() => {
            if (requestId === cardFilterRequestId.current) {
              setServerFilteredCardIds(null);
              toast.error("Could not apply filters to this Board.");
            }
          });
      },
      query ? 250 : 0
    );

    return () => window.clearTimeout(timeout);
  }, [board, boardId, cardFilters, searchQuery]);

  // Apply server filters first, then filters the server does not support.
  const filteredLists = React.useMemo<KanbanList[]>(() => {
    if (!board) return [];
    return board.lists.map((list) => ({
      ...list,
      cards: filterCards(
        filterCardsByQuery(
          list.cards.filter((card) => !serverFilteredCardIds || serverFilteredCardIds.has(card.id)),
          serverFilteredCardIds ? "" : searchQuery
        ),
        serverFilteredCardIds && cardFilters.dueDate === "OVERDUE"
          ? { ...cardFilters, statusGroup: "ALL", assigneeIds: [], labelIds: [], dueDate: "ALL" }
          : serverFilteredCardIds
            ? { ...cardFilters, statusGroup: "ALL", assigneeIds: [], labelIds: [] }
            : cardFilters
      ),
    }));
  }, [board, searchQuery, cardFilters, serverFilteredCardIds]);

  // Derived selected card memoized from current board.lists
  const selectedCard = React.useMemo<KanbanCard | null>(() => {
    if (!board || !selectedCardId) return null;
    for (const list of board.lists) {
      const card = list.cards.find((c) => c.id === selectedCardId);
      if (card) return card;
    }
    return null;
  }, [board, selectedCardId]);

  const handleSelectCard = React.useCallback((cardOrId: KanbanCard | string) => {
    const id = typeof cardOrId === "string" ? cardOrId : cardOrId.id;
    setSelectedCardId(id);
  }, []);

  const handleCloseCardDetail = React.useCallback(() => {
    setSelectedCardId(null);
  }, []);

  // Derived all board cards for planning and dependency picker
  const allBoardCards = React.useMemo<KanbanCard[]>(() => {
    if (!board) return [];
    return board.lists.flatMap((l) => l.cards);
  }, [board]);

  // Modular Board Canvas & Card Mutations
  const mutations = useBoardCardMutations({
    boardId,
    board,
    setBoard: setBoardFromMutation,
    reloadBoard: refreshBoard,
    onMutationStart: beginBoardMutation,
    onMutationEnd: finishBoardMutation,
    selectedCardId,
    setSelectedCardId,
  });

  // Modular Card Sub-Entities (tasks, assignments, labels, comments, attachments, dependencies)
  const subEntities = useCardSubEntities({
    selectedCardId,
    board,
    setBoard: setBoardFromMutation,
    refreshVersion: boardRefreshVersion,
    onDependenciesChanged: handleDependenciesChanged,
  });

  const handleUpdateBoard = React.useCallback(
    async (payload: UpdateBoardRequest) => {
      if (!boardId) return;
      const requestSessionGeneration = getAuthSessionGeneration();
      beginBoardMutation();
      try {
        const updated = await boardApi.updateBoard(boardId, payload);
        if (requestSessionGeneration !== getAuthSessionGeneration()) return;
        setBoardFromMutation((prev) =>
          prev && prev.id === boardId
            ? {
                ...prev,
                name: updated.name,
                description: updated.description ?? null,
                coverColor: updated.coverColor ?? null,
                coverUrl: updated.coverUrl ?? null,
                backgroundUrl:
                  updated.backgroundUrl !== undefined
                    ? updated.backgroundUrl
                    : payload.backgroundUrl !== undefined
                      ? payload.backgroundUrl
                      : prev.backgroundUrl,
                backgroundPreset:
                  updated.backgroundPreset !== undefined
                    ? updated.backgroundPreset
                    : payload.backgroundPreset !== undefined
                      ? payload.backgroundPreset
                      : prev.backgroundPreset,
              }
            : prev
        );
      } finally {
        finishBoardMutation();
      }
    },
    [beginBoardMutation, boardId, finishBoardMutation, setBoardFromMutation]
  );

  const handleUploadBoardCover = React.useCallback(
    async (file: File): Promise<string | null> => {
      if (!boardId) return null;
      const requestSessionGeneration = getAuthSessionGeneration();
      beginBoardMutation();
      try {
        const media = await boardApi.uploadBoardCover(boardId, file);
        if (requestSessionGeneration !== getAuthSessionGeneration()) return null;
        setBoardFromMutation((prev) =>
          prev && prev.id === boardId
            ? {
                ...prev,
                coverUrl: media.coverUrl,
              }
            : prev
        );
        return media.coverUrl;
      } finally {
        finishBoardMutation();
      }
    },
    [beginBoardMutation, boardId, finishBoardMutation, setBoardFromMutation]
  );

  const handleDeleteBoardCover = React.useCallback(async () => {
    if (!boardId) return;
    const requestSessionGeneration = getAuthSessionGeneration();
    beginBoardMutation();
    try {
      const media = await boardApi.deleteBoardCover(boardId);
      if (requestSessionGeneration !== getAuthSessionGeneration()) return;
      setBoardFromMutation((prev) =>
        prev && prev.id === boardId
          ? {
              ...prev,
              coverUrl: media.coverUrl,
            }
          : prev
      );
    } finally {
      finishBoardMutation();
    }
  }, [beginBoardMutation, boardId, finishBoardMutation, setBoardFromMutation]);

  const handleUploadBoardBackground = React.useCallback(
    async (file: File): Promise<string | null> => {
      if (!boardId) return null;
      const requestSessionGeneration = getAuthSessionGeneration();
      beginBoardMutation();
      try {
        const media = await boardApi.uploadBoardBackground(boardId, file);
        if (requestSessionGeneration !== getAuthSessionGeneration()) return null;
        setBoardFromMutation((prev) =>
          prev && prev.id === boardId
            ? {
                ...prev,
                backgroundUrl: media.backgroundUrl,
                backgroundPreset: media.backgroundPreset ?? prev.backgroundPreset,
              }
            : prev
        );
        return media.backgroundUrl;
      } finally {
        finishBoardMutation();
      }
    },
    [beginBoardMutation, boardId, finishBoardMutation, setBoardFromMutation]
  );

  const handleDeleteBoardBackground = React.useCallback(async () => {
    if (!boardId) return;
    const requestSessionGeneration = getAuthSessionGeneration();
    beginBoardMutation();
    try {
      const media = await boardApi.deleteBoardBackground(boardId);
      if (requestSessionGeneration !== getAuthSessionGeneration()) return;
      setBoardFromMutation((prev) =>
        prev && prev.id === boardId
          ? {
              ...prev,
              backgroundUrl: media.backgroundUrl,
              backgroundPreset: media.backgroundPreset ?? prev.backgroundPreset,
            }
          : prev
      );
    } finally {
      finishBoardMutation();
    }
  }, [beginBoardMutation, boardId, finishBoardMutation, setBoardFromMutation]);

  return {
    handleUpdateBoard,
    handleUploadBoardCover,
    handleDeleteBoardCover,
    handleUploadBoardBackground,
    handleDeleteBoardBackground,
    board,
    filteredLists,
    allBoardCards,
    isLoading,
    error,
    reload: board ? refreshBoard : loadBoard,
    realtimeConnected: realtime.isJoined,
    realtime,
    refreshError,
    boardRefreshVersion,
    dependenciesSync,

    // Controls
    searchQuery,
    setSearchQuery,
    cardFilters,
    setCardFilters,
    activeView,
    setActiveView,

    // Card Detail Selection
    selectedCardId,
    selectedCard,
    handleSelectCard,
    handleCloseCardDetail,

    // Operations
    ...mutations,

    // Sub-entities
    ...subEntities,
  };
}
