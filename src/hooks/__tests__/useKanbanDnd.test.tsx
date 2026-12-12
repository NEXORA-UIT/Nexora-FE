import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { KanbanCard, KanbanList, MoveCardInput, CardMoveResult } from "@/types";
import { useKanbanDnd } from "../useKanbanDnd";

function makeCard(id: string, listId: string, position: number): KanbanCard {
  return {
    id,
    listId,
    boardId: "board-1",
    code: id.toUpperCase(),
    title: id,
    priority: "MEDIUM",
    position,
    status: "ACTIVE",
    statusGroup: "TODO",
    assignees: [],
    labels: [],
    tasksCount: 0,
    completedTasksCount: 0,
    updatedAt: "2026-10-17T00:00:00.000Z",
    createdAt: "2026-10-16T00:00:00.000Z",
  };
}

function makeList(id: string, cards: KanbanCard[]): KanbanList {
  return {
    id,
    boardId: "board-1",
    name: id,
    category: "TODO",
    position: 1024,
    status: "ACTIVE",
    cards,
    createdAt: "2026-10-16T00:00:00.000Z",
    updatedAt: "2026-10-17T00:00:00.000Z",
  };
}

const activeEvent = (id: string) =>
  ({
    id,
    data: { current: undefined },
    rect: { current: { initial: null, translated: null } },
  }) as never;
const overEvent = (id: string) =>
  ({
    id,
    data: { current: undefined },
    rect: { top: 0, left: 0, width: 100, height: 50 },
  }) as never;

describe("useKanbanDnd", () => {
  it.each([
    ["first", "card-a", 0, ["card-c", "card-a", "card-b"]],
    ["middle", "card-b", 1, ["card-a", "card-c", "card-b"]],
    ["last", "list-drop:todo", 2, ["card-a", "card-b", "card-c"]],
  ] as const)(
    "sends a zero-based index for cross-list insertion at %s",
    async (_, overId, index, expected) => {
      const lists = [
        makeList("todo", [makeCard("card-a", "todo", 1024), makeCard("card-b", "todo", 2048)]),
        makeList("doing", [makeCard("card-c", "doing", 1024)]),
      ];
      const onCommitMoveCard = vi.fn().mockResolvedValue({
        status: "saved",
        card: makeCard("card-c", "todo", (index + 1) * 1024),
      });
      const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
      act(() => result.current.handleDragStart({ active: activeEvent("card-c") } as never));
      act(() =>
        result.current.handleDragOver({
          active: activeEvent("card-c"),
          over: overEvent(overId),
        } as never)
      );
      await act(async () =>
        result.current.handleDragEnd({
          active: activeEvent("card-c"),
          over: overEvent(overId),
        } as never)
      );
      expect(onCommitMoveCard).toHaveBeenCalledWith("card-c", {
        targetListId: "todo",
        position: index,
        updatedAt: "2026-10-17T00:00:00.000Z",
      });
      expect(result.current.previewLists[0].cards.map((c) => c.id)).toEqual([...expected]);
    }
  );

  it.each([
    ["card-c", "card-a", 0, ["card-c", "card-a", "card-b"]],
    ["card-a", "card-c", 2, ["card-b", "card-c", "card-a"]],
  ] as const)("persists same-list reorder %s over %s", async (id, overId, index, expected) => {
    const lists = [
      makeList("todo", [
        makeCard("card-a", "todo", 1024),
        makeCard("card-b", "todo", 2048),
        makeCard("card-c", "todo", 3072),
      ]),
    ];
    const onCommitMoveCard = vi
      .fn()
      .mockResolvedValue({ status: "saved", card: makeCard(id, "todo", (index + 1) * 1024) });
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
    act(() => result.current.handleDragStart({ active: activeEvent(id) } as never));
    act(() =>
      result.current.handleDragOver({ active: activeEvent(id), over: overEvent(overId) } as never)
    );
    await act(async () =>
      result.current.handleDragEnd({ active: activeEvent(id), over: overEvent(overId) } as never)
    );
    expect(onCommitMoveCard).toHaveBeenCalledWith(id, {
      targetListId: "todo",
      position: index,
      updatedAt: "2026-10-17T00:00:00.000Z",
    });
    expect(result.current.previewLists[0].cards.map((c) => c.id)).toEqual([...expected]);
  });
  it("locks only the pending card and lets another card start dragging", async () => {
    const lists = [
      makeList("todo", [makeCard("card-a", "todo", 1024), makeCard("card-b", "todo", 2048)]),
      makeList("doing", []),
    ];
    let resolve!: (value: CardMoveResult) => void;
    const onCommitMoveCard = vi.fn().mockReturnValue(
      new Promise<CardMoveResult>((r) => {
        resolve = r;
      })
    );
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    let pending!: Promise<void>;
    act(() => {
      pending = result.current.handleDragEnd({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never);
    });
    expect(result.current.moveFeedback["card-a"].state).toBe("pending");
    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    expect(result.current.activeCard).toBeNull();
    act(() => result.current.handleDragStart({ active: activeEvent("card-b") } as never));
    expect(result.current.activeCard?.id).toBe("card-b");
    act(() => result.current.handleDragCancel({} as never));
    expect(result.current.previewLists[1].cards.map((c) => c.id)).toEqual(["card-a"]);
    await act(async () => {
      resolve({ status: "failed" });
      await pending;
    });
    expect(onCommitMoveCard).toHaveBeenCalledTimes(1);
    expect(result.current.moveFeedback["card-a"].state).toBe("failed");
  });

  it("preserves enriched card data when a move acknowledgement lacks it", async () => {
    const original = {
      ...makeCard("card-a", "todo", 1024),
      labels: [{ id: "label", boardId: "board-1", name: "Important", color: "blue" }],
    };
    const lists = [makeList("todo", [original]), makeList("doing", [])];
    const onCommitMoveCard = vi
      .fn()
      .mockResolvedValue({ status: "saved", card: makeCard("card-a", "doing", 1024) });
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    await act(async () =>
      result.current.handleDragEnd({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    expect(result.current.previewLists[1].cards[0].labels).toEqual(original.labels);
  });

  it("checks failed moves with GET callback only and does not replay the move on online", async () => {
    const lists = [makeList("todo", [makeCard("card-a", "todo", 1024)]), makeList("doing", [])];
    const onCommitMoveCard = vi.fn().mockResolvedValue({ status: "failed" });
    const onCheckMove = vi.fn().mockResolvedValue(undefined);
    const { result, rerender } = renderHook(
      ({ currentLists, version }) =>
        useKanbanDnd({
          lists: currentLists,
          refreshVersion: version,
          onCommitMoveCard,
          onCheckMove,
        }),
      { initialProps: { currentLists: lists, version: 0 } }
    );
    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    await act(async () =>
      result.current.handleDragEnd({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(onCheckMove).toHaveBeenCalledTimes(1);
    expect(onCommitMoveCard).toHaveBeenCalledTimes(1);
    const saved = { ...makeCard("card-a", "doing", 1024), updatedAt: "2026-10-18T00:00:00.000Z" };
    rerender({ currentLists: [makeList("todo", []), makeList("doing", [saved])], version: 1 });
    expect(result.current.moveFeedback["card-a"]).toBeUndefined();
    expect(result.current.previewLists[1].cards.map((c) => c.id)).toEqual(["card-a"]);
  });
  it("rolls back a failed move locally without waiting for a server reload", async () => {
    const lists = [makeList("todo", [makeCard("card-a", "todo", 1024)]), makeList("doing", [])];
    const onCommitMoveCard = vi.fn().mockResolvedValue({ status: "failed" });
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    expect(result.current.previewLists[1].cards).toHaveLength(1);
    await act(async () =>
      result.current.handleDragEnd({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );
    expect(result.current.previewLists[0].cards.map((c) => c.id)).toEqual(["card-a"]);
    expect(result.current.previewLists[1].cards).toHaveLength(0);
    expect(onCommitMoveCard).toHaveBeenCalledTimes(1);
  });
  it("previews reordering a card within the same list before committing", () => {
    const lists = [
      makeList("todo", [
        makeCard("card-a", "todo", 1024),
        makeCard("card-b", "todo", 2048),
        makeCard("card-c", "todo", 3072),
      ]),
    ];
    const onCommitMoveCard = vi
      .fn<(...args: [string, MoveCardInput]) => Promise<CardMoveResult>>()
      .mockResolvedValue({ status: "saved", card: makeCard("card-a", "doing", 1024) });
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));
    const active = { id: "card-a" };
    const over = { id: "card-c" };

    act(() => result.current.handleDragStart({ active: activeEvent(active.id) } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent(active.id),
        over: overEvent(over.id),
      } as never)
    );

    expect(result.current.previewLists[0]?.cards.map((card) => card.id)).toEqual([
      "card-b",
      "card-c",
      "card-a",
    ]);
  });

  it("commits a card dropped into an empty list at the first position", async () => {
    const lists = [makeList("todo", [makeCard("card-a", "todo", 1024)]), makeList("doing", [])];
    const onCommitMoveCard = vi
      .fn<(...args: [string, MoveCardInput]) => Promise<CardMoveResult>>()
      .mockResolvedValue({ status: "saved", card: makeCard("card-a", "doing", 1024) });
    const { result } = renderHook(() => useKanbanDnd({ lists, onCommitMoveCard }));

    act(() => result.current.handleDragStart({ active: activeEvent("card-a") } as never));
    act(() =>
      result.current.handleDragOver({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never)
    );

    expect(result.current.previewLists[1]?.cards.map((card) => card.id)).toEqual(["card-a"]);

    await act(async () => {
      await result.current.handleDragEnd({
        active: activeEvent("card-a"),
        over: overEvent("list-drop:doing"),
      } as never);
    });

    expect(onCommitMoveCard).toHaveBeenCalledWith("card-a", {
      targetListId: "doing",
      position: 0,
      updatedAt: "2026-10-17T00:00:00.000Z",
    });
  });
});
