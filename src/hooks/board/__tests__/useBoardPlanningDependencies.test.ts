import * as React from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cardApi } from "@/apis";
import type { KanbanList } from "@/types";
import {
  applyHydratedDependencies,
  useBoardPlanningDependencies,
} from "../useBoardPlanningDependencies";

const makeLists = (): KanbanList[] => [
  {
    id: "l-todo",
    boardId: "b-1",
    name: "To Do",
    category: "TODO",
    position: 1,
    status: "ACTIVE",
    createdAt: "",
    updatedAt: "",
    cards: [
      {
        id: "c-1",
        listId: "l-todo",
        boardId: "b-1",
        code: "NX-1",
        title: "Card 1",
        priority: "HIGH",
        position: 1,
        status: "ACTIVE",
        assignees: [],
        labels: [],
        tasksCount: 0,
        completedTasksCount: 0,
        dependencies: [],
        createdAt: "",
        updatedAt: "",
      },
      {
        id: "c-2",
        listId: "l-todo",
        boardId: "b-1",
        code: "NX-2",
        title: "Card 2",
        priority: "MEDIUM",
        position: 2,
        status: "ACTIVE",
        assignees: [],
        labels: [],
        tasksCount: 0,
        completedTasksCount: 0,
        dependencies: [],
        createdAt: "",
        updatedAt: "",
      },
    ],
  },
];

describe("useBoardPlanningDependencies", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it("hydrates dependencies across active cards once and tolerates partial failure", async () => {
    const spy = vi
      .spyOn(cardApi, "getCardDependencies")
      .mockImplementation(async (cardId: string) => {
        if (cardId === "c-1") {
          return [
            {
              id: "dep-1",
              cardId: "c-1",
              prerequisiteCardId: "c-2",
              prerequisiteCode: "NX-2",
              prerequisiteTitle: "Card 2",
              prerequisiteStatus: "TODO",
              isCompleted: false,
            },
          ];
        }
        throw new Error("Network flake");
      });

    const { result, rerender } = renderHook(
      ({ lists }) => useBoardPlanningDependencies("b-1", lists, 0),
      { initialProps: { lists: makeLists() } }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(spy).toHaveBeenCalledTimes(2);
    expect(result.current.partialFailureCount).toBe(1);
    expect(result.current.dependenciesByCardId.get("c-1")).toHaveLength(1);

    // Rerendering with new array reference but same card IDs does NOT refetch
    rerender({ lists: makeLists() });
    expect(spy).toHaveBeenCalledTimes(2);

    const hydrated = applyHydratedDependencies(makeLists(), result.current.dependenciesByCardId);
    expect(hydrated[0].cards[0].isBlocked).toBe(true);
  });

  it("refreshes a single card via refreshCardDependencies", async () => {
    vi.spyOn(cardApi, "getCardDependencies")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "dep-new",
          cardId: "c-1",
          prerequisiteCardId: "c-2",
          prerequisiteCode: "NX-2",
          prerequisiteTitle: "Card 2",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ]);

    const { result } = renderHook(() => useBoardPlanningDependencies("b-1", makeLists(), 0));
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    await act(async () => {
      await result.current.refreshCardDependencies("c-1");
    });
    expect(result.current.dependenciesByCardId.get("c-1")?.map((d) => d.id)).toEqual(["dep-new"]);
  });

  it("makes zero API calls on an empty board", async () => {
    const spy = vi.spyOn(cardApi, "getCardDependencies");
    const emptyLists: KanbanList[] = [
      { ...makeLists()[0], cards: [] },
    ];

    const { result } = renderHook(() => useBoardPlanningDependencies("b-empty", emptyLists, 0));
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(spy).not.toHaveBeenCalled();
    expect(result.current.dependenciesByCardId.size).toBe(0);
    expect(result.current.partialFailureCount).toBe(0);
  });

  it("prevents in-flight full hydration from overwriting a newer refreshCardDependencies result", async () => {
    let resolveC2!: (v: []) => void;
    vi.spyOn(cardApi, "getCardDependencies")
      .mockImplementationOnce(async () => []) // c-1 initial batch
      .mockImplementationOnce(() => new Promise((resolve) => { resolveC2 = resolve; })) // c-2 slow
      .mockResolvedValueOnce([
        {
          id: "dep-fresh",
          cardId: "c-1",
          prerequisiteCardId: "c-2",
          prerequisiteCode: "NX-2",
          prerequisiteTitle: "Card 2",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ]);

    const { result } = renderHook(() => useBoardPlanningDependencies("b-1", makeLists(), 0));
    await act(async () => {
      await result.current.refreshCardDependencies("c-1");
    });
    expect(result.current.dependenciesByCardId.get("c-1")?.map((d) => d.id)).toEqual(["dep-fresh"]);

    await act(async () => {
      resolveC2([]);
    });
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.dependenciesByCardId.get("c-1")?.map((d) => d.id)).toEqual(["dep-fresh"]);
  });

  it("invalidates a card on externalSync so updated board.lists dependencies are not clobbered", async () => {
    vi.spyOn(cardApi, "getCardDependencies").mockResolvedValue([
      {
        id: "dep-stale",
        cardId: "c-1",
        prerequisiteCardId: "c-2",
        prerequisiteCode: "NX-2",
        prerequisiteTitle: "Card 2",
        prerequisiteStatus: "TODO",
        isCompleted: false,
      },
    ]);

    const { result, rerender } = renderHook(
      ({ sync }) => useBoardPlanningDependencies("b-1", makeLists(), 0, sync),
      { initialProps: { sync: null as { cardId: string; seq: number } | null } }
    );
    await waitFor(() => expect(result.current.dependenciesByCardId.has("c-1")).toBe(true));

    rerender({ sync: { cardId: "c-1", seq: 1 } });
    await waitFor(() => expect(result.current.dependenciesByCardId.has("c-1")).toBe(false));

    const updatedLists = makeLists();
    updatedLists[0].cards[0].dependencies = [];
    const hydrated = applyHydratedDependencies(
      updatedLists,
      result.current.dependenciesByCardId,
      updatedLists
    );
    expect(hydrated[0].cards[0].dependencies).toEqual([]);
    expect(hydrated[0].cards[0].isBlocked).toBe(false);
  });

  it("clears depsMap on boardId switch and drops stale refreshCardDependencies from previous board", async () => {
    let resolveStaleRefresh!: (v: Array<{
      id: string;
      cardId: string;
      prerequisiteCardId: string;
      prerequisiteCode: string;
      prerequisiteTitle: string;
      prerequisiteStatus: "TODO";
      isCompleted: boolean;
    }>) => void;
    vi.spyOn(cardApi, "getCardDependencies")
      .mockResolvedValueOnce([
        {
          id: "dep-b1",
          cardId: "c-1",
          prerequisiteCardId: "c-2",
          prerequisiteCode: "NX-2",
          prerequisiteTitle: "Card 2",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ])
      .mockResolvedValueOnce([])
      .mockImplementationOnce(() => new Promise((resolve) => { resolveStaleRefresh = resolve; }))
      .mockResolvedValue([]);

    const { result, rerender } = renderHook(
      ({ boardId }) => useBoardPlanningDependencies(boardId, makeLists(), 0),
      { initialProps: { boardId: "b-1" } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.dependenciesByCardId.get("c-1")?.[0].id).toBe("dep-b1");

    let pendingRefresh!: Promise<void>;
    act(() => {
      pendingRefresh = result.current.refreshCardDependencies("c-1");
    });

    rerender({ boardId: "b-2" });
    await waitFor(() => expect(result.current.dependenciesByCardId.has("c-1")).toBe(false));

    await act(async () => {
      resolveStaleRefresh([
        {
          id: "dep-from-b1",
          cardId: "c-1",
          prerequisiteCardId: "c-2",
          prerequisiteCode: "NX-2",
          prerequisiteTitle: "Card 2",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ]);
      await pendingRefresh;
    });

    expect(result.current.dependenciesByCardId.get("c-1")).toEqual([]);
  });

  it("stops launching new worker requests after unmount", async () => {
    const resolvers: Array<() => void> = [];
    const spy = vi.spyOn(cardApi, "getCardDependencies").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvers.push(() => resolve([]));
        })
    );

    const manyCardsList: KanbanList[] = [
      {
        ...makeLists()[0],
        cards: Array.from({ length: 10 }, (_, i) => ({
          ...makeLists()[0].cards[0],
          id: `c-${i}`,
          code: `NX-${i}`,
        })),
      },
    ];

    const { unmount } = renderHook(() => useBoardPlanningDependencies("b-1", manyCardsList, 0));
    expect(spy).toHaveBeenCalledTimes(5);

    unmount();
    await act(async () => {
      for (const resolve of resolvers) resolve();
    });

    expect(spy).toHaveBeenCalledTimes(5);
  });

  it("fetches only newly added cards when activeCardIdsKey grows on the same board", async () => {
    const spy = vi.spyOn(cardApi, "getCardDependencies").mockResolvedValue([]);
    const initialLists = makeLists();
    const { result, rerender } = renderHook(
      ({ lists }) => useBoardPlanningDependencies("b-1", lists, 0),
      { initialProps: { lists: initialLists } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(spy).toHaveBeenCalledTimes(2);

    const grownLists = makeLists();
    grownLists[0].cards.push({
      ...grownLists[0].cards[0],
      id: "c-3",
      code: "NX-3",
    });
    rerender({ lists: grownLists });
    await waitFor(() => expect(result.current.dependenciesByCardId.has("c-3")).toBe(true));
    expect(spy).toHaveBeenCalledTimes(3);
    expect(spy).toHaveBeenLastCalledWith("c-3");
  });

  it("computes isBlocked strictly against statusSourceLists in applyHydratedDependencies", () => {
    const donePrereq = { ...makeLists()[0].cards[1], id: "c-2", listId: "l-done" };
    const dependentCard = { ...makeLists()[0].cards[0], id: "c-1", listId: "l-todo" };
    const filteredLists: KanbanList[] = [{ ...makeLists()[0], cards: [dependentCard] }];
    const statusSourceLists: KanbanList[] = [
      { ...makeLists()[0], cards: [dependentCard] },
      { ...makeLists()[0], id: "l-done", category: "DONE", cards: [donePrereq] },
    ];
    const deps = new Map([
      [
        "c-1",
        [
          {
            id: "dep-1",
            cardId: "c-1",
            prerequisiteCardId: "c-2",
            prerequisiteCode: "NX-2",
            prerequisiteTitle: "Card 2",
            prerequisiteStatus: "TODO" as const,
            isCompleted: false,
          },
        ],
      ],
    ]);

    const hydrated = applyHydratedDependencies(filteredLists, deps, statusSourceLists);
    expect(hydrated[0].cards[0].isBlocked).toBe(false);
  });

  it("completes hydration cleanly under React.StrictMode double-invocation", async () => {
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation(async (cardId: string) =>
      cardId === "c-1"
        ? [
            {
              id: "dep-strict",
              cardId: "c-1",
              prerequisiteCardId: "c-2",
              prerequisiteCode: "NX-2",
              prerequisiteTitle: "Card 2",
              prerequisiteStatus: "TODO",
              isCompleted: false,
            },
          ]
        : []
    );

    const { result } = renderHook(
      () => useBoardPlanningDependencies("b-strict", makeLists(), 0),
      { wrapper: ({ children }) => React.createElement(React.StrictMode, null, children) }
    );

    await waitFor(() => expect(result.current.isLoading).toBe(false));
    expect(result.current.dependenciesByCardId.get("c-1")?.[0].id).toBe("dep-strict");
    expect(result.current.dependenciesByCardId.get("c-2")).toEqual([]);
  });

  it("resets isLoading when an added card is removed before its incremental hydration batch settles", async () => {
    let resolveAdded!: (v: never[]) => void;
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation((cardId: string) =>
      cardId === "c-3"
        ? (new Promise((resolve) => {
            resolveAdded = resolve;
          }) as never)
        : Promise.resolve([])
    );

    const baseLists = makeLists();
    const { result, rerender } = renderHook(
      ({ lists }) => useBoardPlanningDependencies("b-inc", lists, 0),
      { initialProps: { lists: baseLists } }
    );
    await waitFor(() => expect(result.current.isLoading).toBe(false));

    // Add c-3 (triggers incremental loading batch), then remove c-3 before it finishes.
    const withThird: KanbanList[] = [
      {
        ...baseLists[0],
        cards: [
          ...baseLists[0].cards,
          { ...baseLists[0].cards[0], id: "c-3", code: "NX-3", title: "Card 3" },
        ],
      },
    ];
    rerender({ lists: withThird });
    await waitFor(() => expect(result.current.isLoading).toBe(true));

    rerender({ lists: baseLists });
    await act(async () => {
      resolveAdded([]);
    });

    await waitFor(() => expect(result.current.isLoading).toBe(false));
  });
});
