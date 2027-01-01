import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { toast } from "sonner";
import type { KanbanCard, KanbanList } from "@/types";
import { MAX_BULK_SELECTION, useBulkCardSelection } from "../useBulkCardSelection";

function makeCard(id: string, listId = "l-1"): KanbanCard {
  return {
    id,
    listId,
    boardId: "b-1",
    code: id.toUpperCase(),
    title: `Card ${id}`,
    priority: "MEDIUM",
    position: 1000,
    status: "ACTIVE",
    labels: [],
    assignees: [],
    tasksCount: 0,
    completedTasksCount: 0,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
  };
}

function makeList(id: string, cardIds: string[]): KanbanList {
  return {
    id,
    boardId: "b-1",
    name: id,
    category: "TODO",
    position: 1000,
    status: "ACTIVE",
    cards: cardIds.map((cid) => makeCard(cid, id)),
    createdAt: "",
    updatedAt: "",
  };
}

describe("useBulkCardSelection", () => {
  it("toggles single cards, supports enterSelectionMode, and exits via Escape", () => {
    const lists = [makeList("l-1", ["c-1", "c-2", "c-3"])];
    const { result } = renderHook(() =>
      useBulkCardSelection({ boardId: "b-1", lists, enabled: true })
    );

    expect(result.current.isSelectionMode).toBe(false);
    act(() => result.current.enterSelectionMode());
    expect(result.current.isSelectionMode).toBe(true);
    expect(result.current.selectedCount).toBe(0);

    act(() => result.current.toggleCard(lists[0].cards[0], lists[0].cards));
    expect(result.current.selectedIds.has("c-1")).toBe(true);

    act(() => result.current.toggleCard(lists[0].cards[0], lists[0].cards));
    expect(result.current.selectedCount).toBe(0);

    act(() => result.current.toggleCard(lists[0].cards[1], lists[0].cards));
    expect(result.current.selectedCount).toBe(1);

    act(() => {
      window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelectionMode).toBe(false);
  });

  it("supports Shift+Click range selection strictly across visible listCards", () => {
    const allLists = [makeList("l-1", ["c-1", "c-hidden", "c-2", "c-3"])];
    const visibleCards = [
      allLists[0].cards[0],
      allLists[0].cards[2],
      allLists[0].cards[3],
    ];
    const { result } = renderHook(() =>
      useBulkCardSelection({
        boardId: "b-1",
        lists: [{ ...allLists[0], cards: visibleCards }],
        enabled: true,
      })
    );

    act(() => result.current.toggleCard(visibleCards[0], visibleCards));
    act(() => result.current.toggleCard(visibleCards[2], visibleCards, { shiftKey: true }));

    expect(Array.from(result.current.selectedIds)).toEqual(["c-1", "c-2", "c-3"]);
    expect(result.current.selectedIds.has("c-hidden")).toBe(false);
  });

  it("enforces the 50-card cap with a warning toast", () => {
    vi.restoreAllMocks();
    const warnSpy = vi.spyOn(toast, "warning").mockImplementation(() => "" as never);
    const ids = Array.from({ length: MAX_BULK_SELECTION + 1 }, (_, i) => `c-${i + 1}`);
    const lists = [makeList("l-1", ids)];

    const { result } = renderHook(() =>
      useBulkCardSelection({ boardId: "b-1", lists, enabled: true })
    );

    act(() => {
      result.current.setSelectedIds(ids.slice(0, MAX_BULK_SELECTION));
    });
    expect(result.current.selectedCount).toBe(MAX_BULK_SELECTION);

    act(() => {
      result.current.toggleCard(lists[0].cards[MAX_BULK_SELECTION], lists[0].cards);
    });
    expect(result.current.selectedCount).toBe(MAX_BULK_SELECTION);
    expect(warnSpy).toHaveBeenCalledTimes(1);
  });

  it("prunes vanished cards and clears selection on board switch or disable", () => {
    const initial = [makeList("l-1", ["c-1", "c-2"])];
    const { result, rerender } = renderHook(
      ({ boardId, lists, enabled }) => useBulkCardSelection({ boardId, lists, enabled }),
      { initialProps: { boardId: "b-1", lists: initial, enabled: true } }
    );

    act(() => {
      result.current.setSelectedIds(["c-1", "c-2"]);
    });
    expect(result.current.selectedCount).toBe(2);

    // c-2 archived/filtered out -> pruned automatically
    rerender({ boardId: "b-1", lists: [makeList("l-1", ["c-1"])], enabled: true });
    expect(Array.from(result.current.selectedIds)).toEqual(["c-1"]);

    // Board switch -> clears immediately
    rerender({ boardId: "b-2", lists: [makeList("l-1", ["c-1"])], enabled: true });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelectionMode).toBe(false);

    // Disabled (archived board) -> clears immediately
    act(() => result.current.setSelectedIds(["c-1"]));
    rerender({ boardId: "b-2", lists: [makeList("l-1", ["c-1"])], enabled: false });
    expect(result.current.selectedCount).toBe(0);
    expect(result.current.isSelectionMode).toBe(false);
  });
});
