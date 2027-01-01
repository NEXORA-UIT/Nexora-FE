import * as React from "react";
import { AlertTriangle, AlertCircle, Clock, CheckCircle2, ChevronRight } from "lucide-react";
import type { ScheduleWarning, ScheduleWarningType } from "@/types";

export interface PlanningScheduleWarningsProps {
  warnings: ScheduleWarning[];
  onCardClick: (cardId: string) => void;
  hasActiveFilter?: boolean;
  incompleteDependencyCount?: number;
}

export const PlanningScheduleWarnings: React.FC<PlanningScheduleWarningsProps> = ({
  warnings,
  onCardClick,
  hasActiveFilter = false,
  incompleteDependencyCount = 0,
}) => {
  const [activeTab, setActiveTab] = React.useState<"ALL" | ScheduleWarningType>("ALL");

  const overdueCount = warnings.filter((w) => w.type === "OVERDUE").length;
  const blockersCount = warnings.filter((w) => w.type === "BLOCKER").length;
  const conflictsCount = warnings.filter((w) => w.type === "CONFLICT").length;

  const filteredWarnings = warnings.filter((w) => {
    if (activeTab === "ALL") return true;
    return w.type === activeTab;
  });

  return (
    <div className="space-y-4 rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs select-none">
      {/* Header and Filter Tabs */}
      <div className="flex flex-col justify-between gap-3 border-b border-neutral-100 pb-3 lg:flex-row lg:items-center">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-sm font-semibold text-neutral-900">
              Schedule & Blocker Warnings
            </h3>
            {hasActiveFilter && (
              <span className="rounded-md border border-primary-200 bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">
                Filtered view
              </span>
            )}
          </div>
          <p className="text-xs text-neutral-500">
            Automated alerts for deadlines, blocked dependencies, and schedule conflicts.
          </p>
        </div>

        {/* Category Tabs */}
        <div className="flex max-w-full flex-wrap items-center gap-1 self-start rounded-lg border border-neutral-200/60 bg-neutral-100 p-1 lg:self-auto">
          {(
            [
              { key: "ALL", label: `All (${warnings.length})` },
              { key: "BLOCKER", label: `Blockers (${blockersCount})` },
              { key: "OVERDUE", label: `Overdue (${overdueCount})` },
              { key: "CONFLICT", label: `Date Conflicts (${conflictsCount})` },
            ] as const
          ).map(({ key, label }) => (
            <button
              key={key}
              type="button"
              onClick={() => setActiveTab(key)}
              className={`shrink-0 cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium tabular-nums transition-[background-color,color] duration-150 ease-out ${
                activeTab === key
                  ? "bg-white font-semibold text-neutral-900 shadow-2xs"
                  : "text-neutral-500 hover:text-neutral-900"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Warnings List or Empty State */}
      {warnings.length === 0 && incompleteDependencyCount > 0 ? (
        <div
          role="status"
          className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900"
        >
          <AlertCircle className="h-5 w-5 shrink-0 text-amber-600" aria-hidden="true" />
          <div>
            <p className="font-semibold text-amber-950">Dependency status could not be verified</p>
            <p className="text-amber-800">
              Blocker checks are incomplete for {incompleteDependencyCount}{" "}
              {incompleteDependencyCount === 1 ? "card" : "cards"}. Retry loading dependencies to
              confirm schedule health.
            </p>
          </div>
        </div>
      ) : warnings.length === 0 ? (
        <div className="flex items-center gap-3 rounded-lg border border-emerald-200 bg-emerald-50/50 p-4 text-xs text-emerald-800">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-600" />
          <div>
            <p className="font-semibold text-emerald-900">All scheduled cards are on track</p>
            <p className="text-emerald-700">
              {hasActiveFilter
                ? "No blockers or date conflicts detected among filtered cards."
                : "No blockers or date conflicts detected across the board."}
            </p>
          </div>
        </div>
      ) : filteredWarnings.length === 0 ? (
        <p className="py-6 text-center text-xs italic text-neutral-400">
          No warnings in this category.
        </p>
      ) : (
        <div className="space-y-2">
          {filteredWarnings.map((warning) => {
            const isOverdue = warning.type === "OVERDUE";
            const isBlocker = warning.type === "BLOCKER";

            return (
              <button
                key={warning.id}
                type="button"
                onClick={() => onCardClick(warning.cardId)}
                className="group flex w-full cursor-pointer items-center justify-between rounded-lg border border-neutral-200/80 bg-neutral-50/50 p-3 text-left transition-[background-color,border-color] duration-150 ease-out hover:border-neutral-300 hover:bg-neutral-100/60"
              >
                <div className="flex min-w-0 items-start gap-3 pr-3">
                  <div className="mt-0.5 shrink-0">
                    {isOverdue ? (
                      <AlertCircle className="h-4 w-4 text-error-600" />
                    ) : isBlocker ? (
                      <AlertTriangle className="h-4 w-4 text-amber-600" />
                    ) : (
                      <Clock className="h-4 w-4 text-purple-600" />
                    )}
                  </div>

                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-600">
                        {warning.cardCode}
                      </span>
                      <span className="truncate text-xs font-semibold text-neutral-900">
                        {warning.cardTitle}
                      </span>

                      {isOverdue && (
                        <span className="rounded border border-error-200 bg-error-50 px-1.5 py-0.5 text-[10px] font-semibold text-error-700">
                          Overdue
                        </span>
                      )}
                      {isBlocker && (
                        <span className="rounded border border-amber-200 bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                          Blocked
                        </span>
                      )}
                      {warning.type === "CONFLICT" && (
                        <span className="rounded border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-700">
                          Date Conflict
                        </span>
                      )}
                    </div>

                    <p className="line-clamp-1 text-xs text-neutral-600">
                      {warning.message}
                    </p>
                  </div>
                </div>

                <div className="flex shrink-0 items-center text-neutral-400 transition-colors group-hover:text-neutral-700">
                  <ChevronRight className="h-4 w-4" />
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
