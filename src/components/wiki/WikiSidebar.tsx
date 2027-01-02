import * as React from "react";
import {
  ChevronDown,
  ChevronRight,
  FileText,
  FolderOpen,
  Home,
  Network,
  Pin,
  Plus,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from "lucide-react";
import type { WikiBoardSpace, WikiPageSummary } from "@/types/wiki";

export type WikiActiveView =
  | { kind: "home" }
  | { kind: "graph" }
  | { kind: "trash" }
  | { kind: "files" }
  | { kind: "page"; pageId: string };

export interface WikiSidebarProps {
  workspacePages: WikiPageSummary[];
  boardSpaces: WikiBoardSpace[];
  filesBoardName?: string;
  uploadedFilesCount: number;
  activeView: WikiActiveView;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onAskAi: (q: string) => void;
  onSelectView: (view: WikiActiveView) => void;
  onNewPage?: () => void;
  onUploadFile?: () => void;
  canUploadFile?: boolean;
  isMobileOpen: boolean;
  onCloseMobile: () => void;
}

function PageTreeItems({
  pages,
  parentId,
  depth,
  activePageId,
  onSelectPage,
}: {
  pages: WikiPageSummary[];
  parentId: string | null;
  depth: number;
  activePageId: string | null;
  onSelectPage: (pageId: string) => void;
}) {
  const visibleIds = new Set(pages.map((p) => p.id));
  const children = pages.filter((p) => {
    if (parentId === null) {
      return !p.parentId || !visibleIds.has(p.parentId);
    }
    return p.parentId === parentId;
  });
  if (children.length === 0) return null;

  return (
    <div className="space-y-0.5">
      {children.map((page) => {
        const isActive = activePageId === page.id;
        return (
          <div key={page.id}>
            <button
              type="button"
              onClick={() => onSelectPage(page.id)}
              style={{ paddingLeft: `${8 + depth * 12}px` }}
              className={`flex w-full items-center gap-1.5 rounded-lg py-1.5 pr-2 text-left text-xs transition ${
                isActive
                  ? "bg-primary-50 font-semibold text-primary-700"
                  : "text-neutral-700 hover:bg-neutral-100"
              }`}
            >
              <FileText className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
              <span className="min-w-0 flex-1 truncate">{page.title}</span>
              {page.isPinned && (
                <Pin className="h-3 w-3 shrink-0 text-primary-500" aria-label="Pinned" />
              )}
            </button>
            <PageTreeItems
              pages={pages}
              parentId={page.id}
              depth={depth + 1}
              activePageId={activePageId}
              onSelectPage={onSelectPage}
            />
          </div>
        );
      })}
    </div>
  );
}

export const WikiSidebar: React.FC<WikiSidebarProps> = ({
  workspacePages,
  boardSpaces,
  uploadedFilesCount,
  filesBoardName,
  activeView,
  searchQuery,
  onSearchChange,
  onAskAi,
  onSelectView,
  onNewPage,
  onUploadFile,
  canUploadFile = false,
  isMobileOpen,
  onCloseMobile,
}) => {
  const [expandedBoards, setExpandedBoards] = React.useState<Record<string, boolean>>({});
  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredWorkspacePages = React.useMemo(() => {
    if (!normalizedQuery) return workspacePages;
    return workspacePages.filter(
      (p) =>
        p.title.toLowerCase().includes(normalizedQuery) ||
        p.slug.toLowerCase().includes(normalizedQuery)
    );
  }, [workspacePages, normalizedQuery]);

  const filteredBoardSpaces = React.useMemo(() => {
    return boardSpaces.map((space) => ({
      ...space,
      pages: normalizedQuery
        ? space.pages.filter(
            (p) =>
              p.title.toLowerCase().includes(normalizedQuery) ||
              p.slug.toLowerCase().includes(normalizedQuery)
          )
        : space.pages,
    }));
  }, [boardSpaces, normalizedQuery]);

  const activePageId = activeView.kind === "page" ? activeView.pageId : null;

  const selectAndClose = (view: WikiActiveView) => {
    onSelectView(view);
    onCloseMobile();
  };

  const toggleBoard = (boardId: string) => {
    setExpandedBoards((prev) => ({ ...prev, [boardId]: !(prev[boardId] ?? true) }));
  };

  const sidebarContent = (
    <nav
      aria-label="Living Wiki navigation"
      className="flex h-full w-60 flex-col border-r border-neutral-200 bg-white"
    >
      {/* Search + Ask AI */}
      <div className="space-y-2 border-b border-neutral-100 p-3">
        <div className="flex items-center justify-between lg:hidden">
          <span className="text-xs font-bold text-neutral-900">Living Wiki</span>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close wiki sidebar"
            className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="relative">
          <Search
            className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400"
            aria-hidden="true"
          />
          <input
            type="text"
            value={searchQuery}
            onChange={(event) => onSearchChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter" && searchQuery.trim()) {
                onAskAi(searchQuery.trim());
              }
            }}
            placeholder="Search the wiki"
            aria-label="Search the wiki"
            className="h-8 w-full rounded-lg border border-neutral-200 bg-neutral-50 pl-8 pr-2 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <button
          type="button"
          onClick={() => onAskAi(searchQuery.trim())}
          className="flex h-8 w-full items-center justify-between rounded-lg border border-primary-100 bg-primary-50/70 px-2.5 text-[11px] font-semibold text-primary-700 transition hover:bg-primary-100"
        >
          <span className="inline-flex items-center gap-1.5">
            <Sparkles className="h-3 w-3" aria-hidden="true" />
            Ask AI
          </span>
          <kbd
            aria-hidden="true"
            className="rounded border border-primary-200/80 bg-white/80 px-1 py-px font-mono text-[10px] text-primary-600"
          >
            ↵
          </kbd>
        </button>
      </div>

      {/* Scrollable Nav */}
      <div className="flex-1 space-y-4 overflow-y-auto p-3">
        {/* 3 Fixed Nav Items */}
        <div className="space-y-0.5">
          {[
            { id: "home", label: "Home", icon: Home, view: { kind: "home" } as const },
            { id: "graph", label: "Graph", icon: Network, view: { kind: "graph" } as const },
            { id: "trash", label: "Trash", icon: Trash2, view: { kind: "trash" } as const },
          ].map((item) => {
            const Icon = item.icon;
            const active = activeView.kind === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => selectAndClose(item.view)}
                className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
                  active
                    ? "bg-primary-50 font-semibold text-primary-700"
                    : "text-neutral-700 hover:bg-neutral-100"
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>

        {/* Workspace Wiki */}
        <div className="space-y-1">
          <div className="flex items-center justify-between px-2">
            <span className="text-[11px] font-semibold text-neutral-500">Workspace Wiki</span>
            <button
              type="button"
              style={onNewPage ? undefined : {display:"none"}} disabled={!onNewPage} onClick={onNewPage}
              aria-label="New wiki page"
              className="rounded p-0.5 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
          </div>
          {filteredWorkspacePages.length === 0 ? (
            <p className="px-2 py-1 text-[11px] text-neutral-400">
              {normalizedQuery ? "No matching pages" : "No pages yet"}
            </p>
          ) : (
            <PageTreeItems
              pages={
                normalizedQuery
                  ? filteredWorkspacePages.map((p) => ({ ...p, parentId: null }))
                  : filteredWorkspacePages
              }
              parentId={null}
              depth={0}
              activePageId={activePageId}
              onSelectPage={(pageId) => selectAndClose({ kind: "page", pageId })}
            />
          )}
        </div>

        {/* Board Spaces */}
        {filteredBoardSpaces.length > 0 && (
          <div className="space-y-1">
            <span className="block px-2 text-[11px] font-semibold text-neutral-500">
              Board Spaces
            </span>
            {filteredBoardSpaces.map((space) => {
              const isExpanded = expandedBoards[space.boardId] ?? true;
              return (
                <div key={space.boardId} className="space-y-0.5">
                  <button
                    type="button"
                    onClick={() => toggleBoard(space.boardId)}
                    className="flex w-full items-center gap-1.5 rounded-lg px-2 py-1.5 text-left text-xs font-medium text-neutral-700 hover:bg-neutral-100"
                  >
                    {isExpanded ? (
                      <ChevronDown className="h-3 w-3 shrink-0 text-neutral-400" />
                    ) : (
                      <ChevronRight className="h-3 w-3 shrink-0 text-neutral-400" />
                    )}
                    <span className="truncate">{space.boardName}</span>
                    <span className="ml-auto text-[10px] tabular-nums text-neutral-400">
                      {space.pages.length}
                    </span>
                  </button>
                  {isExpanded && space.pages.length > 0 && (
                    <div className="pl-2">
                      <PageTreeItems
                        pages={
                          normalizedQuery
                            ? space.pages.map((p) => ({ ...p, parentId: null }))
                            : space.pages
                        }
                        parentId={null}
                        depth={0}
                        activePageId={activePageId}
                        onSelectPage={(pageId) => selectAndClose({ kind: "page", pageId })}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* Uploaded Files */}
        <div className="space-y-1">
          <span className="block px-2 text-[11px] font-semibold text-neutral-500">
            Uploaded Files{filesBoardName && <span className="block truncate normal-case">{filesBoardName}</span>}
          </span>
          <button
            type="button"
            onClick={() => selectAndClose({ kind: "files" })}
            className={`flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition ${
              activeView.kind === "files"
                ? "bg-primary-50 font-semibold text-primary-700"
                : "text-neutral-700 hover:bg-neutral-100"
            }`}
          >
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
            <span className="flex-1 text-left">Documents & RAG</span>
            <span className="rounded-full bg-neutral-100 px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-neutral-600">
              {uploadedFilesCount}
            </span>
          </button>
        </div>
      </div>

      {/* Footer Actions */}
      <div className="space-y-1.5 border-t border-neutral-100 p-3">
        <button
          type="button"
          style={onNewPage ? undefined : {display:"none"}} disabled={!onNewPage} onClick={onNewPage}
          className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg border border-neutral-200 bg-white text-xs font-semibold text-neutral-700 transition hover:bg-neutral-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          New page
        </button>
        {canUploadFile && onUploadFile && (
          <button
            type="button"
            onClick={onUploadFile}
            className="flex h-8 w-full items-center justify-center gap-1.5 rounded-lg bg-primary-600 text-xs font-semibold text-white transition hover:bg-primary-700"
          >
            <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
            Upload file
          </button>
        )}
      </div>
    </nav>
  );

  return (
    <>
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block lg:shrink-0">{sidebarContent}</aside>

      {/* Tablet / Mobile Drawer */}
      {isMobileOpen && (
        <div
          className="fixed inset-0 z-40 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Wiki navigation drawer"
        >
          <div
            className="fixed inset-0 bg-neutral-900/40 backdrop-blur-sm"
            onClick={onCloseMobile}
          />
          <div className="relative z-10 h-full shadow-xl">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
