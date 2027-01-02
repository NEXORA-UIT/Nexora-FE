import * as React from "react";
import {
  DndContext,
  DragOverlay,
  closestCorners,
  pointerWithin,
  type CollisionDetection,
} from "@dnd-kit/core";
import { SortableContext, verticalListSortingStrategy, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { KanbanColumn } from "./KanbanColumn";
import { KanbanCard } from "./KanbanCard";
import { AddColumnInline } from "./AddColumnInline";
import { MobileColumnSelector } from "./MobileColumnSelector";
import { useKanbanDnd } from "@/hooks/useKanbanDnd";
import { LIST_DROP_TARGET_PREFIX } from "@/hooks/useKanbanDnd";
import { useAuthenticatedBoardMedia } from "@/hooks/useAuthenticatedBoardMedia";
import type {
  KanbanList,
  KanbanCard as KanbanCardType,
  ListCategory,
  MoveCardInput,
  CardMoveResult,
} from "@/types";
import {
  BOARD_BACKGROUNDS,
  DEFAULT_BOARD_BACKGROUND,
  resolveBoardBackgroundPreset,
  type BoardBackgroundPreset,
} from "./board-background";

const kanbanCollisionDetection: CollisionDetection = (args) => {
  const pointerCollisions = pointerWithin(args);
  const cardCollisions = pointerCollisions.filter(
    (collision) => !String(collision.id).startsWith(LIST_DROP_TARGET_PREFIX)
  );

  if (cardCollisions.length > 0) return cardCollisions;
  if (pointerCollisions.length > 0) return pointerCollisions;
  return closestCorners(args);
};

export interface KanbanBoardProps {
  lists: KanbanList[];
  onCommitMoveCard: (
    cardId: string,
    payload: MoveCardInput
  ) => Promise<CardMoveResult> | CardMoveResult;
  confirmedLists?: KanbanList[];
  refreshVersion?: number;
  onCheckMove?: () => Promise<void>;
  onAddCard: (listId: string, title: string) => Promise<void> | void;
  onAddColumn: (name: string, category: ListCategory) => Promise<void> | void;
  onCardClick?: (card: KanbanCardType) => void;
  onColumnOptionsClick?: (list: KanbanList) => void;
  onUpdateList?: (
    listId: string,
    payload: { name?: string; category?: ListCategory }
  ) => Promise<void> | void;
  onMoveList?: (listId: string, direction: "left" | "right") => Promise<void> | void;
  onArchiveList?: (
    listId: string,
    payload?: { moveCardsToListId?: string; archiveCards?: boolean }
  ) => Promise<void> | void;
  backgroundPreset?: BoardBackgroundPreset;
  backgroundUrl?: string | null;
  isSelectionMode?: boolean;
  selectedCardIds?: ReadonlySet<string>;
  onToggleCard?: (
    card: KanbanCardType,
    listCards: KanbanCardType[],
    opts?: { shiftKey?: boolean }
  ) => void;
}

const SortableCardItem: React.FC<{
  card: KanbanCardType;
  onClick?: (card: KanbanCardType) => void;
  isMovePending?: boolean;
  moveError?: string;
  isCheckingMove?: boolean;
  onDismissMoveError?: () => void;
  onCheckMove?: () => void;
  isSelectionMode?: boolean;
  isSelected?: boolean;
  onToggleSelect?: (card: KanbanCardType, shiftKey: boolean) => void;
}> = ({ card, onClick, isMovePending, isSelectionMode, isSelected, onToggleSelect, ...feedback }) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: Boolean(isMovePending || isSelectionMode),
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
  };

  const sortableAttributes = isSelectionMode
    ? { ...attributes, "aria-disabled": undefined }
    : attributes;
  const sortableListeners = isSelectionMode ? undefined : listeners;

  return (
    <div ref={setNodeRef} style={style} {...sortableAttributes} {...sortableListeners}>
      <KanbanCard
        card={card}
        onClick={onClick}
        isDragging={isDragging}
        isMovePending={isMovePending}
        isSelectionMode={isSelectionMode}
        isSelected={isSelected}
        onToggleSelect={onToggleSelect}
        {...feedback}
      />
    </div>
  );
};

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  lists,
  onCommitMoveCard,
  confirmedLists,
  refreshVersion,
  onCheckMove,
  onAddCard,
  onAddColumn,
  onCardClick,
  onColumnOptionsClick,
  onUpdateList,
  onMoveList,
  onArchiveList,
  backgroundPreset = DEFAULT_BOARD_BACKGROUND,
  backgroundUrl = null,
  isSelectionMode = false,
  selectedCardIds,
  onToggleCard,
}) => {
  const [addingCardListId, setAddingCardListId] = React.useState<string | null>(null);
  const [activeColumnId, setActiveColumnId] = React.useState<string | null>(lists[0]?.id || null);
  const { resolvedUrl: resolvedBackgroundUrl, hasError: backgroundLoadError } =
    useAuthenticatedBoardMedia(backgroundUrl);
  const activePreset = resolveBoardBackgroundPreset(backgroundPreset);
  const canvasBackgroundStyle: React.CSSProperties =
    resolvedBackgroundUrl && !backgroundLoadError
      ? {
          backgroundImage: `url(${JSON.stringify(resolvedBackgroundUrl)})`,
          backgroundSize: "cover",
          backgroundPosition: "center",
          backgroundRepeat: "no-repeat",
        }
      : {
          ...BOARD_BACKGROUNDS[activePreset].style,
          backgroundSize: "cover",
          backgroundAttachment: "fixed",
        };

  React.useEffect(() => {
    if (!activeColumnId && lists[0]?.id) {
      setActiveColumnId(lists[0].id);
    }
  }, [lists, activeColumnId]);

  const handleSelectColumn = (listId: string) => {
    setActiveColumnId(listId);
    const container = scrollContainerRef.current;
    if (container) {
      const colEl = container.querySelector(`[data-column-id="${listId}"]`);
      if (colEl) {
        colEl.scrollIntoView({ behavior: "smooth", inline: "center", block: "nearest" });
      }
    }
  };

  // Canvas horizontal panning state & refs
  const scrollContainerRef = React.useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = React.useState(false);
  const isMouseDownRef = React.useRef(false);
  const startXRef = React.useRef(0);
  const scrollLeftRef = React.useRef(0);

  const {
    sensors,
    activeCard,
    previewLists,
    handleDragStart,
    handleDragOver,
    handleDragEnd,
    handleDragCancel,
    moveFeedback,
    dismissMoveError,
    checkMove,
  } = useKanbanDnd({
    lists,
    onCommitMoveCard,
    confirmedLists,
    refreshVersion,
    onCheckMove,
  });

  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    // Only primary left button
    if (e.button !== 0) return;

    // Do not initiate canvas panning if a card is actively dragged by dnd-kit
    if (activeCard) return;

    const target = e.target as HTMLElement | null;
    if (!target) return;

    // Filter out interactive elements, column containers, buttons, and cards
    const interactive = target.closest(
      'button, input, textarea, select, a, [role="button"], form, [data-no-pan="true"]'
    );
    if (interactive) return;

    const container = scrollContainerRef.current;
    if (!container) return;

    isMouseDownRef.current = true;
    startXRef.current = e.pageX - container.offsetLeft;
    scrollLeftRef.current = container.scrollLeft;

    try {
      container.setPointerCapture(e.pointerId);
    } catch {
      // Ignore if pointer capture is unsupported or already set
    }
  };

  const handleCanvasPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMouseDownRef.current) return;
    const container = scrollContainerRef.current;
    if (!container) return;

    const x = e.pageX - container.offsetLeft;
    const distance = x - startXRef.current;

    if (Math.abs(distance) > 3) {
      if (!isPanning) {
        setIsPanning(true);
      }
      container.scrollLeft = scrollLeftRef.current - distance;
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!isMouseDownRef.current) return;
    isMouseDownRef.current = false;
    setIsPanning(false);

    const container = scrollContainerRef.current;
    if (container) {
      try {
        container.releasePointerCapture(e.pointerId);
      } catch {
        // Ignore
      }
    }
  };

  const sourceLists = confirmedLists ?? lists;
  const unfilteredCardCountByListId = React.useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of sourceLists) {
      counts.set(item.id, item.cards.length);
    }
    return counts;
  }, [sourceLists]);

  return (
    <div className="flex flex-col gap-1">
      {/* 1. Mobile Segmented Column Selector Pills */}
      <MobileColumnSelector
        lists={previewLists}
        activeListId={activeColumnId}
        onSelect={handleSelectColumn}
      />

      <DndContext
        sensors={sensors}
        collisionDetection={kanbanCollisionDetection}
        onDragStart={handleDragStart}
        onDragOver={handleDragOver}
        onDragEnd={handleDragEnd}
        onDragCancel={handleDragCancel}
      >
        <div
          ref={scrollContainerRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerMove={handleCanvasPointerMove}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className={`scrollbar-thin flex min-h-[calc(100vh-230px)] snap-x snap-mandatory items-start gap-4 overflow-x-auto rounded-3xl border border-white/70 p-3 pb-6 pr-6 shadow-inner sm:snap-none sm:gap-5 sm:p-4 sm:pb-6 sm:pr-10 ${
            isPanning ? "cursor-grabbing select-none" : "cursor-grab"
          }`}
          style={canvasBackgroundStyle}
          role="region"
          aria-label="Board canvas"
        >
          {previewLists.map((list, index) => (
            <KanbanColumn
              key={list.id}
              list={list}
              allLists={sourceLists}
              unfilteredCardCount={unfilteredCardCountByListId.get(list.id) ?? list.cards.length}
              canMoveLeft={index > 0}
              canMoveRight={index < previewLists.length - 1}
              isAddingCard={addingCardListId === list.id}
              onSetAddingCard={(isAdding) => setAddingCardListId(isAdding ? list.id : null)}
              onAddCard={(title) => onAddCard(list.id, title)}
              onColumnOptionsClick={onColumnOptionsClick}
              onUpdateList={onUpdateList}
              onMoveList={onMoveList}
              onArchiveList={onArchiveList}
            >
              <SortableContext
                items={list.cards.map((c) => c.id)}
                strategy={verticalListSortingStrategy}
              >
                {list.cards.map((card) => (
                  <SortableCardItem
                    key={card.id}
                    card={card}
                    onClick={onCardClick}
                    isMovePending={moveFeedback[card.id]?.state === "pending"}
                    moveError={
                      moveFeedback[card.id]?.state === "failed" ? "Move not saved" : undefined
                    }
                    isCheckingMove={moveFeedback[card.id]?.checking}
                    onDismissMoveError={() => dismissMoveError(card.id)}
                    onCheckMove={() => {
                      void checkMove(card.id);
                    }}
                    isSelectionMode={isSelectionMode}
                    isSelected={Boolean(selectedCardIds?.has(card.id))}
                    onToggleSelect={
                      onToggleCard
                        ? (targetCard, shiftKey) =>
                            onToggleCard(targetCard, list.cards, { shiftKey })
                        : undefined
                    }
                  />
                ))}
              </SortableContext>
            </KanbanColumn>
          ))}

          {/* Far Right: Add Column Button */}
          <AddColumnInline onAdd={onAddColumn} />

          {/* Rightmost padding spacer to guarantee full visibility without clipping */}
          <div className="pointer-events-none w-8 shrink-0" aria-hidden="true" />
        </div>

        {/* Floating Drag Overlay */}
        <DragOverlay
          dropAnimation={{ duration: 150, easing: "cubic-bezier(0.18, 0.67, 0.6, 1.22)" }}
        >
          {activeCard ? <KanbanCard card={activeCard} isDragging /> : null}
        </DragOverlay>
      </DndContext>
    </div>
  );
};
