import * as React from "react";
import { ChevronLeft, ChevronRight, Calendar as CalendarIcon, PanelRightClose, PanelRightOpen } from "lucide-react";
import { formatPeriodTitle } from "./calendar.utils";

export interface CalendarToolbarProps {
  currentDate: Date;
  onPrevPeriod: () => void;
  onNextPeriod: () => void;
  onToday: () => void;
  unscheduledCount: number;
  isTrayOpen?: boolean;
  onToggleTray?: () => void;
  trayId?: string;
}

const STATUS_LEGEND = [
  { label: "To Do", dotClass: "bg-neutral-400" },
  { label: "In Progress", dotClass: "bg-primary-500" },
  { label: "Done", dotClass: "bg-emerald-500" },
  { label: "Blocked", dotClass: "bg-error-500" },
] as const;

export const CalendarToolbar: React.FC<CalendarToolbarProps> = ({
  currentDate,
  onPrevPeriod,
  onNextPeriod,
  onToday,
  unscheduledCount,
  isTrayOpen = false,
  onToggleTray,
  trayId,
}) => {
  return (
    <div className="flex flex-col gap-2.5 pb-2 lg:flex-row lg:items-center lg:justify-between">
      {/* Left: Month / Year Title + Status Legend */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <h2 className="text-base font-bold tracking-tight text-neutral-900">
          {formatPeriodTitle(currentDate)}
        </h2>

        <div
          aria-label="Status legend"
          className="flex flex-wrap items-center gap-3 text-[11px] font-medium text-neutral-500"
        >
          {STATUS_LEGEND.map(({ label, dotClass }) => (
            <span key={label} className="inline-flex items-center gap-1.5">
              <span className={`h-2 w-2 rounded-full ${dotClass}`} aria-hidden="true" />
              <span>{label}</span>
            </span>
          ))}
        </div>
      </div>

      {/* Right: Tray Toggle + Period Navigation Controls */}
      <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
        {onToggleTray ? (
          <button
            type="button"
            onClick={onToggleTray}
            aria-expanded={isTrayOpen}
            aria-controls={isTrayOpen ? trayId : undefined}
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border px-2.5 text-xs font-medium tabular-nums transition-[background-color,border-color,color] duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-primary-500/20 ${
              isTrayOpen
                ? "border-primary-200 bg-primary-50 text-primary-700 hover:bg-primary-100/70"
                : "border-neutral-200/80 bg-white text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900"
            }`}
          >
            {isTrayOpen ? (
              <PanelRightClose className="h-3.5 w-3.5" />
            ) : (
              <PanelRightOpen className="h-3.5 w-3.5" />
            )}
            <span>Unscheduled ({unscheduledCount})</span>
          </button>
        ) : (
          unscheduledCount > 0 && (
            <span
              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-100/90 px-2 py-0.5 text-xs font-medium tabular-nums text-neutral-600"
              title={`${unscheduledCount} card(s) have no start or due date`}
            >
              <CalendarIcon className="h-3 w-3 text-neutral-400" />
              <span>{unscheduledCount} unscheduled</span>
            </span>
          )
        )}

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={onPrevPeriod}
            aria-label="Previous month"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-neutral-200/80 bg-white text-neutral-600 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-50 hover:text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-100"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>

          <button
            type="button"
            onClick={onToday}
            aria-label="Jump to current date"
            className="h-8 cursor-pointer rounded-lg border border-neutral-200/80 bg-white px-3 text-xs font-semibold text-neutral-700 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-50 hover:text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-100"
          >
            Today
          </button>

          <button
            type="button"
            onClick={onNextPeriod}
            aria-label="Next month"
            className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-neutral-200/80 bg-white text-neutral-600 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-50 hover:text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-100"
          >
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
