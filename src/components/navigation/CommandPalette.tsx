import * as React from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Search,
  Home,
  LayoutGrid,
  Calendar,
  CheckCircle2,
  StickyNote,
  BookOpen,
  Sparkles,
  Settings,
  ShieldAlert,
  Kanban,
  ArrowRight,
} from "lucide-react";
import { DialogContent, DialogRoot, DialogTitle } from "@/components/ui/dialog";
import { ROUTES, getBoardDetailRoute } from "@/constants/routes";
import { boardApi } from "@/apis/board.api";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { cn } from "@/lib/utils";

interface CommandItem {
  id: string;
  group: "Pages" | "Boards";
  label: string;
  hint?: string;
  icon: React.ReactNode;
  onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export const CommandPalette: React.FC<CommandPaletteProps> = ({ open, onOpenChange }) => {
  const navigate = useNavigate();
  const [query, setQuery] = React.useState("");
  const [activeIndex, setActiveIndex] = React.useState(0);
  const inputRef = React.useRef<HTMLInputElement>(null);

  const user = useAuthStore((state) => state.user);
  const isSystemAdmin = user?.systemRole === "SYSTEM_ADMIN";
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);

  const { data: boards = [] } = useQuery({
    queryKey: ["sidebar-boards", activeWorkspaceId],
    queryFn: () => boardApi.getBoards(activeWorkspaceId!, { includeArchived: false }),
    staleTime: 60_000,
    enabled: Boolean(open && activeWorkspaceId),
  });

  // Global Ctrl+K / Cmd+K shortcut
  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.defaultPrevented ||
        event.shiftKey ||
        event.altKey ||
        event.isComposing ||
        (event.target instanceof Element &&
          event.target.closest(
            'input, textarea, select, [contenteditable]:not([contenteditable="false"])'
          )) ||
        document.querySelector('[role="dialog"], [role="alertdialog"], dialog[open]')
      )
        return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onOpenChange(!open);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [open, onOpenChange]);

  React.useEffect(() => {
    if (!open) return;
    setQuery("");
    setActiveIndex(0);
    const timer = window.setTimeout(() => inputRef.current?.focus(), 20);
    return () => window.clearTimeout(timer);
  }, [open]);

  const go = React.useCallback(
    (path: string) => {
      onOpenChange(false);
      navigate(path);
    },
    [navigate, onOpenChange]
  );

  const allItems = React.useMemo<CommandItem[]>(() => {
    const pages: CommandItem[] = [
      {
        id: "p-home",
        group: "Pages",
        label: "Home",
        hint: "/home",
        icon: <Home className="h-4 w-4" />,
        onSelect: () => go(ROUTES.HOME),
      },
      {
        id: "p-boards",
        group: "Pages",
        label: "Boards",
        hint: "/boards",
        icon: <LayoutGrid className="h-4 w-4" />,
        onSelect: () => go(ROUTES.BOARDS),
      },
      {
        id: "p-tasks",
        group: "Pages",
        label: "My Tasks",
        hint: "/tasks",
        icon: <CheckCircle2 className="h-4 w-4" />,
        onSelect: () => go(ROUTES.MY_TASKS),
      },
      {
        id: "p-calendar",
        group: "Pages",
        label: "Calendar",
        hint: "/calendar",
        icon: <Calendar className="h-4 w-4" />,
        onSelect: () => go(ROUTES.CALENDAR),
      },
      {
        id: "p-notes",
        group: "Pages",
        label: "Quick Notes",
        hint: "/quick-notes",
        icon: <StickyNote className="h-4 w-4" />,
        onSelect: () => go(ROUTES.QUICK_NOTES),
      },
      {
        id: "p-kb",
        group: "Pages",
        label: "Knowledge Base",
        hint: "/knowledge",
        icon: <BookOpen className="h-4 w-4" />,
        onSelect: () => go(ROUTES.KNOWLEDGE_BASE),
      },
      {
        id: "p-ai",
        group: "Pages",
        label: "AI Assistant",
        hint: "/assistant",
        icon: <Sparkles className="text-primary-600 h-4 w-4" />,
        onSelect: () => go(ROUTES.AI_ASSISTANT),
      },
      {
        id: "p-settings",
        group: "Pages",
        label: "Settings",
        hint: "/settings",
        icon: <Settings className="h-4 w-4" />,
        onSelect: () => go(ROUTES.SETTINGS),
      },
    ];
    if (isSystemAdmin) {
      pages.push({
        id: "p-admin",
        group: "Pages",
        label: "Admin Console",
        hint: "/admin",
        icon: <ShieldAlert className="h-4 w-4 text-amber-600" />,
        onSelect: () => go(ROUTES.SYSTEM_ADMIN),
      });
    }

    const boardItems: CommandItem[] = boards
      .filter((b) => b.status === "active")
      .map((board) => ({
        id: `b-${board.id}`,
        group: "Boards",
        label: board.name,
        hint: "Board",
        icon: <Kanban className="h-4 w-4 text-neutral-500" />,
        onSelect: () => go(getBoardDetailRoute(board.id)),
      }));

    return [...boardItems, ...pages];
  }, [boards, go, isSystemAdmin]);

  const filtered = React.useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return allItems;
    return allItems.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || (item.hint?.toLowerCase().includes(q) ?? false)
    );
  }, [allItems, query]);

  React.useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (filtered.length ? (prev + 1) % filtered.length : 0));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) =>
        filtered.length ? (prev - 1 + filtered.length) % filtered.length : 0
      );
    } else if (event.key === "Enter" && filtered[activeIndex]) {
      event.preventDefault();
      filtered[activeIndex].onSelect();
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent size="md" className="overflow-hidden p-0" aria-label="Command palette">
        <DialogTitle className="sr-only">Command palette</DialogTitle>
        <div className="flex items-center gap-2 border-b border-neutral-200 px-3.5 py-2.5">
          <Search className="h-4 w-4 shrink-0 text-neutral-400" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            aria-label="Search boards and pages"
            placeholder="Jump to a board or page..."
            className="w-full bg-transparent text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none"
          />
          <kbd className="hidden rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500 sm:inline">
            Esc
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto p-1.5">
          {filtered.length === 0 ? (
            <div className="px-3 py-8 text-center text-xs text-neutral-500">
              No matching boards or pages.
            </div>
          ) : (
            <ul role="listbox" aria-label="Commands" className="space-y-0.5">
              {filtered.map((item, idx) => {
                const isActive = idx === activeIndex;
                return (
                  <li key={item.id}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      onMouseEnter={() => setActiveIndex(idx)}
                      onClick={item.onSelect}
                      className={cn(
                        "flex w-full items-center justify-between gap-3 rounded-lg px-2.5 py-2 text-left text-xs transition-colors",
                        isActive
                          ? "text-primary-900 bg-primary-50 font-medium"
                          : "text-neutral-700 hover:bg-neutral-100"
                      )}
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <span className="shrink-0 text-neutral-500">{item.icon}</span>
                        <span className="truncate">{item.label}</span>
                      </span>
                      <span className="flex shrink-0 items-center gap-1.5 text-[11px] text-neutral-400">
                        {item.hint && <span>{item.hint}</span>}
                        {isActive && <ArrowRight className="text-primary-600 h-3 w-3" />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </DialogContent>
    </DialogRoot>
  );
};
