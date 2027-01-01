import * as React from "react";
import { AlertCircle, RotateCcw } from "lucide-react";
import type { KanbanList, KanbanCard } from "@/types";
import { useBoardPlanningMetrics } from "@/hooks/board/useBoardPlanningMetrics";
import {
  applyHydratedDependencies,
  useBoardPlanningDependencies,
  type DependencySyncSignal,
} from "@/hooks/board/useBoardPlanningDependencies";
import { buildCardCategoryMap, detectScheduleWarnings } from "@/utils";
import { PlanningDashboardMetrics } from "./PlanningDashboardMetrics";
import { PlanningScheduleWarnings } from "./PlanningScheduleWarnings";
import { PlanningDependencyOverview } from "./PlanningDependencyOverview";

export interface BoardPlanningViewProps {
  boardId: string;
  lists: KanbanList[];
  allLists?: KanbanList[];
  refreshKey?: number;
  externalDependencySync?: DependencySyncSignal | null;
  hasActiveFilter?: boolean;
  canManageDependencies?: boolean;
  onCardClick: (card: KanbanCard) => void;
  onAddDependency?: (cardId: string, prerequisiteCardId: string) => Promise<void>;
  onDeleteDependency?: (cardId: string, dependencyId: string) => Promise<void>;
}

export const BoardPlanningView: React.FC<BoardPlanningViewProps> = ({
  boardId,
  lists,
  allLists,
  refreshKey,
  externalDependencySync,
  hasActiveFilter = false,
  canManageDependencies = false,
  onCardClick,
  onAddDependency,
  onDeleteDependency,
}) => {
  const effectiveAllLists = allLists ?? lists;

  const {
    metrics,
    isLoading: isMetricsLoading,
    error: metricsError,
    isEstimated,
    retry: retryMetrics,
  } = useBoardPlanningMetrics(boardId, effectiveAllLists, refreshKey);

  const {
    dependenciesByCardId,
    isLoading: isDepsLoading,
    partialFailureCount,
    retry: retryDeps,
    refreshCardDependencies,
    removeCardDependencyLocally,
    recordPartialFailure,
  } = useBoardPlanningDependencies(boardId, effectiveAllLists, refreshKey, externalDependencySync);

  const hydratedAllLists = React.useMemo(
    () => applyHydratedDependencies(effectiveAllLists, dependenciesByCardId),
    [effectiveAllLists, dependenciesByCardId]
  );

  const hydratedFilteredLists = React.useMemo(
    () => applyHydratedDependencies(lists, dependenciesByCardId, hydratedAllLists),
    [lists, dependenciesByCardId, hydratedAllLists]
  );

  const allCards = React.useMemo(
    () => hydratedAllLists.flatMap((list) => list.cards),
    [hydratedAllLists]
  );

  const visibleCards = React.useMemo(
    () => hydratedFilteredLists.flatMap((list) => list.cards),
    [hydratedFilteredLists]
  );

  const cardCategories = React.useMemo(
    () => buildCardCategoryMap(hydratedAllLists),
    [hydratedAllLists]
  );

  const warnings = React.useMemo(
    () => detectScheduleWarnings(hydratedFilteredLists, hydratedAllLists),
    [hydratedFilteredLists, hydratedAllLists]
  );

  const handleCardClickById = React.useCallback(
    (cardId: string) => {
      const card = allCards.find((candidate) => candidate.id === cardId);
      if (card) {
        onCardClick(card);
      }
    },
    [allCards, onCardClick]
  );

  const handleAddDependency = React.useMemo(() => {
    if (!onAddDependency) return undefined;
    return async (cardId: string, prerequisiteCardId: string) => {
      await onAddDependency(cardId, prerequisiteCardId);
      try {
        await refreshCardDependencies(cardId);
      } catch {
        // Mutation succeeded; retain existing snapshot and surface incomplete state with Retry.
        recordPartialFailure();
      }
    };
  }, [onAddDependency, refreshCardDependencies, recordPartialFailure]);

  const handleDeleteDependency = React.useMemo(() => {
    if (!onDeleteDependency) return undefined;
    return async (cardId: string, dependencyId: string) => {
      await onDeleteDependency(cardId, dependencyId);
      try {
        await refreshCardDependencies(cardId);
      } catch {
        // Mutation succeeded; remove only the deleted link so remaining links stay intact until Retry.
        removeCardDependencyLocally(cardId, dependencyId);
        recordPartialFailure();
      }
    };
  }, [
    onDeleteDependency,
    refreshCardDependencies,
    removeCardDependencyLocally,
    recordPartialFailure,
  ]);

  return (
    <div className="w-full space-y-6 pb-12 animate-in fade-in-50 duration-200">
      {/* 1. Progress Summary Dashboard (board-wide) */}
      <section aria-labelledby="planning-dashboard-heading" className="space-y-2">
        <h2 id="planning-dashboard-heading" className="sr-only">
          Board Progress Dashboard
        </h2>
        <PlanningDashboardMetrics
          metrics={metrics}
          isLoading={isMetricsLoading}
          isEstimated={isEstimated}
          error={metricsError}
          onRetry={retryMetrics}
        />
      </section>

      {partialFailureCount > 0 && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
        >
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>
              Could not load dependencies for {partialFailureCount}{" "}
              {partialFailureCount === 1 ? "card" : "cards"}. Some links or blocker warnings may be incomplete.
            </span>
          </div>
          <button
            type="button"
            onClick={retryDeps}
            className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100/60"
          >
            <RotateCcw className="h-3 w-3" />
            <span>Retry</span>
          </button>
        </div>
      )}

      {/* 2. Schedule Warnings & Blocker Stream (respects active board filter) */}
      <section aria-labelledby="planning-warnings-heading">
        <h2 id="planning-warnings-heading" className="sr-only">
          Schedule & Blocker Warnings
        </h2>
        <PlanningScheduleWarnings
          warnings={warnings}
          onCardClick={handleCardClickById}
          hasActiveFilter={hasActiveFilter}
          incompleteDependencyCount={partialFailureCount}
        />
      </section>

      {/* 3. Two-Way Dependency Overview (Blocked by / Blocking) */}
      <section aria-labelledby="planning-dependencies-heading">
        <h2 id="planning-dependencies-heading" className="sr-only">
          Dependency Relations Overview
        </h2>
        <PlanningDependencyOverview
          cards={visibleCards}
          allCards={allCards}
          cardCategories={cardCategories}
          onCardClick={handleCardClickById}
          canManage={canManageDependencies}
          hasActiveFilter={hasActiveFilter}
          isHydrating={isDepsLoading}
          onAddDependency={handleAddDependency}
          onDeleteDependency={handleDeleteDependency}
        />
      </section>
    </div>
  );
};
