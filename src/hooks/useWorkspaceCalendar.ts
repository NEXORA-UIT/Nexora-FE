import * as React from "react";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { cardApi } from "@/apis/card.api";
import { planningApi } from "@/apis/planning.api";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { Board, BoardListViewListDto, KanbanList } from "@/types";
import { mapWithConcurrency } from "@/utils";
import { getUserFacingApiError } from "@/utils/api-error-message";

const MAX_PARALLEL_REQUESTS = 5;

function toKanbanLists(
  listDtos: BoardListViewListDto[],
  blockedCardIds: ReadonlySet<string>
): KanbanList[] {
  return listDtos.map((list) => ({
    id: list.id,
    boardId: list.boardId,
    name: list.name,
    category: list.statusGroup,
    position: list.position,
    status: "ACTIVE",
    createdAt: "",
    updatedAt: "",
    cards: list.cards.map((card) => ({
      id: card.id,
      listId: card.listId,
      boardId: card.boardId,
      code: card.cardKey,
      title: card.title,
      description: card.description ?? undefined,
      startDate: card.startDate,
      dueDate: card.dueDate,
      priority: card.priority,
      position: card.position,
      status: "ACTIVE",
      statusGroup: card.statusGroup,
      assignees: [],
      assigneeIds: card.assigneeIds,
      labels: [],
      tasksCount: 0,
      completedTasksCount: 0,
      isBlocked: blockedCardIds.has(card.id),
      createdAt: "",
      updatedAt: "",
    })),
  }));
}

export function useWorkspaceCalendar() {
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const workspace = React.useMemo(
    () => workspaces.find((candidate) => candidate.id === activeWorkspaceId) ?? null,
    [workspaces, activeWorkspaceId]
  );
  const [boards, setBoards] = React.useState<Board[]>([]);
  const [lists, setLists] = React.useState<KanbanList[]>([]);
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [partialFailureCount, setPartialFailureCount] = React.useState(0);
  const loadRequestRef = React.useRef(0);
  const activeWorkspaceIdRef = React.useRef(activeWorkspaceId);
  const prevWorkspaceIdRef = React.useRef<string | null>(activeWorkspaceId);
  const mutationVersionByWorkspaceRef = React.useRef<Map<string, number>>(new Map());
  const cardPatchesByWorkspaceRef = React.useRef<
    Map<
      string,
      Map<
        string,
        {
          version: number;
          patch: { startDate: string | null; dueDate: string | null; updatedAt: string };
        }
      >
    >
  >(new Map());
  activeWorkspaceIdRef.current = activeWorkspaceId;

  const recordCardPatch = React.useCallback(
    (
      workspaceId: string,
      cardId: string,
      patch: { startDate: string | null; dueDate: string | null; updatedAt: string }
    ) => {
      const nextVersion = (mutationVersionByWorkspaceRef.current.get(workspaceId) ?? 0) + 1;
      mutationVersionByWorkspaceRef.current.set(workspaceId, nextVersion);
      let wsPatches = cardPatchesByWorkspaceRef.current.get(workspaceId);
      if (!wsPatches) {
        wsPatches = new Map();
        cardPatchesByWorkspaceRef.current.set(workspaceId, wsPatches);
      }
      wsPatches.set(cardId, { version: nextVersion, patch });
    },
    []
  );

  const patchCardDates = React.useCallback(
    (
      cardId: string,
      patch: { startDate: string | null; dueDate: string | null; updatedAt: string }
    ) => {
      setLists((prev) =>
        prev.map((list) => {
          if (!list.cards.some((card) => card.id === cardId)) return list;
          return {
            ...list,
            cards: list.cards.map((card) =>
              card.id === cardId ? { ...card, ...patch } : card
            ),
          };
        })
      );
    },
    []
  );

  const reload = React.useCallback(async () => {
    const requestId = ++loadRequestRef.current;
    const workspaceIdAtStart = activeWorkspaceId;
    const isWorkspaceSwitch = prevWorkspaceIdRef.current !== workspaceIdAtStart;
    prevWorkspaceIdRef.current = workspaceIdAtStart;
    const mutationVersionAtStart = workspaceIdAtStart
      ? (mutationVersionByWorkspaceRef.current.get(workspaceIdAtStart) ?? 0)
      : 0;
    if (!workspaceIdAtStart) {
      setBoards([]);
      setLists([]);
      setError("Select a workspace to view its calendar.");
      setIsLoading(false);
      return;
    }

    // Clear previous workspace data only on workspace switch so concurrent same-workspace saves stay visible.
    if (isWorkspaceSwitch) {
      setBoards([]);
      setLists([]);
    }
    setIsLoading(true);
    setError(null);
    setPartialFailureCount(0);
    try {
      const workspaceBoards = await boardApi.getBoards(workspaceIdAtStart);
      if (
        requestId !== loadRequestRef.current ||
        activeWorkspaceIdRef.current !== workspaceIdAtStart
      ) {
        return;
      }
      setBoards(workspaceBoards);

      let failures = 0;
      const boardLists = await mapWithConcurrency(
        workspaceBoards,
        MAX_PARALLEL_REQUESTS,
        async (board) => {
          const [listViewResult, calendarResult] = await Promise.allSettled([
            planningApi.getBoardListView(board.id),
            planningApi.getBoardCalendar(board.id),
          ]);
          if (listViewResult.status === "rejected") {
            failures += 1;
            return [];
          }
          const blockedCardIds = new Set<string>();
          if (calendarResult.status === "fulfilled") {
            for (const entry of calendarResult.value) {
              if (entry.dependencyWarnings.length > 0) {
                blockedCardIds.add(entry.id);
              }
            }
          }
          return toKanbanLists(listViewResult.value, blockedCardIds);
        }
      );
      if (
        requestId !== loadRequestRef.current ||
        activeWorkspaceIdRef.current !== workspaceIdAtStart
      ) {
        return;
      }
      const wsPatches = cardPatchesByWorkspaceRef.current.get(workspaceIdAtStart);
      let nextLists = boardLists.flat();
      if (wsPatches && wsPatches.size > 0) {
        const newerPatches = new Map<
          string,
          { startDate: string | null; dueDate: string | null; updatedAt: string }
        >();
        for (const [cardId, entry] of wsPatches.entries()) {
          if (entry.version > mutationVersionAtStart) {
            newerPatches.set(cardId, entry.patch);
          } else {
            wsPatches.delete(cardId);
          }
        }
        if (newerPatches.size > 0) {
          nextLists = nextLists.map((list) => {
            if (!list.cards.some((card) => newerPatches.has(card.id))) return list;
            return {
              ...list,
              cards: list.cards.map((card) => {
                const patch = newerPatches.get(card.id);
                return patch ? { ...card, ...patch } : card;
              }),
            };
          });
        }
      }
      setLists(nextLists);
      setPartialFailureCount(failures);
    } catch (cause) {
      if (requestId !== loadRequestRef.current) return;
      setBoards([]);
      setLists([]);
      setError(getUserFacingApiError(cause, "Could not load the workspace calendar."));
    } finally {
      if (requestId === loadRequestRef.current) {
        setIsLoading(false);
      }
    }
  }, [activeWorkspaceId]);

  const scheduleCardDates = React.useCallback(
    async (
      cardId: string,
      dates: { startDate: string | null; dueDate: string | null }
    ): Promise<boolean> => {
      const originWorkspaceId = activeWorkspaceIdRef.current;
      const fresh = await cardApi.getCardById(cardId);
      // Guard against silently clobbering concurrent schedules since list-view omits updatedAt.
      if (fresh.startDate || fresh.dueDate) {
        const patch = {
          startDate: fresh.startDate ?? null,
          dueDate: fresh.dueDate ?? null,
          updatedAt: fresh.updatedAt,
        };
        if (originWorkspaceId) recordCardPatch(originWorkspaceId, cardId, patch);
        if (activeWorkspaceIdRef.current === originWorkspaceId) {
          patchCardDates(cardId, patch);
          toast.warning("This card was already scheduled by someone else. Calendar updated.");
        }
        return false;
      }
      const updated = await cardApi.updateCard(cardId, {
        startDate: dates.startDate,
        dueDate: dates.dueDate,
        updatedAt: fresh.updatedAt,
      });
      const patch = {
        startDate: updated.startDate ?? dates.startDate,
        dueDate: updated.dueDate ?? dates.dueDate,
        updatedAt: updated.updatedAt || fresh.updatedAt,
      };
      if (originWorkspaceId) recordCardPatch(originWorkspaceId, cardId, patch);
      if (activeWorkspaceIdRef.current === originWorkspaceId) {
        patchCardDates(cardId, patch);
      }
      return true;
    },
    [recordCardPatch, patchCardDates]
  );

  React.useEffect(() => {
    void reload();
  }, [reload]);

  return {
    workspace,
    boards,
    lists,
    isLoading,
    error,
    partialFailureCount,
    reload,
    scheduleCardDates,
  };
}
