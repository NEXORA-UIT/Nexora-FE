import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { boardApi } from "@/apis";
import type { BoardDashboard, KanbanList } from "@/types";
import { useBoardPlanningMetrics } from "../useBoardPlanningMetrics";

const makeLists = (todoCount: number): KanbanList[] => [
  {
    id: "l-todo",
    boardId: "b-1",
    name: "To Do",
    category: "TODO",
    position: 1,
    status: "ACTIVE",
    createdAt: "",
    updatedAt: "",
    cards: Array.from({ length: todoCount }, (_, idx) => ({
      id: `c-${idx}`,
      listId: "l-todo",
      boardId: "b-1",
      code: `NX-${idx}`,
      title: `Card ${idx}`,
      priority: "MEDIUM" as const,
      position: idx,
      status: "ACTIVE" as const,
      assignees: [],
      labels: [],
      tasksCount: 0,
      completedTasksCount: 0,
      createdAt: "",
      updatedAt: "",
    })),
  },
];

describe("useBoardPlanningMetrics", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("does not refetch when lists reference changes, and refetches on refreshKey or boardId change", async () => {
    const metrics: BoardDashboard = {
      totalCards: 10,
      completedCards: 4,
      inProgressCards: 3,
      todoCards: 3,
      overdueCards: 1,
      completionRate: 40,
    };
    const spy = vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue(metrics);

    const { result, rerender } = renderHook(
      ({ boardId, lists, refreshKey }) =>
        useBoardPlanningMetrics(boardId, lists, refreshKey),
      { initialProps: { boardId: "b-1", lists: makeLists(2), refreshKey: 0 } }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(spy).toHaveBeenCalledTimes(1);
    expect(result.current.isEstimated).toBe(false);

    // Changing lists reference must NOT refetch
    rerender({ boardId: "b-1", lists: makeLists(2), refreshKey: 0 });
    expect(spy).toHaveBeenCalledTimes(1);

    // Changing refreshKey or boardId DOES refetch
    rerender({ boardId: "b-1", lists: makeLists(2), refreshKey: 1 });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(2));

    rerender({ boardId: "b-2", lists: makeLists(2), refreshKey: 1 });
    await waitFor(() => expect(spy).toHaveBeenCalledTimes(3));
  });

  it("falls back to local Estimated metrics on error and clears on retry", async () => {
    const spy = vi
      .spyOn(boardApi, "getBoardDashboard")
      .mockRejectedValueOnce(new Error("Offline"))
      .mockResolvedValueOnce({
        totalCards: 9,
        completedCards: 3,
        inProgressCards: 3,
        todoCards: 3,
        overdueCards: 0,
        completionRate: 33.33,
      });

    const { result } = renderHook(() => useBoardPlanningMetrics("b-1", makeLists(2), 0));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    expect(result.current.error).toBeTruthy();
    expect(result.current.isEstimated).toBe(true);
    expect(result.current.metrics.totalCards).toBe(2);

    act(() => {
      result.current.retry();
    });
    await waitFor(() => expect(result.current.isEstimated).toBe(false));
    expect(result.current.error).toBeNull();
    expect(result.current.metrics.totalCards).toBe(9);
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("ignores stale response from previous boardId", async () => {
    let resolveB1!: (v: BoardDashboard) => void;
    vi.spyOn(boardApi, "getBoardDashboard")
      .mockImplementationOnce(() => new Promise((resolve) => { resolveB1 = resolve; }))
      .mockResolvedValueOnce({
        totalCards: 5,
        completedCards: 5,
        inProgressCards: 0,
        todoCards: 0,
        overdueCards: 0,
        completionRate: 100,
      });

    const { result, rerender } = renderHook(
      ({ boardId }) => useBoardPlanningMetrics(boardId, makeLists(1), 0),
      { initialProps: { boardId: "b-1" } }
    );

    rerender({ boardId: "b-2" });
    await waitFor(() => expect(result.current.metrics.totalCards).toBe(5));

    await act(async () => {
      resolveB1({
        totalCards: 99,
        completedCards: 0,
        inProgressCards: 0,
        todoCards: 99,
        overdueCards: 0,
        completionRate: 0,
      });
    });

    expect(result.current.metrics.totalCards).toBe(5);
  });

  it("keeps isEstimated true while retry is in-flight after an error", async () => {
    let resolveRetry!: (v: BoardDashboard) => void;
    vi.spyOn(boardApi, "getBoardDashboard")
      .mockRejectedValueOnce(new Error("Offline"))
      .mockImplementationOnce(() => new Promise((resolve) => { resolveRetry = resolve; }));

    const { result } = renderHook(() => useBoardPlanningMetrics("b-1", makeLists(2), 0));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.isEstimated).toBe(true);

    act(() => {
      result.current.retry();
    });
    expect(result.current.isLoading).toBe(true);
    expect(result.current.isEstimated).toBe(true);

    await act(async () => {
      resolveRetry({
        totalCards: 4,
        completedCards: 2,
        inProgressCards: 1,
        todoCards: 1,
        overdueCards: 0,
        completionRate: 50,
      });
    });
    expect(result.current.isEstimated).toBe(false);
  });

  it("clears previous board apiMetrics immediately when boardId changes", async () => {
    let resolveB2!: (v: BoardDashboard) => void;
    vi.spyOn(boardApi, "getBoardDashboard")
      .mockResolvedValueOnce({
        totalCards: 42,
        completedCards: 21,
        inProgressCards: 10,
        todoCards: 11,
        overdueCards: 0,
        completionRate: 50,
      })
      .mockImplementationOnce(() => new Promise((resolve) => { resolveB2 = resolve; }));

    const { result, rerender } = renderHook(
      ({ boardId, lists }) => useBoardPlanningMetrics(boardId, lists, 0),
      { initialProps: { boardId: "b-1", lists: makeLists(2) } }
    );
    await waitFor(() => expect(result.current.metrics.totalCards).toBe(42));

    rerender({ boardId: "b-2", lists: makeLists(3) });
    expect(result.current.metrics.totalCards).toBe(3);
    expect(result.current.isEstimated).toBe(true);

    await act(async () => {
      resolveB2({
        totalCards: 7,
        completedCards: 7,
        inProgressCards: 0,
        todoCards: 0,
        overdueCards: 0,
        completionRate: 100,
      });
    });
    expect(result.current.metrics.totalCards).toBe(7);
    expect(result.current.isEstimated).toBe(false);
  });
});
