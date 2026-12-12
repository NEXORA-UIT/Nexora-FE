import * as React from "react";
import {
  useSensor,
  useSensors,
  PointerSensor,
  KeyboardSensor,
  type DragStartEvent,
  type DragOverEvent,
  type DragEndEvent,
  type DragCancelEvent,
  type ClientRect,
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";
import type { KanbanList, KanbanCard, MoveCardInput } from "@/types";
import type { CardMoveResult } from "@/types";
import { useCardMoveFeedback } from "./useCardMoveFeedback";

export const LIST_DROP_TARGET_PREFIX = "list-drop:";

export function getListDropTargetId(listId: string): string {
  return `${LIST_DROP_TARGET_PREFIX}${listId}`;
}

function getTargetListId(lists: KanbanList[], overId: string): string | undefined {
  if (overId.startsWith(LIST_DROP_TARGET_PREFIX)) {
    const listId = overId.slice(LIST_DROP_TARGET_PREFIX.length);
    return lists.some((list) => list.id === listId) ? listId : undefined;
  }

  return lists.find((list) => list.cards.some((card) => card.id === overId))?.id;
}

function getInsertionIndex(
  destinationCards: KanbanCard[],
  activeId: string,
  overId: string,
  sourceListId: string,
  destinationListId: string,
  sourceCards: KanbanCard[],
  activeRect: ClientRect | null,
  overRect: ClientRect | null
): number {
  if (overId.startsWith(LIST_DROP_TARGET_PREFIX)) return destinationCards.length;

  const overIndex = destinationCards.findIndex((card) => card.id === overId);
  if (overIndex < 0) return destinationCards.length;

  if (activeRect && overRect) {
    const activeCenterY = activeRect.top + activeRect.height / 2;
    const overCenterY = overRect.top + overRect.height / 2;
    return overIndex + Number(activeCenterY > overCenterY);
  }

  if (sourceListId === destinationListId) {
    const sourceIndex = sourceCards.findIndex((card) => card.id === activeId);
    const overSourceIndex = sourceCards.findIndex((card) => card.id === overId);
    return overIndex + Number(sourceIndex < overSourceIndex);
  }

  return overIndex;
}

function moveCardInPreview(
  lists: KanbanList[],
  activeId: string,
  overId: string,
  activeCard: KanbanCard,
  activeRect: ClientRect | null = null,
  overRect: ClientRect | null = null
): KanbanList[] {
  const sourceList = lists.find((list) => list.cards.some((card) => card.id === activeId));
  const destinationListId = getTargetListId(lists, overId);
  const destinationList = lists.find((list) => list.id === destinationListId);

  if (!sourceList || !destinationList || overId === activeId) return lists;

  const sourceCards = sourceList.cards;
  const destinationCards =
    sourceList.id === destinationList.id
      ? sourceCards.filter((card) => card.id !== activeId)
      : destinationList.cards;
  const insertionIndex = getInsertionIndex(
    destinationCards,
    activeId,
    overId,
    sourceList.id,
    destinationList.id,
    sourceCards,
    activeRect,
    overRect
  );
  const movedCard = { ...activeCard, listId: destinationList.id };
  const nextDestinationCards = [...destinationCards];
  nextDestinationCards.splice(insertionIndex, 0, movedCard);

  return lists.map((list) => {
    if (list.id === sourceList.id && list.id === destinationList.id) {
      return { ...list, cards: nextDestinationCards };
    }
    if (list.id === sourceList.id) {
      return { ...list, cards: sourceCards.filter((card) => card.id !== activeId) };
    }
    if (list.id === destinationList.id) {
      return { ...list, cards: nextDestinationCards };
    }
    return list;
  });
}

function getRect(rect: { current: { translated: ClientRect | null } }): ClientRect | null {
  return rect.current.translated;
}

function applyPendingPlacements(
  lists: KanbanList[],
  pending: Map<string, { listId: string; index: number }>
): KanbanList[] {
  let next = lists;
  for (const [id, placement] of pending) {
    const card = lists.flatMap((l) => l.cards).find((c) => c.id === id);
    if (!card) continue;
    next = next.map((l) => ({ ...l, cards: l.cards.filter((c) => c.id !== id) }));
    next = next.map((l) => {
      if (l.id !== placement.listId) return l;
      const cards = [...l.cards];
      cards.splice(Math.min(placement.index, cards.length), 0, { ...card, listId: l.id });
      return { ...l, cards };
    });
  }
  return next;
}

export interface UseKanbanDndProps {
  lists: KanbanList[];
  onCommitMoveCard: (
    cardId: string,
    payload: MoveCardInput
  ) => Promise<CardMoveResult> | CardMoveResult;
  confirmedLists?: KanbanList[];
  refreshVersion?: number;
  onCheckMove?: () => Promise<void>;
}

export function useKanbanDnd({
  lists,
  onCommitMoveCard,
  confirmedLists = lists,
  refreshVersion,
  onCheckMove,
}: UseKanbanDndProps) {
  const [activeCard, setActiveCard] = React.useState<KanbanCard | null>(null);
  const [previewLists, setPreviewLists] = React.useState<KanbanList[]>(lists);
  const listsRef = React.useRef(lists);
  listsRef.current = lists;
  const pendingPlacements = React.useRef(new Map<string, { listId: string; index: number }>());
  const feedback = useCardMoveFeedback({
    lists: confirmedLists,
    onCommitMoveCard,
    refreshVersion,
    onCheckMove,
  });

  const restoreCard = (current: KanbanList[], id: string): KanbanList[] => {
    const source = listsRef.current.find((l) => l.cards.some((c) => c.id === id));
    const card = source?.cards.find((c) => c.id === id);
    const stripped = current.map((l) => ({ ...l, cards: l.cards.filter((c) => c.id !== id) }));
    if (!source || !card) return stripped;
    return stripped.map((l) => {
      if (l.id !== source.id) return l;
      const sourceIndex = source.cards.findIndex((c) => c.id === id);
      const following = source.cards
        .slice(sourceIndex + 1)
        .find((c) => l.cards.some((existing) => existing.id === c.id));
      const index = following ? l.cards.findIndex((c) => c.id === following.id) : l.cards.length;
      const cards = [...l.cards];
      cards.splice(index, 0, card);
      return { ...l, cards };
    });
  };

  React.useEffect(() => {
    setPreviewLists(applyPendingPlacements(lists, pendingPlacements.current));
  }, [lists]);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 7 },
    }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
    })
  );

  const handleDragStart = (event: DragStartEvent) => {
    const cardId = String(event.active.id);
    if (feedback.isPending(cardId)) return;
    feedback.dismiss(cardId);
    const card = lists.flatMap((list) => list.cards).find((item) => item.id === cardId);
    setActiveCard(card ?? null);
  };

  const handleDragOver = (event: DragOverEvent) => {
    const { active, over } = event;
    if (!over || !activeCard) return;

    const activeId = String(active.id);
    const overId = String(over.id);
    const activeRect = getRect(active.rect);

    setPreviewLists((currentLists) =>
      moveCardInPreview(currentLists, activeId, overId, activeCard, activeRect, over.rect)
    );
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    const currentActiveCard = activeCard;
    setActiveCard(null);

    if (!over || !currentActiveCard) {
      setPreviewLists(applyPendingPlacements(listsRef.current, pendingPlacements.current));
      return;
    }

    const activeId = String(active.id);
    const overId = String(over.id);
    // Recompute from confirmed order, not an already-reordered preview. Otherwise
    // a same-list drop applies its insertion twice and can move back one slot.
    const finalLists =
      overId === activeId
        ? previewLists
        : moveCardInPreview(
            lists,
            activeId,
            overId,
            currentActiveCard,
            getRect(active.rect),
            over.rect
          );
    const targetListId = getTargetListId(finalLists, overId);
    const targetList = finalLists.find((list) => list.id === targetListId);
    const sourceList = lists.find((list) => list.cards.some((card) => card.id === activeId));

    if (!targetList) {
      setPreviewLists(applyPendingPlacements(listsRef.current, pendingPlacements.current));
      return;
    }

    const finalIndex = targetList.cards.findIndex((card) => card.id === activeId);
    if (sourceList?.id === targetList.id) {
      const originalIndex = sourceList.cards.findIndex((card) => card.id === activeId);
      if (finalIndex === originalIndex) {
        setPreviewLists(applyPendingPlacements(listsRef.current, pendingPlacements.current));
        return;
      }
    }

    const targetCardsExcludingActive = targetList.cards.filter((card) => card.id !== activeId);
    const position = finalIndex >= 0 ? finalIndex : targetCardsExcludingActive.length;

    if (feedback.isPending(activeId)) return;
    pendingPlacements.current.set(activeId, { listId: targetList.id, index: finalIndex });
    const result = await feedback.commit(
      activeId,
      {
        targetListId: targetList.id,
        position,
        updatedAt: currentActiveCard.updatedAt,
      },
      finalLists
    );
    pendingPlacements.current.delete(activeId);
    if (result.status !== "saved") {
      setPreviewLists((current) =>
        applyPendingPlacements(restoreCard(current, activeId), pendingPlacements.current)
      );
    } else {
      // Siblings still have pre-normalization positions until the full GET arrives.
      // Preserve the requested insertion order rather than sorting those stale numbers.
      setPreviewLists((current) => {
        const enriched =
          listsRef.current.flatMap((l) => l.cards).find((c) => c.id === activeId) ??
          current.flatMap((l) => l.cards).find((c) => c.id === activeId) ??
          currentActiveCard;
        const saved = {
          ...enriched,
          listId: result.card.listId,
          position: result.card.position,
          updatedAt: result.card.updatedAt,
          statusGroup: result.card.statusGroup ?? enriched.statusGroup,
        };
        return applyPendingPlacements(
          current.map((l) => {
            const cards = l.cards.filter((c) => c.id !== activeId);
            if (l.id === saved.listId) cards.splice(Math.min(position, cards.length), 0, saved);
            return { ...l, cards };
          }),
          pendingPlacements.current
        );
      });
    }
  };

  const handleDragCancel = (_event: DragCancelEvent) => {
    setActiveCard(null);
    setPreviewLists(applyPendingPlacements(listsRef.current, pendingPlacements.current));
  };

  return {
    sensors,
    activeCard,
    previewLists,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
    moveFeedback: feedback.attempts,
    dismissMoveError: feedback.dismiss,
    checkMove: feedback.check,
  };
}
