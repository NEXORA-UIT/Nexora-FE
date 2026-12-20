export const POSITION_STEP = 1024;

export interface PositionedList {
  id: string;
  position: number;
}

/**
 * Compute a fractional/midpoint position when moving a list to `targetIndex`
 * within the sorted list of active columns.
 */
export function computeMovedListPosition(
  activeLists: PositionedList[],
  listId: string,
  targetIndex: number
): number | null {
  const sorted = [...activeLists].sort((a, b) => a.position - b.position);
  const currentIndex = sorted.findIndex((item) => item.id === listId);
  if (currentIndex < 0) return null;

  const remaining = sorted.filter((item) => item.id !== listId);
  if (remaining.length === 0) return POSITION_STEP;

  if (targetIndex <= 0) {
    return remaining[0].position - POSITION_STEP;
  }
  if (targetIndex >= remaining.length) {
    return remaining[remaining.length - 1].position + POSITION_STEP;
  }

  const prev = remaining[targetIndex - 1];
  const next = remaining[targetIndex];
  return (prev.position + next.position) / 2;
}
