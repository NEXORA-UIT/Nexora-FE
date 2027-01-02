import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Pin,
  Plus,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import type { WikiBoardSpace, WikiPageSummary } from "@/types/wiki";

type PageFilter = "all" | "pinned" | "mine" | "unlinked";

export interface WikiPagesViewProps {
  workspacePages: WikiPageSummary[];
  boardSpaces: WikiBoardSpace[];
  currentUserId: string | null;
  pinnedIds: Set<string>;
  searchQuery?: string;
  onTogglePin: (pageId: string) => void;
  onOpenPage: (pageId: string) => void;
  onNewPage?: () => void;
  onMoveParent?: (pageId: string, nextParentId: string | null) => Promise<void>;
}

const VISIBILITY_LABELS: Record<string, string> = {
  WORKSPACE: "Workspace",
  BOARD: "Board",
  RESTRICTED: "Restricted",
};

const FILTER_OPTIONS: Array<{ id: PageFilter; label: string }> = [
  { id: "all", label: "All pages" },
  { id: "pinned", label: "Pinned" },
  { id: "mine", label: "Created by me" },
  { id: "unlinked", label: "Unlinked" },
];

export const WikiPagesView: React.FC<WikiPagesViewProps> = ({
  workspacePages,
  boardSpaces,
  currentUserId,
  pinnedIds,
  searchQuery = "",
  onTogglePin,
  onOpenPage,
  onNewPage,
  onMoveParent,
}) => {
  const [filter, setFilter] = React.useState<PageFilter>("all");
  const [collapsedIds, setCollapsedIds] = React.useState<Set<string>>(new Set());

  const scopeByBoardId = React.useMemo(
    () => new Map(boardSpaces.map((s) => [s.boardId, s.boardName])),
    [boardSpaces]
  );

  const allPages = React.useMemo(
    () => [...workspacePages, ...boardSpaces.flatMap((s) => s.pages)],
    [workspacePages, boardSpaces]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredPages = React.useMemo(() => {
    return allPages.filter((page) => {
      if (filter === "pinned" && !pinnedIds.has(page.id)) return false;
      if (filter === "mine" && (!currentUserId || page.createdBy !== currentUserId)) return false;
      if (filter === "unlinked" && page.boardId) return false;
      if (normalizedQuery) {
        return (
          page.title.toLowerCase().includes(normalizedQuery) ||
          page.slug.toLowerCase().includes(normalizedQuery)
        );
      }
      return true;
    });
  }, [allPages, filter, pinnedIds, currentUserId, normalizedQuery]);

  const filteredIds = React.useMemo(
    () => new Set(filteredPages.map((p) => p.id)),
    [filteredPages]
  );

  const childrenByParent = React.useMemo(() => {
    const map = new Map<string | null, WikiPageSummary[]>();
    for (const page of filteredPages) {
      const parentKey = page.parentId && filteredIds.has(page.parentId) ? page.parentId : null;
      const list = map.get(parentKey) ?? [];
      list.push(page);
      map.set(parentKey, list);
    }
    return map;
  }, [filteredPages, filteredIds]);

  const toggleCollapse = (id: string) => {
    setCollapsedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCopyLink = async (pageId: string) => {
    const url = `${window.location.origin}/knowledge/pages/${encodeURIComponent(pageId)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Page link copied.");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  const renderNode = (page: WikiPageSummary, depth: number): React.ReactNode => {
    const children = childrenByParent.get(page.id) ?? [];
    const hasChildren = children.length > 0;
    const isCollapsed = collapsedIds.has(page.id);
    const isPinned = pinnedIds.has(page.id);
    const scopeLabel = page.boardId ? scopeByBoardId.get(page.boardId) || "Board" : "Workspace";

    return (
      <React.Fragment key={page.id}>
        <li
          className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 px-3 py-2.5 last:border-b-0 hover:bg-slate-50/70 sm:flex-nowrap sm:px-4"
          style={{ paddingLeft: `${12 + depth * 20}px` }}
        >
          <div className="flex min-w-0 flex-1 items-center gap-1.5">
            {hasChildren ? (
              <button
                type="button"
                aria-expanded={!isCollapsed}
                aria-label={isCollapsed ? `Expand ${page.title}` : `Collapse ${page.title}`}
                onClick={() => toggleCollapse(page.id)}
                className="rounded p-0.5 text-slate-400 hover:bg-slate-200/70 hover:text-slate-700"
              >
                {isCollapsed ? (
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" aria-hidden="true" />
                )}
              </button>
            ) : (
              <span className="inline-block w-4 shrink-0" aria-hidden="true" />
            )}

            <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            <button
              type="button"
              onClick={() => onOpenPage(page.id)}
              className="truncate text-left text-sm font-medium text-slate-900 hover:text-[#2563EB]"
            >
              {page.title}
            </button>
            <span className="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 md:inline">
              {scopeLabel}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <span className="text-[11px] text-slate-500">
              {VISIBILITY_LABELS[page.visibility] ?? page.visibility}
            </span>

            {onMoveParent && (
              <select
                aria-label={`Move parent for ${page.title}`}
                value={page.parentId ?? ""}
                onChange={(e) => void onMoveParent(page.id, e.target.value || null)}
                className="hidden h-7 max-w-32 rounded border border-slate-200 bg-white px-1.5 text-[11px] text-slate-600 focus:border-[#2563EB] focus:outline-none sm:block"
              >
                <option value="">Root</option>
                {allPages
                  .filter((p) => p.id !== page.id)
                  .map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title}
                    </option>
                  ))}
              </select>
            )}

            <button
              type="button"
              aria-label={isPinned ? `Unpin ${page.title}` : `Pin ${page.title}`}
              onClick={() => onTogglePin(page.id)}
              className={`rounded p-1 transition-colors ${
                isPinned
                  ? "text-[#2563EB] hover:bg-blue-50"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-700"
              }`}
            >
              <Pin className="h-3.5 w-3.5" aria-hidden="true" />
            </button>

            <button
              type="button"
              aria-label={`Copy link to ${page.title}`}
              onClick={() => void handleCopyLink(page.id)}
              className="rounded p-1 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-700"
            >
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </li>
        {!isCollapsed && children.map((child) => renderNode(child, depth + 1))}
      </React.Fragment>
    );
  };

  const roots = childrenByParent.get(null) ?? [];

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div role="group" aria-label="Filter pages" className="flex flex-wrap items-center gap-1.5">
          {FILTER_OPTIONS.map((opt) => {
            const active = filter === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(opt.id)}
                className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
                  active
                    ? "border-slate-900 bg-slate-900 font-medium text-white"
                    : "border-slate-200 bg-white font-normal text-slate-600 hover:bg-slate-50"
                }`}
              >
                {opt.label}
              </button>
            );
          })}
        </div>

        {onNewPage && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onNewPage}
            className="h-8 gap-1 rounded-md border-slate-200 px-3 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            New page
          </Button>
        )}
      </div>

      {roots.length === 0 ? (
        <div className="rounded-lg border border-slate-200/80 bg-white px-6 py-10 text-center text-sm text-slate-500">
          No pages match this filter.
        </div>
      ) : (
        <ul className="overflow-hidden rounded-lg border border-slate-200/80 bg-white">
          {roots.map((page) => renderNode(page, 0))}
        </ul>
      )}
    </section>
  );
};
