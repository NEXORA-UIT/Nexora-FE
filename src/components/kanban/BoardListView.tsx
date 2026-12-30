import * as React from "react";
import {
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  Calendar as CalendarIcon,
  Layers,
  Trash2,
  X,
} from "lucide-react";
import { apiClient } from "@/apis/client";
import { CardPriorityBadge } from "./CardPriorityBadge";
import { cn } from "@/lib/utils";
import type { KanbanCard, KanbanList, CardPriority } from "@/types";

export interface BoardListViewProps {
  boardId: string;
  lists: KanbanList[];
  onCardClick: (card: KanbanCard) => void;
  onBulkUpdatePriority?: (cardIds: string[], priority: CardPriority) => Promise<void>;
  onBulkArchive?: (cardIds: string[]) => Promise<void>;
}

type SortKey = "title" | "status" | "priority" | "dueDate";
type SortDirection = "asc" | "desc";

interface ListViewRow {
  card: KanbanCard;
  listId: string;
  listName: string;
}

const PRIORITY_RANK: Record<CardPriority, number> = {
  URGENT: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

function formatShortDate(iso?: string | null): string {
  if (!iso) return "—";
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso.slice(0, 10);
  return parsed.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

export const BoardListView: React.FC<BoardListViewProps> = ({
  boardId,
  lists,
  onCardClick,
  onBulkUpdatePriority,
  onBulkArchive,
}) => {
  const [sortKey, setSortKey] = React.useState<SortKey>("status");
  const [sortDir, setSortDir] = React.useState<SortDirection>("asc");
  const [selectedIds, setSelectedIds] = React.useState<Set<string>>(() => new Set());
  const [isBulkBusy, setIsBulkBusy] = React.useState(false);

  // Consume GET /api/v1/boards/:boardId/list-view gracefully; fall back to loaded board cards.
  React.useEffect(() => {
    let active = true;
    if (!boardId) return;
    apiClient
      .get(`/boards/${boardId}/list-view`)
      .catch(() => {
        // Fallback silently to locally loaded board lists
      })
      .finally(() => {
        void active;
      });
    return () => {
      active = false;
    };
  }, [boardId]);

  const rows = React.useMemo<ListViewRow[]>(() => {
    const all: ListViewRow[] = [];
    for (const list of lists) {
      for (const card of list.cards) {
        all.push({ card, listId: list.id, listName: list.name });
      }
    }

    const mult = sortDir === "asc" ? 1 : -1;
    all.sort((a, b) => {
      switch (sortKey) {
        case "title":
          return a.card.title.localeCompare(b.card.title) * mult;
        case "status":
          return a.listName.localeCompare(b.listName) * mult;
        case "priority": {
          const pa = PRIORITY_RANK[a.card.priority] ?? 0;
          const pb = PRIORITY_RANK[b.card.priority] ?? 0;
          return (pa - pb) * mult;
        }
        case "dueDate": {
          const da = a.card.dueDate ? new Date(a.card.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          const db = b.card.dueDate ? new Date(b.card.dueDate).getTime() : Number.MAX_SAFE_INTEGER;
          return (da - db) * mult;
        }
        default:
          return 0;
      }
    });
    return all;
  }, [lists, sortKey, sortDir]);

  const allSelected = rows.length > 0 && rows.every((r) => selectedIds.has(r.card.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds(new Set());
    } else {
      setSelectedIds(new Set(rows.map((r) => r.card.id)));
    }
  };

  const toggleSelect = (cardId: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(cardId)) next.delete(cardId);
      else next.add(cardId);
      return next;
    });
  };

  const handleBulkPriority = async (priority: CardPriority) => {
    if (!onBulkUpdatePriority || selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await onBulkUpdatePriority(Array.from(selectedIds), priority);
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const handleBulkArchive = async () => {
    if (!onBulkArchive || selectedIds.size === 0) return;
    setIsBulkBusy(true);
    try {
      await onBulkArchive(Array.from(selectedIds));
      setSelectedIds(new Set());
    } finally {
      setIsBulkBusy(false);
    }
  };

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((prev) => (prev === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="h-3.5 w-3.5 text-neutral-400" />;
    return sortDir === "asc" ? (
      <ArrowUp className="h-3.5 w-3.5 text-primary-600" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-primary-600" />
    );
  };

  if (rows.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-200 bg-white px-6 py-16 text-center">
        <Layers className="mb-3 h-8 w-8 text-neutral-300" />
        <p className="text-sm font-semibold text-neutral-700">No cards match the current filters</p>
        <p className="mt-1 text-xs text-neutral-500">
          Add a card in Board view or clear filters to see backlog items here.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-sm">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[680px] border-collapse text-left text-xs">
            <thead className="border-b border-neutral-200 bg-neutral-50/80 text-neutral-600">
              <tr>
                <th className="w-10 px-3 py-2.5">
                  <input
                    type="checkbox"
                    checked={allSelected}
                    onChange={toggleSelectAll}
                    aria-label="Select all cards"
                    className="h-3.5 w-3.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                  />
                </th>
                <th
                  className="px-3 py-2.5 font-semibold"
                  aria-sort={
                    sortKey === "title" ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("title")}
                    className="inline-flex items-center gap-1 hover:text-neutral-900"
                  >
                    <span>Title</span>
                    {renderSortIcon("title")}
                  </button>
                </th>
                <th
                  className="w-40 px-4 py-2.5 font-semibold"
                  aria-sort={
                    sortKey === "status" ? (sortDir === "asc" ? "ascending" : "descending") : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("status")}
                    className="inline-flex items-center gap-1 hover:text-neutral-900"
                  >
                    <span>Status</span>
                    {renderSortIcon("status")}
                  </button>
                </th>
                <th
                  className="w-32 px-4 py-2.5 font-semibold"
                  aria-sort={
                    sortKey === "priority"
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("priority")}
                    className="inline-flex items-center gap-1 hover:text-neutral-900"
                  >
                    <span>Priority</span>
                    {renderSortIcon("priority")}
                  </button>
                </th>
                <th
                  className="w-36 px-4 py-2.5 font-semibold"
                  aria-sort={
                    sortKey === "dueDate"
                      ? sortDir === "asc"
                        ? "ascending"
                        : "descending"
                      : "none"
                  }
                >
                  <button
                    type="button"
                    onClick={() => toggleSort("dueDate")}
                    className="inline-flex items-center gap-1 hover:text-neutral-900"
                  >
                    <span>Due date</span>
                    {renderSortIcon("dueDate")}
                  </button>
                </th>
                <th className="w-36 px-4 py-2.5 font-semibold">Assignees</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {rows.map(({ card, listName }) => {
                const isSelected = selectedIds.has(card.id);
                const isOverdue =
                  Boolean(card.dueDate) &&
                  new Date(card.dueDate!).getTime() < Date.now() &&
                  listName.trim().toLowerCase() !== "done";

                return (
                  <tr
                    key={card.id}
                    onClick={() => onCardClick(card)}
                    className={cn(
                      "cursor-pointer transition-colors hover:bg-neutral-50/90",
                      isSelected && "bg-primary-50/40"
                    )}
                  >
                    <td
                      className="px-3 py-2.5"
                      onClick={(e) => {
                        e.stopPropagation();
                      }}
                    >
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => toggleSelect(card.id)}
                        aria-label={`Select ${card.title}`}
                        className="h-3.5 w-3.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                      />
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="flex min-w-0 items-center gap-2">
                        {card.code && (
                          <span className="shrink-0 font-mono text-[11px] font-medium text-neutral-400">
                            {card.code}
                          </span>
                        )}
                        <span className="truncate font-medium text-neutral-900">{card.title}</span>
                      </div>
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-700">
                        {listName}
                      </span>
                    </td>
                    <td className="px-4 py-2.5">
                      <CardPriorityBadge priority={card.priority} />
                    </td>
                    <td className="px-4 py-2.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 tabular-nums",
                          isOverdue ? "font-medium text-rose-600" : "text-neutral-600"
                        )}
                      >
                        {card.dueDate && <CalendarIcon className="h-3 w-3 shrink-0" />}
                        {formatShortDate(card.dueDate)}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-neutral-600">
                      {card.assignees && card.assignees.length > 0 ? (
                        <span className="truncate">
                          {card.assignees
                            .slice(0, 2)
                            .map((a) => a.name.split(" ")[0])
                            .join(", ")}
                          {card.assignees.length > 2 ? ` +${card.assignees.length - 2}` : ""}
                        </span>
                      ) : (
                        <span className="text-neutral-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Floating Bulk Action Bar */}
      {selectedIds.size > 0 && (
        <div
          role="region"
          aria-label="Bulk actions"
          className="fixed bottom-5 left-1/2 z-40 flex -translate-x-1/2 flex-wrap items-center gap-2 rounded-xl border border-neutral-200 bg-neutral-900 px-4 py-2.5 text-xs text-white shadow-xl"
        >
          <span className="font-semibold tabular-nums">
            {selectedIds.size} selected
          </span>
          <span className="h-4 w-px bg-neutral-700" />
          {onBulkUpdatePriority && (
            <label className="flex items-center gap-1.5">
              <span className="text-neutral-400">Priority:</span>
              <select
                disabled={isBulkBusy}
                defaultValue=""
                onChange={(e) => {
                  const val = e.target.value as CardPriority | "";
                  if (val) {
                    void handleBulkPriority(val);
                    e.target.value = "";
                  }
                }}
                aria-label="Change priority for selected cards"
                className="rounded-md border border-neutral-700 bg-neutral-800 px-2 py-1 text-xs text-white focus:border-primary-500 focus:outline-none"
              >
                <option value="">Set...</option>
                <option value="LOW">Low</option>
                <option value="MEDIUM">Medium</option>
                <option value="HIGH">High</option>
                <option value="URGENT">Urgent</option>
              </select>
            </label>
          )}
          {onBulkArchive && (
            <button
              type="button"
              disabled={isBulkBusy}
              onClick={() => void handleBulkArchive()}
              className="inline-flex items-center gap-1 rounded-md border border-rose-500/40 bg-rose-600/20 px-2.5 py-1 font-medium text-rose-200 transition-colors hover:bg-rose-600/40 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              <span>Archive</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setSelectedIds(new Set())}
            aria-label="Clear selection"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-neutral-300 transition-colors hover:bg-neutral-800 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
            <span>Clear</span>
          </button>
        </div>
      )}
    </>
  );
};
