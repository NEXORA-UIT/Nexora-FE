import * as React from "react";
import { AlertCircle, CheckCircle2, Clock, Layers, RotateCcw, AlertTriangle } from "lucide-react";
import type { BoardDashboard } from "@/types";

export interface PlanningDashboardMetricsProps {
  metrics: BoardDashboard;
  isLoading?: boolean;
  isEstimated?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const PlanningDashboardMetrics: React.FC<PlanningDashboardMetricsProps> = ({
  metrics,
  isLoading = false,
  isEstimated = false,
  error = null,
  onRetry,
}) => {
  if (isLoading) {
    return (
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {[1, 2, 3, 4].map((i) => (
          <div
            key={i}
            data-testid="metric-skeleton"
            className="animate-pulse space-y-3 rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs"
          >
            <div className="h-4 w-24 rounded bg-neutral-200" />
            <div className="h-7 w-16 rounded bg-neutral-200" />
            <div className="h-3 w-32 rounded bg-neutral-100" />
          </div>
        ))}
      </div>
    );
  }

  const rate = Math.min(100, Math.max(0, metrics.completionRate || 0));
  const hasCards = metrics.totalCards > 0;
  const isOverdueRisk = metrics.overdueCards > 0;

  return (
    <div className="space-y-3 select-none">
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
        >
          <div className="flex min-w-0 items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
            <span>{error}</span>
            {isEstimated && (
              <span className="shrink-0 rounded border border-amber-300 bg-white px-1.5 py-0.5 text-[10px] font-semibold text-amber-800">
                Estimated
              </span>
            )}
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-amber-300 bg-white px-2.5 py-1 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100/60"
            >
              <RotateCcw className="h-3 w-3" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-4 lg:grid-cols-4">
        {/* 1. Completion Rate & Progress */}
        <div className="flex flex-col justify-between rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <span className="flex items-center gap-1.5">
              <span>Completion Rate</span>
              {isEstimated && !error && (
                <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold normal-case tracking-normal text-amber-700">
                  Estimated
                </span>
              )}
            </span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold tracking-tight tabular-nums text-neutral-900">
              {hasCards ? `${metrics.completionRate}%` : "0%"}
            </div>
            <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
              <div
                className="h-full rounded-full bg-emerald-500 transition-[width] duration-300 ease-out"
                style={{ width: `${rate}%` }}
              />
            </div>
          </div>
          <p className="text-xs tabular-nums text-neutral-500">
            {metrics.completedCards} of {metrics.totalCards} cards completed
          </p>
        </div>

        {/* 2. Total Cards */}
        <div className="flex flex-col justify-between rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <span>Total Cards</span>
            <Layers className="h-4 w-4 text-primary-600" />
          </div>
          <div className="my-2">
            <div className="text-2xl font-bold tracking-tight tabular-nums text-neutral-900">
              {metrics.totalCards}
            </div>
          </div>
          <p className="text-xs text-neutral-500">
            {hasCards ? "All active cards across lists" : "No cards in this board yet"}
          </p>
        </div>

        {/* 3. Active Workload Breakdown (In Progress & To Do) */}
        <div className="flex flex-col justify-between rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs">
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider text-neutral-500">
            <span>Active Workload</span>
            <Clock className="h-4 w-4 text-amber-600" />
          </div>
          <div className="my-2 flex items-baseline gap-4">
            <div>
              <span className="text-2xl font-bold tracking-tight tabular-nums text-amber-600">
                {metrics.inProgressCards}
              </span>
              <span className="ml-1 text-xs font-medium text-neutral-500">In Progress</span>
            </div>
            <div className="text-neutral-300">/</div>
            <div>
              <span className="text-2xl font-bold tracking-tight tabular-nums text-neutral-700">
                {metrics.todoCards}
              </span>
              <span className="ml-1 text-xs font-medium text-neutral-500">To Do</span>
            </div>
          </div>
          <p className="text-xs text-neutral-500">Work currently in active pipeline</p>
        </div>

        {/* 4. Overdue Cards */}
        <div
          className={`flex flex-col justify-between rounded-xl border p-4 shadow-2xs transition-colors ${
            isOverdueRisk
              ? "border-error-200 bg-error-50/40"
              : "border-neutral-200/80 bg-white"
          }`}
        >
          <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wider">
            <span className={isOverdueRisk ? "text-error-700" : "text-neutral-500"}>
              Overdue
            </span>
            <AlertTriangle
              className={`h-4 w-4 ${isOverdueRisk ? "text-error-600" : "text-neutral-400"}`}
            />
          </div>
          <div className="my-2">
            <div
              className={`text-2xl font-bold tracking-tight tabular-nums ${
                isOverdueRisk ? "text-error-700" : "text-neutral-900"
              }`}
            >
              {metrics.overdueCards}
            </div>
          </div>
          <p className={`text-xs ${isOverdueRisk ? "font-medium text-error-600" : "text-neutral-500"}`}>
            {isOverdueRisk ? "Cards requiring immediate attention" : "All cards on track"}
          </p>
        </div>
      </div>
    </div>
  );
};
