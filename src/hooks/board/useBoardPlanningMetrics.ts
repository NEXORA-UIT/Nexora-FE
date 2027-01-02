import * as React from "react";
import { boardApi } from "@/apis";
import type { BoardDashboard, KanbanList } from "@/types";
import { getBoardDashboardMetrics } from "@/utils";
import { getUserFacingApiError } from "@/utils/api-error-message";

export interface UseBoardPlanningMetricsResult {
  metrics: BoardDashboard;
  isLoading: boolean;
  error: string | null;
  isEstimated: boolean;
  retry: () => void;
}

/**
 * Fetches GET /boards/:boardId/dashboard only when boardId, refreshKey, or manual retry changes.
 * Never refetches on local search/filter list reference changes.
 */
export function useBoardPlanningMetrics(
  boardId: string,
  allLists: KanbanList[],
  refreshKey?: number
): UseBoardPlanningMetricsResult {
  const [apiMetrics, setApiMetrics] = React.useState<BoardDashboard | null>(null);
  const [isLoading, setIsLoading] = React.useState<boolean>(true);
  const [error, setError] = React.useState<string | null>(null);
  const [retryCounter, setRetryCounter] = React.useState<number>(0);
  const requestIdRef = React.useRef<number>(0);
  const prevBoardIdRef = React.useRef<string>(boardId);

  React.useEffect(() => {
    const requestId = ++requestIdRef.current;
    if (prevBoardIdRef.current !== boardId) {
      prevBoardIdRef.current = boardId;
      setApiMetrics(null);
    }
    setIsLoading(true);
    setError(null);

    boardApi
      .getBoardDashboard(boardId)
      .then((data) => {
        if (requestId !== requestIdRef.current) return;
        setApiMetrics(data);
        setError(null);
      })
      .catch((cause) => {
        if (requestId !== requestIdRef.current) return;
        setApiMetrics(null);
        setError(getUserFacingApiError(cause, "Could not load board metrics."));
      })
      .finally(() => {
        if (requestId === requestIdRef.current) {
          setIsLoading(false);
        }
      });
  }, [boardId, refreshKey, retryCounter]);

  const fallbackMetrics = React.useMemo(
    () => getBoardDashboardMetrics(allLists),
    [allLists]
  );

  const retry = React.useCallback(() => {
    setRetryCounter((prev) => prev + 1);
  }, []);

  const isBoardChanged = prevBoardIdRef.current !== boardId;
  const effectiveApiMetrics = isBoardChanged ? null : apiMetrics;
  const isEstimated = effectiveApiMetrics === null;

  return {
    metrics: effectiveApiMetrics ?? fallbackMetrics,
    isLoading,
    error,
    isEstimated,
    retry,
  };
}
