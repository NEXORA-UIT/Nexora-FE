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
  const mutationVersionRef = React.useRef(0);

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
    const mutationVersionAtStart = mutationVersionRef.current;
    if (!activeWorkspaceId) {
      setBoards([]);
      setLists([]);
      setError("Select a workspace to view its calendar.");
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    setError(null);
    setPartialFailureCount(0);
    try {
      const workspaceBoards = await boardApi.getBoards(activeWorkspaceId);
      if (requestId !== loadRequestRef.current) return;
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
        mutationVersionAtStart !== mutationVersionRef.current
      ) {
        return;
      }
      setLists(boardLists.flat());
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
      const fresh = await cardApi.getCardById(cardId);
      // Guard against silently clobbering concurrent schedules since list-view omits updatedAt.
      if (fresh.startDate || fresh.dueDate) {
        mutationVersionRef.current += 1;
        patchCardDates(cardId, {
          startDate: fresh.startDate ?? null,
          dueDate: fresh.dueDate ?? null,
          updatedAt: fresh.updatedAt,
        });
        toast.warning("This card was already scheduled by someone else. Calendar updated.");
        return false;
      }
      const updated = await cardApi.updateCard(cardId, {
        startDate: dates.startDate,
        dueDate: dates.dueDate,
        updatedAt: fresh.updatedAt,
      });
      mutationVersionRef.current += 1;
      patchCardDates(cardId, {
        startDate: updated.startDate ?? dates.startDate,
        dueDate: updated.dueDate ?? dates.dueDate,
        updatedAt: updated.updatedAt || fresh.updatedAt,
      });
      return true;
    },
    [patchCardDates]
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
