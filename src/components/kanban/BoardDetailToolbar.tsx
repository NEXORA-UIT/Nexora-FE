import * as React from "react";
import {
  Columns3,
  List as ListIcon,
  Calendar as CalendarIcon,
  CalendarCheck,
  Archive,
  Search,
  SlidersHorizontal,
  X,
  Image as ImageIcon,
  Bot,
  CheckSquare,
  Upload,
  Trash2,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { BOARD_MEDIA_ACCEPT_ATTR, validateBoardMediaFile } from "@/utils/board-media";
import type {
  BoardCardFilters,
  BoardLabel,
  BoardMember,
  CardPriority,
  ListCategory,
} from "@/types";
import { BOARD_BACKGROUNDS, type BoardBackgroundPreset } from "./board-background";

export interface BoardDetailToolbarProps {
  activeView: "board" | "list" | "calendar" | "planning";
  onViewChange: (view: "board" | "list" | "calendar" | "planning") => void;
  backgroundPreset: BoardBackgroundPreset;
  backgroundUrl?: string | null;
  onBackgroundChange: (preset: BoardBackgroundPreset) => void;
  onUploadBackground?: (file: File) => Promise<void> | void;
  onDeleteBackground?: () => Promise<void> | void;
  onBackgroundValidationError?: (message: string) => void;
  canManageBackground?: boolean;
  backgroundDisabledReason?: string;
  isUpdatingBackground?: boolean;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  archivedListsCount?: number;
  onArchivedListsClick?: () => void;
  onFilterClick?: () => void;
  onToggleAiCopilot?: () => void;
  filters: BoardCardFilters;
  onFiltersChange: (filters: BoardCardFilters) => void;
  members: BoardMember[];
  labels: BoardLabel[];
  canBulkSelect?: boolean;
  isSelectionMode?: boolean;
  onToggleSelectionMode?: () => void;
}

export const BoardDetailToolbar: React.FC<BoardDetailToolbarProps> = ({
  activeView,
  onViewChange,
  backgroundPreset,
  backgroundUrl,
  onBackgroundChange,
  onUploadBackground,
  onDeleteBackground,
  onBackgroundValidationError,
  canManageBackground = true,
  backgroundDisabledReason,
  isUpdatingBackground = false,
  searchQuery,
  onSearchChange,
  archivedListsCount = 0,
  onArchivedListsClick,
  onFilterClick,
  onToggleAiCopilot,
  filters,
  onFiltersChange,
  members,
  labels,
  canBulkSelect = false,
  isSelectionMode = false,
  onToggleSelectionMode,
}) => {
  const [isFilterOpen, setIsFilterOpen] = React.useState(false);
  const bgFileInputRef = React.useRef<HTMLInputElement>(null);
  const activeFilterCount = Object.values(filters).filter((value) =>
    Array.isArray(value) ? value.length > 0 : value !== "ALL"
  ).length;

  const updateFilter = <K extends keyof BoardCardFilters>(key: K, value: BoardCardFilters[K]) => {
    onFiltersChange({ ...filters, [key]: value });
  };

  const handleBackgroundFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !onUploadBackground || !canManageBackground || isUpdatingBackground) return;

    const validationError = validateBoardMediaFile(file);
    if (validationError) {
      onBackgroundValidationError?.(validationError);
      return;
    }

    void onUploadBackground(file);
  };

  return (
    <div className="flex select-none flex-col gap-3 rounded-xl border border-slate-200 bg-white p-3 shadow-sm lg:flex-row lg:items-center lg:justify-between">
      {/* 1. View Switcher Tabs (Board vs Calendar vs Planning) */}
      <div className="flex items-center gap-1 self-start rounded-lg border border-neutral-200/60 bg-neutral-100/80 p-1">
        <button
          type="button"
          onClick={() => onViewChange("board")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,border-color,color] duration-150 ease-out ${
            activeView === "board"
              ? "border border-neutral-200/80 bg-white text-neutral-900 shadow-2xs"
              : "text-neutral-500 hover:text-neutral-900"
          }`}
        >
          <Columns3 className="h-3.5 w-3.5" />
          <span>Board</span>
        </button>

        <button
          type="button"
          onClick={() => onViewChange("list")}
          className={`flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-medium transition-colors ${
            activeView === "list"
              ? "border border-neutral-200/80 bg-white text-neutral-900 shadow-2xs"
              : "text-neutral-500 hover:text-neutral-900"
          }`}
        >
          <ListIcon className="h-3.5 w-3.5" />
          <span>List</span>
        </button>

        <button
          type="button"
          onClick={() => onViewChange("calendar")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,border-color,color] duration-150 ease-out ${
            activeView === "calendar"
              ? "border border-neutral-200/80 bg-white text-neutral-900 shadow-2xs"
              : "text-neutral-500 hover:text-neutral-900"
          }`}
        >
          <CalendarIcon className="h-3.5 w-3.5" />
          <span>Calendar</span>
        </button>

        <button
          type="button"
          onClick={() => onViewChange("planning")}
          className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-[background-color,border-color,color] duration-150 ease-out ${
            activeView === "planning"
              ? "border border-neutral-200/80 bg-white text-neutral-900 shadow-2xs"
              : "text-neutral-500 hover:text-neutral-900"
          }`}
        >
          <CalendarCheck className="h-3.5 w-3.5" />
          <span>Planning</span>
        </button>
      </div>

      {/* 2. Utility Actions: Contextual Board Controls, Search, Filter */}
      <div className="flex min-w-0 flex-wrap items-center gap-2 sm:gap-2.5">
        {activeView === "board" && (
          <>
            <div className="flex flex-wrap items-center gap-1.5">
              <label
                title={!canManageBackground ? backgroundDisabledReason : undefined}
                className={`flex h-8 items-center gap-2 rounded-lg border border-neutral-200/90 bg-white px-2.5 text-xs font-medium text-neutral-600 focus-within:border-primary-500 focus-within:ring-1 focus-within:ring-primary-500 ${
                  !canManageBackground || isUpdatingBackground ? "opacity-70" : ""
                }`}
              >
                {isUpdatingBackground ? (
                  <Loader2
                    aria-hidden="true"
                    className="text-primary-600 h-3.5 w-3.5 animate-spin"
                  />
                ) : (
                  <ImageIcon aria-hidden="true" className="h-3.5 w-3.5 text-neutral-500" />
                )}
                <span className="sr-only">Board background</span>
                <span aria-hidden="true" className="hidden sm:inline">
                  Background
                </span>
                <span
                  aria-hidden="true"
                  title={backgroundUrl ? "Fallback preset (custom image active)" : undefined}
                  className={`h-4 w-5 rounded border border-black/10 transition-opacity ${
                    backgroundUrl ? "opacity-50" : ""
                  }`}
                  style={{
                    background: (BOARD_BACKGROUNDS[backgroundPreset] ?? BOARD_BACKGROUNDS.aurora)
                      .swatch,
                  }}
                />
                <select
                  aria-label="Board background"
                  value={backgroundPreset}
                  disabled={!canManageBackground || isUpdatingBackground}
                  onChange={(event) =>
                    onBackgroundChange(event.target.value as BoardBackgroundPreset)
                  }
                  className="max-w-24 cursor-pointer bg-transparent text-xs text-neutral-700 outline-none disabled:cursor-not-allowed"
                >
                  {Object.entries(BOARD_BACKGROUNDS).map(([preset, background]) => (
                    <option key={preset} value={preset}>
                      {background.label}
                    </option>
                  ))}
                </select>
              </label>

              {canManageBackground && onUploadBackground && (
                <>
                  <input
                    ref={bgFileInputRef}
                    type="file"
                    accept={BOARD_MEDIA_ACCEPT_ATTR}
                    aria-label="Upload background image"
                    className="sr-only"
                    disabled={isUpdatingBackground}
                    onChange={handleBackgroundFileChange}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isUpdatingBackground}
                    onClick={() => bgFileInputRef.current?.click()}
                    aria-label={
                      backgroundUrl ? "Change background image" : "Upload background image"
                    }
                    title="Upload PNG, JPEG, or WEBP background (max 10 MB)"
                    className="h-8 gap-1.5 rounded-lg border-neutral-200/90 bg-white px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
                  >
                    <Upload className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
                    <span className="hidden sm:inline">{backgroundUrl ? "Replace" : "Upload"}</span>
                  </Button>
                </>
              )}

              {canManageBackground && onDeleteBackground && backgroundUrl && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isUpdatingBackground}
                  onClick={() => {
                    void onDeleteBackground();
                  }}
                  aria-label="Remove background image"
                  title="Remove custom background image"
                  className="hover:text-error-700 h-8 gap-1 rounded-lg border-neutral-200/90 bg-white px-2 text-xs font-medium text-error-600 hover:bg-error-50"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span className="hidden md:inline">Remove</span>
                </Button>
              )}
            </div>

            {/* Archived Lists Counter Pill */}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onArchivedListsClick}
              className={`h-8 gap-1.5 rounded-lg text-xs font-medium transition-colors ${
                archivedListsCount > 0
                  ? "shadow-2xs border-neutral-200/90 bg-white text-neutral-600 hover:bg-neutral-50"
                  : "border-transparent bg-transparent text-neutral-400 hover:bg-neutral-100/60 hover:text-neutral-600"
              }`}
            >
              <Archive
                className={`h-3.5 w-3.5 ${archivedListsCount > 0 ? "text-neutral-500" : "text-neutral-400"}`}
              />
              <span>Archived lists</span>
              <span
                className={`flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-semibold tabular-nums ${
                  archivedListsCount > 0
                    ? "bg-neutral-100 text-neutral-700"
                    : "bg-neutral-100/60 text-neutral-400"
                }`}
              >
                {archivedListsCount}
              </span>
            </Button>
          </>
        )}

        {/* Search Cards Input */}
        <div className="relative min-w-[140px] flex-1 lg:w-56 lg:flex-initial">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search cards..."
            className="h-8 w-full rounded-lg border border-neutral-200/90 bg-white pl-8 pr-7 text-xs text-neutral-900 placeholder:text-neutral-400 transition-colors focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchChange("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-neutral-600"
              aria-label="Clear search"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Filter Button */}
        <div className="relative">
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-expanded={isFilterOpen}
            aria-controls="board-card-filter-panel"
            onClick={() => {
              setIsFilterOpen((open) => !open);
              onFilterClick?.();
            }}
            className="h-8 gap-1.5 rounded-lg border-neutral-200/90 bg-white text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-neutral-500" />
            <span className="tabular-nums">
              Filter{activeFilterCount > 0 ? ` (${activeFilterCount})` : ""}
            </span>
          </Button>
          {isFilterOpen && (
            <div
              id="board-card-filter-panel"
              role="region"
              className="absolute right-0 top-10 z-30 w-72 space-y-3 rounded-xl border border-neutral-200 bg-white p-4 shadow-lg"
              aria-label="Card filters"
            >
              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                <span>Status</span>
                <select
                  aria-label="Filter by status"
                  value={filters.statusGroup}
                  onChange={(event) =>
                    updateFilter("statusGroup", event.target.value as ListCategory | "ALL")
                  }
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-sm"
                >
                  <option value="ALL">All statuses</option>
                  <option value="TODO">To do</option>
                  <option value="IN_PROGRESS">In progress</option>
                  <option value="DONE">Done</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                <span>Priority</span>
                <select
                  aria-label="Filter by priority"
                  value={filters.priority}
                  onChange={(event) =>
                    updateFilter("priority", event.target.value as CardPriority | "ALL")
                  }
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-sm"
                >
                  <option value="ALL">All priorities</option>
                  <option value="LOW">Low</option>
                  <option value="MEDIUM">Medium</option>
                  <option value="HIGH">High</option>
                  <option value="URGENT">Urgent</option>
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                <span>Assignees</span>
                <select
                  multiple
                  aria-label="Filter by assignee"
                  value={filters.assigneeIds}
                  onChange={(event) =>
                    updateFilter(
                      "assigneeIds",
                      Array.from(event.target.selectedOptions, (option) => option.value)
                    )
                  }
                  className="min-h-20 w-full rounded-lg border border-neutral-300 bg-white px-2 text-sm"
                >
                  {members.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                <span>Labels</span>
                <select
                  multiple
                  aria-label="Filter by label"
                  value={filters.labelIds}
                  onChange={(event) =>
                    updateFilter(
                      "labelIds",
                      Array.from(event.target.selectedOptions, (option) => option.value)
                    )
                  }
                  className="min-h-20 w-full rounded-lg border border-neutral-300 bg-white px-2 text-sm"
                >
                  {labels.map((label) => (
                    <option key={label.id} value={label.id}>
                      {label.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                <span>Due date</span>
                <select
                  aria-label="Filter by due date"
                  value={filters.dueDate}
                  onChange={(event) =>
                    updateFilter("dueDate", event.target.value as BoardCardFilters["dueDate"])
                  }
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-sm"
                >
                  <option value="ALL">Any date</option>
                  <option value="OVERDUE">Overdue</option>
                  <option value="SCHEDULED">Scheduled</option>
                  <option value="UNSCHEDULED">No due date</option>
                </select>
              </label>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="w-full"
                onClick={() =>
                  onFiltersChange({
                    statusGroup: "ALL",
                    priority: "ALL",
                    assigneeIds: [],
                    dueDate: "ALL",
                    labelIds: [],
                  })
                }
              >
                Clear filters
              </Button>
            </div>
          )}
        </div>

        {/* Bulk Select Mode Toggle */}
        {canBulkSelect && activeView === "board" && onToggleSelectionMode && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            aria-pressed={isSelectionMode}
            onClick={onToggleSelectionMode}
            className={`h-8 gap-1.5 rounded-lg text-xs font-semibold transition-colors ${
              isSelectionMode
                ? "text-primary-700 border-primary-300 bg-primary-50 hover:bg-primary-100"
                : "border-neutral-200/90 bg-white text-neutral-700 hover:bg-neutral-50"
            }`}
          >
            {isSelectionMode ? (
              <>
                <X className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <CheckSquare className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
                <span>Select</span>
              </>
            )}
          </Button>
        )}

        {/* AI Copilot Trigger Button */}
        {onToggleAiCopilot && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onToggleAiCopilot}
            aria-label="AI Copilot"
            className="text-primary-700 shadow-xs h-8 cursor-pointer gap-1.5 rounded-lg border-primary-200/90 bg-primary-50/70 text-xs font-semibold transition-[background-color,border-color,color] duration-150 ease-out hover:border-primary-300 hover:bg-primary-100"
          >
            <Bot className="h-3.5 w-3.5 text-primary-600" />
            <span>AI Copilot</span>
          </Button>
        )}
      </div>
    </div>
  );
};
