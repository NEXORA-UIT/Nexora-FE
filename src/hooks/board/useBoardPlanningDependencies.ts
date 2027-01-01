import * as React from "react";
import { cardApi } from "@/apis";
import type { CardDependency, KanbanList } from "@/types";
import { buildCardCategoryMap, isCardBlocked, mapWithConcurrency } from "@/utils";

const MAX_PARALLEL_DEPENDENCY_REQUESTS = 5;

export interface DependencySyncSignal {
  cardId: string;
  seq: number;
}

export interface UseBoardPlanningDependenciesResult {
  dependenciesByCardId: ReadonlyMap<string, CardDependency[]>;
  isLoading: boolean;
  partialFailureCount: number;
  retry: () => void;
  refreshCardDependencies: (cardId: string) => Promise<void>;
  invalidateCardDependencies: (cardId: string) => void;
  removeCardDependencyLocally: (cardId: string, dependencyId: string) => void;
  recordPartialFailure: () => void;
}

/**
 * Hydrates card dependencies across all active cards on a board when the Planning tab opens,
 * because GET /boards/:id/cards omits dependencies and BE has no batch endpoint.
 */
export function useBoardPlanningDependencies(
  boardId: string,
  allLists: KanbanList[],
  refreshKey?: number,
  externalSync?: DependencySyncSignal | null
): UseBoardPlanningDependenciesResult {
  const [depsMap, setDepsMap] = React.useState<Map<string, CardDependency[]>>(() => new Map());
  const [isLoading, setIsLoading] = React.useState<boolean>(false);
  const [partialFailureCount, setPartialFailureCount] = React.useState<number>(0);
  const [retryCounter, setRetryCounter] = React.useState<number>(0);

  const boardIdRef = React.useRef<string>(boardId);
  const prevBoardIdRef = React.useRef<string>(boardId);
  const requestIdRef = React.useRef<number>(0);
  const activeBatchCountRef = React.useRef<number>(0);
  const seqRef = React.useRef<number>(0);
  const cardUpdateSeqRef = React.useRef<Map<string, number>>(new Map());
  const lastFullFetchKeyRef = React.useRef<string | null>(null);
  const knownActiveIdsRef = React.useRef<Set<string>>(new Set());
  const lastProcessedSyncSeqRef = React.useRef<number>(externalSync?.seq ?? 0);
  boardIdRef.current = boardId;

  const activeCardIdsKey = React.useMemo(() => {
    return allLists
      .flatMap((list) => list.cards)
      .filter((card) => card.status === "ACTIVE")
      .map((card) => card.id)
      .sort()
      .join(",");
  }, [allLists]);

  const invalidateCardDependencies = React.useCallback((cardId: string) => {
    const seq = ++seqRef.current;
    cardUpdateSeqRef.current.set(cardId, seq);
    setDepsMap((prev) => {
      if (!prev.has(cardId)) return prev;
      const next = new Map(prev);
      next.delete(cardId);
      return next;
    });
  }, []);

  const removeCardDependencyLocally = React.useCallback((cardId: string, dependencyId: string) => {
    const seq = ++seqRef.current;
    cardUpdateSeqRef.current.set(cardId, seq);
    setDepsMap((prev) => {
      const existing = prev.get(cardId);
      if (!existing) return prev;
      const filtered = existing.filter((dep) => dep.id !== dependencyId);
      if (filtered.length === existing.length) return prev;
      const next = new Map(prev);
      next.set(cardId, filtered);
      return next;
    });
  }, []);

  const recordPartialFailure = React.useCallback(() => {
    setPartialFailureCount((prev) => prev + 1);
  }, []);

  React.useEffect(() => {
    if (!externalSync) return;
    if (externalSync.seq === lastProcessedSyncSeqRef.current) return;
    lastProcessedSyncSeqRef.current = externalSync.seq;
    invalidateCardDependencies(externalSync.cardId);
  }, [externalSync, invalidateCardDependencies]);

  React.useEffect(() => {
    const cardIds = activeCardIdsKey ? activeCardIdsKey.split(",") : [];
    const activeIdSet = new Set(cardIds);
    const fullFetchKey = `${boardId}::${refreshKey ?? 0}::${retryCounter}`;
    const isBoardSwitch = prevBoardIdRef.current !== boardId;

    if (isBoardSwitch) {
      prevBoardIdRef.current = boardId;
      cardUpdateSeqRef.current.clear();
      knownActiveIdsRef.current = new Set();
      lastFullFetchKeyRef.current = null;
      setDepsMap(new Map());
      setPartialFailureCount(0);
    }

    const isIncremental = !isBoardSwitch && lastFullFetchKeyRef.current === fullFetchKey;
    let targetCardIds: string[];

    if (isIncremental) {
      // Prune cards removed/archived from the board without refetching unchanged cards.
      for (const id of Array.from(knownActiveIdsRef.current)) {
        if (!activeIdSet.has(id)) {
          knownActiveIdsRef.current.delete(id);
          cardUpdateSeqRef.current.delete(id);
        }
      }
      setDepsMap((prev) => {
        let changed = false;
        const next = new Map(prev);
        for (const id of next.keys()) {
          if (!activeIdSet.has(id)) {
            next.delete(id);
            changed = true;
          }
        }
        return changed ? next : prev;
      });
      targetCardIds = cardIds.filter((id) => !knownActiveIdsRef.current.has(id));
      for (const id of targetCardIds) {
        knownActiveIdsRef.current.add(id);
      }
      if (targetCardIds.length === 0) {
        if (activeBatchCountRef.current === 0) {
          setIsLoading(false);
        }
        return;
      }
    } else {
      lastFullFetchKeyRef.current = fullFetchKey;
      knownActiveIdsRef.current = new Set(cardIds);
      targetCardIds = cardIds;
    }

    const requestId = ++requestIdRef.current;
    const batchStartSeq = ++seqRef.current;
    const shouldStop = () => requestId !== requestIdRef.current;

    if (targetCardIds.length === 0) {
      setDepsMap(new Map());
      setPartialFailureCount(0);
      setIsLoading(false);
      return;
    }

    activeBatchCountRef.current += 1;
    setIsLoading(true);
    if (!isIncremental) {
      setPartialFailureCount(0);
    }

    let failures = 0;
    let batchCompleted = false;
    void mapWithConcurrency(
      targetCardIds,
      MAX_PARALLEL_DEPENDENCY_REQUESTS,
      async (cardId) => {
        try {
          const dependencies = await cardApi.getCardDependencies(cardId);
          return { cardId, dependencies, failed: false as const };
        } catch {
          failures += 1;
          return { cardId, dependencies: null, failed: true as const };
        }
      },
      shouldStop
    )
      .then((results) => {
        if (shouldStop()) return;
        batchCompleted = true;
        setDepsMap((prev) => {
          const next = isIncremental ? new Map(prev) : new Map<string, CardDependency[]>();

          if (!isIncremental) {
            // Preserve any card updated/invalidated while this batch was in flight.
            for (const [cardId, seq] of cardUpdateSeqRef.current.entries()) {
              if (seq >= batchStartSeq && activeIdSet.has(cardId) && prev.has(cardId)) {
                next.set(cardId, prev.get(cardId)!);
              }
            }
          }

          for (const item of results) {
            if (!item || item.failed || !item.dependencies) continue;
            const latestSeq = cardUpdateSeqRef.current.get(item.cardId) ?? 0;
            if (latestSeq >= batchStartSeq) continue;
            next.set(item.cardId, item.dependencies);
          }

          return next;
        });
        setPartialFailureCount((prev) => (isIncremental ? prev + failures : failures));
      })
      .finally(() => {
        activeBatchCountRef.current = Math.max(0, activeBatchCountRef.current - 1);
        if (!shouldStop() || activeBatchCountRef.current === 0) {
          setIsLoading(false);
        }
      });

    return () => {
      if (requestIdRef.current === requestId) {
        requestIdRef.current += 1;
      }
      if (!batchCompleted) {
        // Roll back uncommitted fetch markers so StrictMode remounts or follow-up additions retry cleanly.
        if (isIncremental) {
          for (const id of targetCardIds) {
            knownActiveIdsRef.current.delete(id);
          }
        } else if (lastFullFetchKeyRef.current === fullFetchKey) {
          lastFullFetchKeyRef.current = null;
          knownActiveIdsRef.current = new Set();
        }
      }
    };
  }, [boardId, activeCardIdsKey, refreshKey, retryCounter]);

  const refreshCardDependencies = React.useCallback(async (cardId: string) => {
    const callBoardId = boardIdRef.current;
    const callSeq = ++seqRef.current;
    const fresh = await cardApi.getCardDependencies(cardId);
    if (boardIdRef.current !== callBoardId) return;
    if ((cardUpdateSeqRef.current.get(cardId) ?? 0) > callSeq) return;
    cardUpdateSeqRef.current.set(cardId, callSeq);
    setDepsMap((prev) => {
      const next = new Map(prev);
      next.set(cardId, fresh);
      return next;
    });
  }, []);

  const retry = React.useCallback(() => {
    setRetryCounter((prev) => prev + 1);
  }, []);

  const isBoardMismatch = prevBoardIdRef.current !== boardId;

  return {
    dependenciesByCardId: isBoardMismatch ? new Map() : depsMap,
    isLoading,
    partialFailureCount: isBoardMismatch ? 0 : partialFailureCount,
    retry,
    refreshCardDependencies,
    invalidateCardDependencies,
    removeCardDependencyLocally,
    recordPartialFailure,
  };
}

/**
 * Merges hydrated dependencies into lists and recomputes client-side `isBlocked` / `blockReason`
 * strictly against the provided `statusSourceLists` (unfiltered board lists) in O(N).
 */
export function applyHydratedDependencies(
  lists: KanbanList[],
  depsByCardId: ReadonlyMap<string, CardDependency[]>,
  statusSourceLists?: KanbanList[]
): KanbanList[] {
  const withDeps = lists.map((list) => ({
    ...list,
    cards: list.cards.map((card) =>
      depsByCardId.has(card.id)
        ? { ...card, dependencies: depsByCardId.get(card.id) }
        : card
    ),
  }));
  const source = statusSourceLists ?? withDeps;
  const categoryMap = buildCardCategoryMap(source);
  return withDeps.map((list) => ({
    ...list,
    cards: list.cards.map((card) => {
      const { isBlocked, blockReason } = isCardBlocked(card, source, categoryMap);
      return { ...card, isBlocked, blockReason };
    }),
  }));
}
