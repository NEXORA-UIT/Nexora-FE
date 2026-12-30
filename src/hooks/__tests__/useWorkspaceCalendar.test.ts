import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { boardApi } from "@/apis/board.api";
import { cardApi } from "@/apis/card.api";
import { planningApi } from "@/apis/planning.api";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useWorkspaceCalendar } from "../useWorkspaceCalendar";

describe("useWorkspaceCalendar", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useWorkspaceStore.setState({
      workspaces: [{ id: "ws-1", name: "Nexora Team", slug: "nexora-team" } as never],
      activeWorkspaceId: "ws-1",
    });
  });

  it("merges list-view scheduled+unscheduled cards with calendar dependencyWarnings", async () => {
    vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      { id: "b-1", name: "Roadmap", title: "Roadmap" } as never,
    ]);
    vi.spyOn(planningApi, "getBoardListView").mockResolvedValue([
      {
        id: "l-1",
        boardId: "b-1",
        name: "To Do",
        statusGroup: "TODO",
        position: 1000,
        cards: [
          {
            id: "c-dated",
            boardId: "b-1",
            listId: "l-1",
            cardKey: "NX-1",
            title: "Dated blocked",
            description: null,
            startDate: "2026-10-01T00:00:00.000Z",
            dueDate: "2026-10-05T00:00:00.000Z",
            priority: "HIGH",
            position: 1,
            statusGroup: "TODO",
            assigneeIds: [],
            isOverdue: false,
          },
          {
            id: "c-undated",
            boardId: "b-1",
            listId: "l-1",
            cardKey: "NX-2",
            title: "Undated card",
            description: null,
            startDate: null,
            dueDate: null,
            priority: "MEDIUM",
            position: 2,
            statusGroup: "TODO",
            assigneeIds: [],
            isOverdue: false,
          },
        ],
      },
    ]);
    vi.spyOn(planningApi, "getBoardCalendar").mockResolvedValue([
      {
        id: "c-dated",
        boardId: "b-1",
        listId: "l-1",
        listName: "To Do",
        cardKey: "NX-1",
        title: "Dated blocked",
        startDate: "2026-10-01T00:00:00.000Z",
        dueDate: "2026-10-05T00:00:00.000Z",
        priority: "HIGH",
        statusGroup: "TODO",
        assigneeIds: [],
        isOverdue: false,
        dependencyWarnings: [{ prerequisiteCardId: "c-0", kind: "SCHEDULE_CONFLICT" }],
      },
    ]);

    const { result } = renderHook(() => useWorkspaceCalendar());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.partialFailureCount).toBe(0);
    const cards = result.current.lists.flatMap((l) => l.cards);
    expect(cards).toHaveLength(2);
    expect(cards.find((c) => c.id === "c-dated")?.isBlocked).toBe(true);
    expect(cards.find((c) => c.id === "c-undated")?.dueDate).toBeNull();
  });

  it("keeps list-view cards when getBoardCalendar fails for a board", async () => {
    vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      { id: "b-1", name: "Roadmap", title: "Roadmap" } as never,
    ]);
    vi.spyOn(planningApi, "getBoardListView").mockResolvedValue([
      {
        id: "l-1",
        boardId: "b-1",
        name: "To Do",
        statusGroup: "TODO",
        position: 1000,
        cards: [
          {
            id: "c-1",
            boardId: "b-1",
            listId: "l-1",
            cardKey: "NX-1",
            title: "Still visible",
            description: null,
            startDate: null,
            dueDate: null,
            priority: "LOW",
            position: 1,
            statusGroup: "TODO",
            assigneeIds: [],
            isOverdue: false,
          },
        ],
      },
    ]);
    vi.spyOn(planningApi, "getBoardCalendar").mockRejectedValue(new Error("timeout"));

    const { result } = renderHook(() => useWorkspaceCalendar());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.partialFailureCount).toBe(0);
    const cards = result.current.lists.flatMap((l) => l.cards);
    expect(cards).toHaveLength(1);
    expect(cards[0].isBlocked).toBe(false);
  });

  it("scheduleCardDates fetches fresh updatedAt, updates card, and patches local lists without full reload", async () => {
    const getBoardsSpy = vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      { id: "b-1", name: "Roadmap", title: "Roadmap" } as never,
    ]);
    const listViewSpy = vi.spyOn(planningApi, "getBoardListView").mockResolvedValue([
      {
        id: "l-1",
        boardId: "b-1",
        name: "To Do",
        statusGroup: "TODO",
        position: 1000,
        cards: [
          {
            id: "c-1",
            boardId: "b-1",
            listId: "l-1",
            cardKey: "NX-1",
            title: "Schedule me",
            description: null,
            startDate: null,
            dueDate: null,
            priority: "URGENT",
            position: 1,
            statusGroup: "TODO",
            assigneeIds: [],
            isOverdue: false,
          },
        ],
      },
    ]);
    vi.spyOn(planningApi, "getBoardCalendar").mockResolvedValue([]);
    const getCardSpy = vi.spyOn(cardApi, "getCardById").mockResolvedValue({
      id: "c-1",
      updatedAt: "2026-10-10T12:00:00.000Z",
    } as never);
    const updateCardSpy = vi.spyOn(cardApi, "updateCard").mockResolvedValue({
      id: "c-1",
      listId: "l-1",
      boardId: "b-1",
      code: "NX-1",
      title: "Schedule me",
      startDate: "2026-10-12T00:00:00.000Z",
      dueDate: "2026-10-14T00:00:00.000Z",
      priority: "URGENT",
      updatedAt: "2026-10-10T12:05:00.000Z",
    } as never);

    const { result } = renderHook(() => useWorkspaceCalendar());
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(getBoardsSpy).toHaveBeenCalledTimes(1);
    expect(listViewSpy).toHaveBeenCalledTimes(1);

    await act(async () => {
      await result.current.scheduleCardDates("c-1", {
        startDate: "2026-10-12T00:00:00.000Z",
        dueDate: "2026-10-14T00:00:00.000Z",
      });
    });

    expect(getCardSpy).toHaveBeenCalledWith("c-1");
    expect(updateCardSpy).toHaveBeenCalledWith("c-1", {
      startDate: "2026-10-12T00:00:00.000Z",
      dueDate: "2026-10-14T00:00:00.000Z",
      updatedAt: "2026-10-10T12:00:00.000Z",
    });
    expect(getBoardsSpy).toHaveBeenCalledTimes(1);
    expect(listViewSpy).toHaveBeenCalledTimes(1);
    expect(result.current.lists[0].cards[0].startDate).toBe("2026-10-12T00:00:00.000Z");
    expect(result.current.lists[0].cards[0].dueDate).toBe("2026-10-14T00:00:00.000Z");
  });

  it("aborts scheduleCardDates without calling updateCard when card was already scheduled concurrently", async () => {
    vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      { id: "b-1", name: "Roadmap", title: "Roadmap" } as never,
    ]);
    vi.spyOn(planningApi, "getBoardListView").mockResolvedValue([
      {
        id: "l-1",
        boardId: "b-1",
        name: "To Do",
        statusGroup: "TODO",
        position: 1000,
        cards: [
          {
            id: "c-1",
            boardId: "b-1",
            listId: "l-1",
            cardKey: "NX-1",
            title: "Race card",
            description: null,
            startDate: null,
            dueDate: null,
            priority: "HIGH",
            position: 1,
            statusGroup: "TODO",
            assigneeIds: [],
            isOverdue: false,
          },
        ],
      },
    ]);
    vi.spyOn(planningApi, "getBoardCalendar").mockResolvedValue([]);
    vi.spyOn(cardApi, "getCardById").mockResolvedValue({
      id: "c-1",
      startDate: "2026-10-20T00:00:00.000Z",
      dueDate: "2026-10-25T00:00:00.000Z",
      updatedAt: "2026-10-10T12:10:00.000Z",
    } as never);
    const updateCardSpy = vi.spyOn(cardApi, "updateCard");

    const { result } = renderHook(() => useWorkspaceCalendar());
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    let saved: boolean | undefined;
    await act(async () => {
      saved = await result.current.scheduleCardDates("c-1", {
        startDate: null,
        dueDate: "2026-10-12T00:00:00.000Z",
      });
    });

    expect(saved).toBe(false);
    expect(updateCardSpy).not.toHaveBeenCalled();
    expect(result.current.lists[0].cards[0].startDate).toBe("2026-10-20T00:00:00.000Z");
    expect(result.current.lists[0].cards[0].dueDate).toBe("2026-10-25T00:00:00.000Z");
  });
});
