import * as React from "react";
import { toast } from "sonner";
import type { KanbanCard, KanbanList } from "@/types";

export const MAX_BULK_SELECTION = 50;

export interface UseBulkCardSelectionOptions {
  boardId: string | undefined;
  lists: KanbanList[];
  enabled: boolean;
  isSubmitting?: boolean;
}

export interface UseBulkCardSelectionResult {
  selectedIds: ReadonlySet<string>;
  selectedCount: number;
  isSelectionMode: boolean;
  enterSelectionMode: () => void;
  clearSelection: () => void;
  setSelectedIds: (ids: Iterable<string>) => void;
  reconcileSubmitted: (
    submittedIds: Iterable<string>,
    failedIds: Iterable<string>
  ) => void;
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
  isSubmitting = false,
}: UseBulkCardSelectionOptions): UseBulkCardSelectionResult {
  const [selectedIds, setSelectedIdsState] = React.useState<Set<string>>(() => new Set());
  const selectedIdsRef = React.useRef<Set<string>>(selectedIds);
  const [explicitMode, setExplicitMode] = React.useState(false);
  const anchorRef = React.useRef<{ cardId: string; listId: string } | null>(null);
  const prevBoardIdRef = React.useRef<string | undefined>(boardId);

  const commitSelectedIds = React.useCallback((next: Set<string>) => {
    selectedIdsRef.current = next;
    setSelectedIdsState(next);
  }, []);

  const clearSelection = React.useCallback(() => {
    commitSelectedIds(new Set());
    setExplicitMode(false);
    anchorRef.current = null;
  }, [commitSelectedIds]);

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
      if (changed) {
        selectedIdsRef.current = next;
        return next;
      }
      return prev;
    });
  }, [lists]);

  const isSelectionMode = enabled && (explicitMode || selectedIds.size > 0);

  // Escape exits selection mode (ignored while submitting or when a dialog/input handles Escape).
  React.useEffect(() => {
    if (!isSelectionMode || isSubmitting) return;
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
  }, [isSelectionMode, isSubmitting, clearSelection]);

  const setSelectedIds = React.useCallback(
    (ids: Iterable<string>) => {
      const next = new Set<string>();
      let hitLimit = false;
      for (const id of ids) {
        if (next.size >= MAX_BULK_SELECTION) {
          hitLimit = true;
          break;
        }
        next.add(id);
      }
      if (hitLimit) {
        toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
      }
      commitSelectedIds(next);
      if (next.size === 0) {
        setExplicitMode(false);
        anchorRef.current = null;
      }
    },
    [commitSelectedIds]
  );

  const reconcileSubmitted = React.useCallback(
    (submittedIds: Iterable<string>, failedIds: Iterable<string>) => {
      const next = new Set(selectedIdsRef.current);
      for (const id of submittedIds) {
        next.delete(id);
      }
      let hitLimit = false;
      for (const id of failedIds) {
        if (next.has(id)) continue;
        if (next.size >= MAX_BULK_SELECTION) {
          hitLimit = true;
          break;
        }
        next.add(id);
      }
      if (hitLimit) {
        toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
      }
      commitSelectedIds(next);
      if (next.size === 0) {
        setExplicitMode(false);
        anchorRef.current = null;
      }
    },
    [commitSelectedIds]
  );

  const toggleCard = React.useCallback(
    (card: KanbanCard, listCards: KanbanCard[], opts?: { shiftKey?: boolean }) => {
      if (!enabled) return;

      const next = new Set(selectedIdsRef.current);
      if (
        opts?.shiftKey &&
        anchorRef.current &&
        anchorRef.current.listId === card.listId
      ) {
        const startIdx = listCards.findIndex((c) => c.id === anchorRef.current?.cardId);
        const endIdx = listCards.findIndex((c) => c.id === card.id);
        if (startIdx !== -1 && endIdx !== -1) {
          const [from, to] = startIdx <= endIdx ? [startIdx, endIdx] : [endIdx, startIdx];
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
          commitSelectedIds(next);
          anchorRef.current = { cardId: card.id, listId: card.listId };
          return;
        }
      }

      if (next.has(card.id)) {
        next.delete(card.id);
      } else {
        if (next.size >= MAX_BULK_SELECTION) {
          toast.warning(`You can select at most ${MAX_BULK_SELECTION} cards at once.`);
          anchorRef.current = { cardId: card.id, listId: card.listId };
          return;
        }
        next.add(card.id);
      }
      commitSelectedIds(next);
      anchorRef.current = { cardId: card.id, listId: card.listId };
    },
    [enabled, commitSelectedIds]
  );

  return {
    selectedIds,
    selectedCount: selectedIds.size,
    isSelectionMode,
    enterSelectionMode,
    clearSelection,
    setSelectedIds,
    reconcileSubmitted,
    toggleCard,
  };
}
