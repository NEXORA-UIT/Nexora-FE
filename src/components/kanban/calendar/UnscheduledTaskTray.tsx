import * as React from "react";
import { format } from "date-fns";
import { CalendarPlus, Loader2, Search, X } from "lucide-react";
import { toast } from "sonner";
import type { CardPriority, KanbanCard } from "@/types";
import { getUserFacingApiError } from "@/utils/api-error-message";

export interface UnscheduledTaskTrayProps {
  id?: string;
  cards: KanbanCard[];
  boardNames?: Readonly<Record<string, string>>;
  onCardClick: (card: KanbanCard) => void;
  onScheduleCard?: (
    cardId: string,
    dates: { startDate: string | null; dueDate: string | null }
  ) => Promise<boolean | void>;
  onClose?: () => void;
}

const PRIORITY_RANK: Record<CardPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

const PRIORITY_DOT_CLASS: Record<CardPriority, string> = {
  URGENT: "bg-error-500",
  HIGH: "bg-amber-500",
  MEDIUM: "bg-primary-500",
  LOW: "bg-neutral-300",
};

function toUtcMidnightIso(dateValue: string): string {
  return new Date(`${dateValue}T00:00:00.000Z`).toISOString();
}

export const UnscheduledTaskTray: React.FC<UnscheduledTaskTrayProps> = ({
  id,
  cards,
  boardNames,
  onCardClick,
  onScheduleCard,
  onClose,
}) => {
  const [search, setSearch] = React.useState("");
  const [sortBy, setSortBy] = React.useState<"priority" | "code">("priority");
  const [expandedCardId, setExpandedCardId] = React.useState<string | null>(null);
  const [startDateInput, setStartDateInput] = React.useState("");
  const [dueDateInput, setDueDateInput] = React.useState("");
  const [formError, setFormError] = React.useState<string | null>(null);
  const [isSaving, setIsSaving] = React.useState(false);
  const formIdPrefix = React.useId();

  // Clear stale expanded form state when the card leaves the tray (e.g. board filter change).
  React.useEffect(() => {
    if (
      !isSaving &&
      expandedCardId !== null &&
      !cards.some((card) => card.id === expandedCardId)
    ) {
      setExpandedCardId(null);
      setFormError(null);
    }
  }, [cards, expandedCardId, isSaving]);

  const visibleCards = React.useMemo(() => {
    const query = search.trim().toLowerCase();
    const filtered = query
      ? cards.filter(
          (card) =>
            card.title.toLowerCase().includes(query) ||
            card.code.toLowerCase().includes(query)
        )
      : [...cards];

    return filtered.sort((a, b) => {
      if (sortBy === "priority") {
        const rankDiff = (PRIORITY_RANK[b.priority] ?? 0) - (PRIORITY_RANK[a.priority] ?? 0);
        if (rankDiff !== 0) return rankDiff;
      }
      return a.code.localeCompare(b.code);
    });
  }, [cards, search, sortBy]);

  const handleOpenScheduler = (cardId: string) => {
    if (isSaving) return;
    if (expandedCardId === cardId) {
      setExpandedCardId(null);
      setFormError(null);
      return;
    }
    setExpandedCardId(cardId);
    setStartDateInput(format(new Date(), "yyyy-MM-dd"));
    setDueDateInput("");
    setFormError(null);
  };

  const handleSaveDates = async (event: React.FormEvent, card: KanbanCard) => {
    event.preventDefault();
    if (!onScheduleCard || isSaving) return;

    if (!startDateInput && !dueDateInput) {
      setFormError("Pick a start date or due date.");
      return;
    }
    if (startDateInput && dueDateInput && startDateInput > dueDateInput) {
      setFormError("Start date must be before or equal to due date.");
      return;
    }

    setFormError(null);
    setIsSaving(true);
    try {
      const saved = await onScheduleCard(card.id, {
        startDate: startDateInput ? toUtcMidnightIso(startDateInput) : null,
        dueDate: dueDateInput ? toUtcMidnightIso(dueDateInput) : null,
      });
      if (saved !== false) {
        toast.success(`Scheduled ${card.code}`);
      }
      setExpandedCardId(null);
    } catch (cause) {
      setFormError(getUserFacingApiError(cause, "Could not schedule card."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <aside
      id={id}
      aria-label="Unscheduled tasks"
      className="flex w-full flex-col rounded-xl border border-neutral-200/80 bg-white shadow-2xs lg:w-72 lg:shrink-0"
    >
      {/* Header */}
      <div className="flex items-center justify-between border-b border-neutral-100 px-3 py-2.5">
        <div className="flex items-center gap-2">
          <h3 className="text-xs font-semibold text-neutral-900">Unscheduled</h3>
          <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-600">
            {cards.length}
          </span>
        </div>
        {onClose && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close unscheduled panel"
            className="flex h-6 w-6 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-700"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
      </div>

      {/* Controls */}
      {cards.length > 0 && (
        <div className="space-y-2 border-b border-neutral-100 px-3 py-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
            <input
              type="text"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search unscheduled..."
              aria-label="Search unscheduled cards"
              className="h-8 w-full rounded-md border border-neutral-200 bg-neutral-50/70 pl-8 pr-2 text-xs text-neutral-800 placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500"
            />
          </div>
          <label className="flex items-center justify-between gap-2 text-[11px] text-neutral-500">
            <span>Sort by</span>
            <select
              value={sortBy}
              onChange={(event) => setSortBy(event.target.value as "priority" | "code")}
              aria-label="Sort unscheduled cards"
              className="h-7 rounded-md border border-neutral-200 bg-white px-2 text-[11px] font-medium text-neutral-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="priority">Priority: High → Low</option>
              <option value="code">Code: A → Z</option>
            </select>
          </label>
        </div>
      )}

      {/* List */}
      <div className="max-h-[460px] divide-y divide-neutral-100 overflow-y-auto p-1.5">
        {cards.length === 0 ? (
          <p className="px-2 py-8 text-center text-xs text-neutral-500">
            All cards are scheduled!
          </p>
        ) : visibleCards.length === 0 ? (
          <p className="px-2 py-6 text-center text-xs text-neutral-400">
            No matching unscheduled cards.
          </p>
        ) : (
          visibleCards.map((card) => {
            const isExpanded = expandedCardId === card.id;
            const formId = `${formIdPrefix}-${card.id}`;
            const boardLabel = boardNames?.[card.boardId];
            return (
              <div key={card.id} className="rounded-lg p-1.5">
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onCardClick(card)}
                    className="min-w-0 flex-1 cursor-pointer text-left group"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`h-1.5 w-1.5 shrink-0 rounded-full ${PRIORITY_DOT_CLASS[card.priority]}`}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[10px] font-semibold tabular-nums text-neutral-500">
                        {card.code}
                      </span>
                    </div>
                    <p className="mt-0.5 truncate text-xs font-medium text-neutral-800 transition-colors duration-150 group-hover:text-primary-700">
                      {card.title}
                    </p>
                    {boardLabel && (
                      <p className="mt-0.5 truncate text-[10px] text-neutral-400">
                        {boardLabel}
                      </p>
                    )}
                  </button>

                  {onScheduleCard && (
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => handleOpenScheduler(card.id)}
                      aria-expanded={isExpanded}
                      aria-controls={isExpanded ? formId : undefined}
                      aria-label={`Set date for ${card.code}`}
                      className={`inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border px-2 text-[11px] font-medium transition-[background-color,border-color,color] duration-150 ease-out focus:outline-none focus:ring-2 focus:ring-primary-500/20 disabled:cursor-not-allowed disabled:opacity-50 ${
                        isExpanded
                          ? "border-primary-300 bg-primary-50 text-primary-700"
                          : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50 hover:text-neutral-900"
                      }`}
                    >
                      <CalendarPlus className="h-3 w-3" />
                      <span>Set date</span>
                    </button>
                  )}
                </div>

                {/* Inline Accordion Date Form */}
                {isExpanded && onScheduleCard && (
                  <form
                    id={formId}
                    noValidate
                    onSubmit={(event) => void handleSaveDates(event, card)}
                    className="mt-2 space-y-2 rounded-lg border border-neutral-200 bg-neutral-50/70 p-2.5"
                  >
                    <label className="block space-y-1 text-[11px] font-medium text-neutral-600">
                      <span>Start date</span>
                      <input
                        type="date"
                        value={startDateInput}
                        disabled={isSaving}
                        onChange={(event) => {
                          setStartDateInput(event.target.value);
                          if (formError) setFormError(null);
                        }}
                        className="h-8 w-full rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-800 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </label>
                    <label className="block space-y-1 text-[11px] font-medium text-neutral-600">
                      <span>Due date</span>
                      <input
                        type="date"
                        value={dueDateInput}
                        disabled={isSaving}
                        onChange={(event) => {
                          setDueDateInput(event.target.value);
                          if (formError) setFormError(null);
                        }}
                        className="h-8 w-full rounded-md border border-neutral-200 bg-white px-2 text-xs text-neutral-800 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                    </label>

                    {formError && (
                      <p role="alert" className="text-[11px] font-medium text-error-600">
                        {formError}
                      </p>
                    )}

                    <div className="flex items-center justify-end gap-1.5">
                      <button
                        type="button"
                        disabled={isSaving}
                        onClick={() => {
                          setExpandedCardId(null);
                          setFormError(null);
                        }}
                        className="cursor-pointer rounded-md border border-neutral-200 bg-white px-2 py-1 text-[11px] font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="submit"
                        disabled={isSaving}
                        className="inline-flex cursor-pointer items-center gap-1 rounded-md bg-primary-600 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-primary-700 disabled:opacity-50"
                      >
                        {isSaving && <Loader2 className="h-3 w-3 animate-spin" />}
                        <span>Save</span>
                      </button>
                    </div>
                  </form>
                )}
              </div>
            );
          })
        )}
      </div>
    </aside>
  );
};
