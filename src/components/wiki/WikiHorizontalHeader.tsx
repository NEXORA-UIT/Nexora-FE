import * as React from "react";
import { ChevronDown, Check, Plus, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWorkspaceStore } from "@/stores/workspace.store";

export type WikiTabKey = "home" | "pages" | "spaces" | "files" | "graph" | "trash";

export interface WikiHorizontalHeaderProps {
  activeTab: WikiTabKey;
  filesCount: number;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  onSelectTab: (tab: WikiTabKey) => void;
  onNewPage?: () => void;
  isCreatingPage?: boolean;
  workspaceName?: string;
}

const TABS: Array<{ id: WikiTabKey; label: string }> = [
  { id: "home", label: "Home" },
  { id: "pages", label: "Pages" },
  { id: "spaces", label: "Board Spaces" },
  { id: "files", label: "Files" },
  { id: "graph", label: "Graph" },
  { id: "trash", label: "Trash" },
];

export const WikiHorizontalHeader: React.FC<WikiHorizontalHeaderProps> = ({
  activeTab,
  filesCount,
  searchQuery,
  onSearchChange,
  onSelectTab,
  onNewPage,
  isCreatingPage = false,
  workspaceName,
}) => {
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const setActiveWorkspaceId = useWorkspaceStore((state) => state.setActiveWorkspaceId);

  const [switcherOpen, setSwitcherOpen] = React.useState(false);
  const switcherRef = React.useRef<HTMLDivElement>(null);
  const switcherBtnRef = React.useRef<HTMLButtonElement>(null);
  const optionRefs = React.useRef<Array<HTMLButtonElement | null>>([]);
  const activeTabBtnRef = React.useRef<HTMLButtonElement>(null);

  const currentWorkspace =
    workspaces.find((w) => w.id === activeWorkspaceId) ?? null;
  const displayWorkspaceName = currentWorkspace?.name || workspaceName || "Workspace";
  const initial = displayWorkspaceName.trim().charAt(0).toUpperCase() || "W";

  React.useEffect(() => {
    if (!switcherOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (switcherRef.current && !switcherRef.current.contains(event.target as Node)) {
        setSwitcherOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSwitcherOpen(false);
        switcherBtnRef.current?.focus();
      }
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [switcherOpen]);

  React.useEffect(() => {
    if (!switcherOpen || workspaces.length === 0) return;
    const selectedIndex = Math.max(
      0,
      workspaces.findIndex((w) => w.id === activeWorkspaceId)
    );
    optionRefs.current[selectedIndex]?.focus();
  }, [switcherOpen, workspaces, activeWorkspaceId]);

  React.useEffect(() => {
    const el = activeTabBtnRef.current;
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "nearest" });
    }
  }, [activeTab]);

  return (
    <header className="w-full border-b border-slate-200/80 bg-white">
      {/* Row 1: Workspace context / Wiki + Search + New page */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <div ref={switcherRef} className="relative min-w-0">
            <button
              ref={switcherBtnRef}
              type="button"
              onClick={() => {
                if (workspaces.length > 0) setSwitcherOpen((open) => !open);
              }}
              aria-haspopup="listbox"
              aria-expanded={workspaces.length > 0 && switcherOpen}
              aria-label={`Switch workspace (current: ${displayWorkspaceName})`}
              className="inline-flex max-w-[200px] items-center gap-2 rounded-md px-1.5 py-1 text-left text-sm font-medium text-slate-900 transition-colors hover:bg-slate-100 sm:max-w-[260px]"
            >
              <span
                aria-hidden="true"
                className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-slate-900 text-xs font-medium text-white"
              >
                {initial}
              </span>
              <span className="truncate">{displayWorkspaceName}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" aria-hidden="true" />
            </button>

            {switcherOpen && workspaces.length > 0 && (
              <div
                role="listbox"
                aria-label="Switch workspace"
                onKeyDown={(event) => {
                  const count = workspaces.length;
                  if (count === 0) return;
                  const currentIndex = optionRefs.current.findIndex(
                    (el) => el === document.activeElement
                  );
                  if (event.key === "ArrowDown") {
                    event.preventDefault();
                    optionRefs.current[(currentIndex + 1) % count]?.focus();
                  } else if (event.key === "ArrowUp") {
                    event.preventDefault();
                    optionRefs.current[(currentIndex - 1 + count) % count]?.focus();
                  } else if (event.key === "Home") {
                    event.preventDefault();
                    optionRefs.current[0]?.focus();
                  } else if (event.key === "End") {
                    event.preventDefault();
                    optionRefs.current[count - 1]?.focus();
                  }
                }}
                className="absolute left-0 top-full z-30 mt-1 w-64 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
              >
                {workspaces.map((ws, index) => {
                  const selected = ws.id === activeWorkspaceId;
                  return (
                    <button
                      key={ws.id}
                      ref={(el) => {
                        optionRefs.current[index] = el;
                      }}
                      type="button"
                      role="option"
                      aria-selected={selected}
                      onClick={() => {
                        setActiveWorkspaceId(ws.id);
                        setSwitcherOpen(false);
                        switcherBtnRef.current?.focus();
                      }}
                      className={`flex w-full items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors ${
                        selected
                          ? "bg-slate-100 font-medium text-slate-900"
                          : "text-slate-600 hover:bg-slate-50 hover:text-slate-900"
                      }`}
                    >
                      <span className="truncate">{ws.name}</span>
                      {selected && <Check className="h-3.5 w-3.5 shrink-0 text-[#2563EB]" />}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <span aria-hidden="true" className="text-slate-300">
            /
          </span>
          <span className="shrink-0 text-sm font-medium text-slate-600">Wiki</span>
        </div>

        <div className="flex w-full items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:w-64 sm:flex-initial">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(event) => onSearchChange(event.target.value)}
              onKeyDown={(event) => {
                if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
                  event.preventDefault();
                  event.stopPropagation();
                  window.dispatchEvent(new Event("nexora:open-wiki-search"));
                }
              }}
              placeholder="Search wiki..."
              aria-label="Search wiki"
              className="h-8 w-full rounded-md border border-slate-200 bg-slate-50 pl-8 pr-12 text-xs text-slate-900 placeholder:text-slate-400 transition-colors focus:border-[#2563EB] focus:bg-white focus:outline-none focus:ring-1 focus:ring-[#2563EB]"
            />
            <kbd className="pointer-events-none absolute right-2 top-1/2 hidden -translate-y-1/2 rounded border border-slate-200 bg-white px-1 py-0.5 font-sans text-[10px] font-medium text-slate-500 sm:inline-block">
              Ctrl K
            </kbd>
          </div>

          {onNewPage && (
            <Button
              type="button"
              size="sm"
              disabled={isCreatingPage}
              onClick={onNewPage}
              className="h-8 shrink-0 gap-1 rounded-md bg-[#2563EB] px-3 text-xs font-medium text-white shadow-none hover:bg-blue-700"
            >
              <Plus className="h-3.5 w-3.5" aria-hidden="true" />
              <span>New page</span>
            </Button>
          )}
        </div>
      </div>

      {/* Row 2: Horizontal Tab Bar */}
      <nav
        aria-label="Wiki sections"
        className="flex items-center gap-1 overflow-x-auto px-4 sm:px-6"
      >
        {TABS.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              ref={isActive ? activeTabBtnRef : undefined}
              type="button"
              aria-current={isActive ? "page" : undefined}
              onClick={() => onSelectTab(tab.id)}
              className={`relative inline-flex shrink-0 items-center gap-1.5 whitespace-nowrap px-3 py-2.5 text-xs transition-colors ${
                isActive
                  ? "font-medium text-slate-900"
                  : "font-normal text-slate-500 hover:text-slate-800"
              }`}
            >
              <span>{tab.label}</span>
              {tab.id === "files" && (
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-normal tabular-nums text-slate-500">
                  {filesCount}
                </span>
              )}
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 bottom-0 h-0.5 bg-[#2563EB]"
                />
              )}
            </button>
          );
        })}
      </nav>
    </header>
  );
};
