import * as React from "react";
import { toast } from "sonner";
import type { KanbanCard, KanbanList } from "@/types";

export const MAX_BULK_SELECTION = 50;

export interface UseBulkCardSelectionOptions {
  boardId: string | undefined;
  lists: KanbanList[];
  enabled: boolean;
}

export interface UseBulkCardSelectionResult {
  selectedIds: ReadonlySet<string>;
  selectedCount: number;
  isSelectionMode: boolean;
  enterSelectionMode: () => void;
  clearSelection: () => void;
  setSelectedIds: (ids: Iterable<string>) => void;
  toggleCard: (
    card: KanbanCard,
    listCards: KanbanCard[],
    opts?: { shiftKey?: boolean }
  ) => void;
}

export function useBulkCardSelection({
  boardId,
  lists,
  enabled,
}: UseBulkCardSelectionOptions): UseBulkCardSelectionResult {
  const [selectedIds, setSelectedIdsState] = React.useState<Set<string>>(() => new Set());
  const [explicitMode, setExplicitMode] = React.useState(false);
  const anchorRef = React.useRef<{ cardId: string; listId: string } | null>(null);
  const prevBoardIdRef = React.useRef<string | undefined>(boardId);

  const clearSelection = React.useCallback(() => {
    setSelectedIdsState(new Set());
    setExplicitMode(false);
    anchorRef.current = null;
  }, []);

  const enterSelectionMode = React.useCallback(() => {
    if (!enabled) return;
    setExplicitMode(true);
  }, [enabled]);

  // Reset immediately when board switches or bulk selection becomes disabled.
  React.useEffect(() => {
    if (prevBoardIdRef.current !== boardId) {
      prevBoardIdRef.current = boardId;
      clearSelection();
      return;
    }
    if (!enabled) {
      clearSelection();
    }
  }, [boardId, enabled, clearSelection]);

  // Prune cards that disappeared due to filtering, archiving, or deletion.
  React.useEffect(() => {
    const activeIds = new Set<string>();
    for (const list of lists) {
      for (const card of list.cards) {
        if (card.status === "ACTIVE") {
          activeIds.add(card.id);
        }
      }
    }
    setSelectedIdsState((prev) => {
      if (prev.size === 0) return prev;
      let changed = false;
      const next = new Set<string>();
      for (const id of prev) {
        if (activeIds.has(id)) {
          next.add(id);
        } else {
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, [lists]);

  const isSelectionMode = enabled && (explicitMode || selectedIds.size > 0);

  // Escape exits selection mode (ignored when an open dialog/input handles Escape).
  React.useEffect(() => {
    if (!isSelectionMode) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector('[role="dialog"]')) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.tagName === "SELECT" ||
          target.isContentEditable)
      ) {
        return;
      }
      clearSelection();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isSelectionMode, clearSelection]);

  const setSelectedIds = React.useCallback((ids: Iterable<string>) => {
    const next = new Set<string>();
    for (const id of ids) {
      if (next.size >= MAX_BULK_SELECTION) {
        toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
        break;
      }
      next.add(id);
    }
    setSelectedIdsState(next);
    if (next.size === 0) {
      setExplicitMode(false);
      anchorRef.current = null;
    }
  }, []);

  const toggleCard = React.useCallback(
    (card: KanbanCard, listCards: KanbanCard[], opts?: { shiftKey?: boolean }) => {
      if (!enabled) return;

      if (
        opts?.shiftKey &&
        anchorRef.current &&
        anchorRef.current.listId === card.listId
      ) {
        const startIdx = listCards.findIndex((c) => c.id === anchorRef.current?.cardId);
        const endIdx = listCards.findIndex((c) => c.id === card.id);
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
          setSelectedIdsState((prev) => {
            const next = new Set(prev);
            let hitLimit = false;
            for (let i = from; i <= to; i += 1) {
              const candidateId = listCards[i].id;
              if (!next.has(candidateId)) {
                if (next.size >= MAX_BULK_SELECTION) {
                  hitLimit = true;
                  break;
                }
                next.add(candidateId);
              }
            }
            if (hitLimit) {
              toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
            }
            return next;
          });
          anchorRef.current = { cardId: card.id, listId: card.listId };
          return;
        }
      }

      setSelectedIdsState((prev) => {
        const next = new Set(prev);
        if (next.has(card.id)) {
          next.delete(card.id);
        } else {
          if (next.size >= MAX_BULK_SELECTION) {
            toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
            return prev;
          }
          next.add(card.id);
        }
        return next;
      });
      anchorRef.current = { cardId: card.id, listId: card.listId };
    },
    [enabled]
  );

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    isSelectionMode,
    enterSelectionMode,
    clearSelection,
    setSelectedIds,
    toggleCard,
  };
}
