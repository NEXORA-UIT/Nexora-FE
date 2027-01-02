import * as React from "react";
import { Calendar, Clock, X } from "lucide-react";
import { toast } from "sonner";
import { formatDisplayDate, toInputDateValue } from "@/utils/date";
import type { UpdateCardInput } from "@/types";

export interface CardDateFieldsProps {
  startDate?: string | null;
  dueDate?: string | null;
  cardUpdatedAt: string;
  onUpdate: (payload: UpdateCardInput) => Promise<void>;
}

function toLocalBoundaryIso(value: string, field: "startDate" | "dueDate"): string | null {
  if (!value) return null;
  const parts = value.split("-").map(Number);
  if (parts.length !== 3 || parts.some((n) => Number.isNaN(n))) {
    return new Date(value).toISOString();
  }
  const [year, month, day] = parts;
  const date =
    field === "dueDate"
      ? new Date(year, month - 1, day, 23, 59, 59, 999)
      : new Date(year, month - 1, day, 0, 0, 0, 0);
  return date.toISOString();
}

export const CardDateFields: React.FC<CardDateFieldsProps> = ({
  startDate,
  dueDate,
  cardUpdatedAt,
  onUpdate,
}) => {
  const startDateInputRef = React.useRef<HTMLInputElement>(null);
  const dueDateInputRef = React.useRef<HTMLInputElement>(null);
  const inFlightRef = React.useRef(false);
  const [isSaving, setIsSaving] = React.useState(false);

  const handleDateChange = async (field: "startDate" | "dueDate", value: string) => {
    if (inFlightRef.current) return;
    const isoVal = toLocalBoundaryIso(value, field);

    if (field === "dueDate" && value && startDate) {
      const existingStartDay = toInputDateValue(startDate);
      if (existingStartDay && value < existingStartDay) {
        toast.error("Start date must be before or equal to due date.");
        return;
      }
    }

    if (field === "startDate" && value && dueDate) {
      const existingDueDay = toInputDateValue(dueDate);
      if (existingDueDay && value > existingDueDay) {
        toast.error("Start date must be before or equal to due date.");
        return;
      }
    }

    inFlightRef.current = true;
    setIsSaving(true);
    try {
      await onUpdate({
        [field]: isoVal,
        updatedAt: cardUpdatedAt,
      });
    } catch {
      // Upstream mutation handler already displays the user-facing error toast.
    } finally {
      inFlightRef.current = false;
      setIsSaving(false);
    }
  };

  const handleOpenPicker = (inputRef: React.RefObject<HTMLInputElement | null>) => {
    try {
      inputRef.current?.showPicker();
    } catch {
      inputRef.current?.focus();
    }
  };

  return (
    <>
      {/* START DATE */}
      <div className="flex items-center">
        <span className="flex w-24 items-center gap-1.5 font-medium text-neutral-500">
          <Calendar className="h-3.5 w-3.5" />
          <span>Start date</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Start date"
            disabled={isSaving}
            onClick={() => handleOpenPicker(startDateInputRef)}
            className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-200/80 bg-white px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{formatDisplayDate(startDate)}</span>
            <input
              ref={startDateInputRef}
              type="date"
              aria-hidden="true"
              tabIndex={-1}
              disabled={isSaving}
              value={toInputDateValue(startDate)}
              onChange={(e) => void handleDateChange("startDate", e.target.value)}
              className="absolute inset-0 pointer-events-none opacity-0"
            />
          </button>
          {startDate && (
            <button
              type="button"
              aria-label="Clear start"
              title="Clear start date"
              disabled={isSaving}
              onClick={() => void handleDateChange("startDate", "")}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>

      {/* DUE DATE */}
      <div className="flex items-center">
        <span className="flex w-24 items-center gap-1.5 font-medium text-neutral-500">
          <Clock className="h-3.5 w-3.5" />
          <span>Due date</span>
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Due date"
            disabled={isSaving}
            onClick={() => handleOpenPicker(dueDateInputRef)}
            className="relative inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-neutral-200/80 bg-white px-2 py-1 text-xs font-medium text-neutral-700 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <span>{formatDisplayDate(dueDate)}</span>
            <input
              ref={dueDateInputRef}
              type="date"
              aria-hidden="true"
              tabIndex={-1}
              disabled={isSaving}
              value={toInputDateValue(dueDate)}
              onChange={(e) => void handleDateChange("dueDate", e.target.value)}
              className="absolute inset-0 pointer-events-none opacity-0"
            />
          </button>
          {dueDate && (
            <button
              type="button"
              aria-label="Clear due"
              title="Clear due date"
              disabled={isSaving}
              onClick={() => void handleDateChange("dueDate", "")}
              className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-700 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>
      </div>
    </>
  );
};
