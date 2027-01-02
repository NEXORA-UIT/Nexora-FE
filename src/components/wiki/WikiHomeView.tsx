import * as React from "react";
import { BookOpen, FileText, FolderKanban, Loader2, Pin, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { WikiBoardSpace, WikiPageSummary } from "@/types/wiki";

export interface WikiHomeViewProps {
  workspacePages: WikiPageSummary[];
  boardSpaces: WikiBoardSpace[];
  pinnedIds: Set<string>;
  searchQuery?: string;
  onTogglePin: (pageId: string) => void;
  onOpenPage: (pageId: string) => void;
  onOpenSpace: (boardId: string) => void;
  onUseSuggestedStructure: () => Promise<void> | void;
  onCreateBlankPage: () => Promise<void> | void;
  isSeeding?: boolean;
  isCreating?: boolean;
}

function formatRelativeDate(value: string): string {
  const ts = new Date(value).getTime();
  if (Number.isNaN(ts)) return "Recently";
  const diffMin = Math.floor((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(new Date(ts));
}

export const WikiHomeView: React.FC<WikiHomeViewProps> = ({
  workspacePages,
  boardSpaces,
  pinnedIds,
  searchQuery = "",
  onTogglePin,
  onOpenPage,
  onOpenSpace,
  onUseSuggestedStructure,
  onCreateBlankPage,
  isSeeding = false,
  isCreating = false,
}) => {
  const scopeByBoardId = React.useMemo(
    () => new Map(boardSpaces.map((s) => [s.boardId, s.boardName])),
    [boardSpaces]
  );

  const allPages = React.useMemo(
    () => [...workspacePages, ...boardSpaces.flatMap((s) => s.pages)],
    [workspacePages, boardSpaces]
  );

  const normalizedQuery = searchQuery.trim().toLowerCase();
  const visiblePages = React.useMemo(() => {
    if (!normalizedQuery) return allPages;
    return allPages.filter(
      (p) =>
        p.title.toLowerCase().includes(normalizedQuery) ||
        p.slug.toLowerCase().includes(normalizedQuery)
    );
  }, [allPages, normalizedQuery]);

  if (allPages.length === 0) {
    return (
      <section
        aria-label="Wiki empty state"
        className="mx-auto flex max-w-xl flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-white px-6 py-14 text-center"
      >
        <div className="flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 text-slate-600">
          <BookOpen className="h-5 w-5" aria-hidden="true" />
        </div>
        <h2 className="mt-4 text-base font-medium text-slate-900">
          Keep what the team needs to know
        </h2>
        <p className="mt-1.5 max-w-sm text-sm leading-6 text-slate-500">
          Create architecture specs, onboarding guides, and sprint notes in one calm space linked to
          your boards.
        </p>
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2.5">
          <Button
            type="button"
            size="sm"
            disabled={isSeeding || isCreating}
            onClick={() => void onUseSuggestedStructure()}
            className="h-9 gap-1.5 rounded-md bg-[#2563EB] px-4 text-xs font-medium text-white shadow-none hover:bg-blue-700"
          >
            {isSeeding && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
            Use suggested structure
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={isSeeding || isCreating}
            onClick={() => void onCreateBlankPage()}
            className="h-9 gap-1.5 rounded-md border-slate-200 px-4 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            {isCreating ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Blank page
          </Button>
        </div>
      </section>
    );
  }

  const recentPages = [...visiblePages]
    .sort((a, b) => new Date(b.updatedAt).getTime() - new Date(a.updatedAt).getTime())
    .slice(0, 6);

  const pinnedPages = visiblePages.filter((p) => pinnedIds.has(p.id));
  const stalePages = visiblePages.filter((p) => Boolean(p.isPotentiallyStale));

  const scopeLabelFor = (page: WikiPageSummary) =>
    page.boardId ? scopeByBoardId.get(page.boardId) || "Board" : "Workspace";

  if (normalizedQuery && visiblePages.length === 0) {
    return (
      <div className="rounded-lg border border-slate-200/80 bg-white px-6 py-10 text-center text-sm text-slate-500">
        No pages match &ldquo;{searchQuery.trim()}&rdquo;.
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* Continue reading */}
      <section className="space-y-3">
        <h2 className="text-sm font-medium text-slate-900">Continue reading</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {recentPages.map((page) => {
            const isPinned = pinnedIds.has(page.id);
            return (
              <article
                key={page.id}
                className="group relative flex flex-col justify-between rounded-lg border border-slate-200/80 bg-white p-4 transition-colors hover:border-slate-300"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenPage(page.id)}
                    className="flex min-w-0 flex-1 items-start gap-2.5 text-left"
                  >
                    <FileText
                      className="mt-0.5 h-4 w-4 shrink-0 text-slate-400"
                      aria-hidden="true"
                    />
                    <span className="line-clamp-2 text-sm font-medium text-slate-900 group-hover:text-[#2563EB]">
                      {page.title}
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-label={isPinned ? `Unpin ${page.title}` : `Pin ${page.title}`}
                    onClick={() => onTogglePin(page.id)}
                    className={`rounded p-1 transition-colors ${
                      isPinned
                        ? "text-[#2563EB] hover:bg-blue-50"
                        : "text-slate-300 hover:bg-slate-100 hover:text-slate-600"
                    }`}
                  >
                    <Pin className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
                <div className="mt-4 flex items-center justify-between gap-2 text-xs text-slate-500">
                  <span className="truncate rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600">
                    {scopeLabelFor(page)}
                  </span>
                  <span className="shrink-0 tabular-nums">{formatRelativeDate(page.updatedAt)}</span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      {/* Pinned */}
      {pinnedPages.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-slate-900">Pinned</h2>
          <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200/80 bg-white">
            {pinnedPages.map((page) => (
              <div
                key={page.id}
                className="flex items-center justify-between gap-3 px-4 py-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenPage(page.id)}
                  className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
                >
                  <Pin className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" aria-hidden="true" />
                  <span className="truncate text-sm font-medium text-slate-900 hover:text-[#2563EB]">
                    {page.title}
                  </span>
                  <span className="hidden shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] text-slate-600 sm:inline">
                    {scopeLabelFor(page)}
                  </span>
                </button>
                <button
                  type="button"
                  onClick={() => onTogglePin(page.id)}
                  className="shrink-0 text-xs font-medium text-slate-500 hover:text-slate-800"
                >
                  Unpin
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Needs review */}
      {stalePages.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-slate-900">Needs review</h2>
          <div className="divide-y divide-slate-200/80 rounded-lg border border-slate-200/80 bg-white">
            {stalePages.map((page) => (
              <div
                key={page.id}
                className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <span
                    aria-hidden="true"
                    className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                  />
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium text-slate-900">{page.title}</div>
                    {page.staleReason && (
                      <div className="truncate text-xs text-slate-500">{page.staleReason}</div>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => onOpenPage(page.id)}
                  className="h-7 rounded-md border-slate-200 px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-50"
                >
                  Review
                </Button>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Board Spaces */}
      {boardSpaces.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-slate-900">Board Spaces</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {boardSpaces.map((space) => (
              <button
                key={space.boardId}
                type="button"
                onClick={() => onOpenSpace(space.boardId)}
                className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-4 py-3.5 text-left transition-colors hover:border-slate-300"
              >
                <div className="flex min-w-0 items-center gap-2.5">
                  <FolderKanban
                    className="h-4 w-4 shrink-0 text-slate-400"
                    aria-hidden="true"
                  />
                  <span className="truncate text-sm font-medium text-slate-900">
                    {space.boardName}
                  </span>
                </div>
                <span className="shrink-0 text-xs tabular-nums text-slate-500">
                  {space.pages.length} {space.pages.length === 1 ? "page" : "pages"}
                </span>
              </button>
            ))}
          </div>
        </section>
      )}
    </div>
  );
};
