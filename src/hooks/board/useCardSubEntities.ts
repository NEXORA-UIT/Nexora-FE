import * as React from "react";
import type { BoardDetail } from "@/types";
import {
  useCardTasks,
  useCardAssignments,
  useCardLabels,
  useCardComments,
  useCardAttachments,
  useCardDependencies,
} from "./sub-entities";

export interface UseCardSubEntitiesOptions {
  selectedCardId: string | null;
  board: BoardDetail | null;
  setBoard: React.Dispatch<React.SetStateAction<BoardDetail | null>>;
  refreshVersion?: number;
  onDependenciesChanged?: (cardId: string) => void;
}

/**
 * Composite aggregator hook for card sub-entities.
 * Combines cohesive sub-hooks for tasks, assignments, labels, comments,
 * attachments, and dependencies into a single backward-compatible interface.
 */
export function useCardSubEntities({
  selectedCardId,
  board,
  setBoard,
  refreshVersion,
  onDependenciesChanged,
}: UseCardSubEntitiesOptions) {
  const tasks = useCardTasks({ selectedCardId, setBoard, refreshVersion });
  const assignments = useCardAssignments({ selectedCardId, setBoard });
  const labels = useCardLabels({ boardId: board?.id, selectedCardId, setBoard });
  const comments = useCardComments({ selectedCardId, setBoard });
  const attachments = useCardAttachments({ selectedCardId, setBoard });
  const dependencies = useCardDependencies({
    selectedCardId,
    board,
    setBoard,
    onDependenciesChanged,
  });

  return {
    ...tasks,
    ...assignments,
    ...labels,
    ...comments,
    ...attachments,
    ...dependencies,
  };
}
