import * as React from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Home,
  CheckCircle2,
  Calendar,
  ChevronDown,
  ChevronRight,
  BookOpen,
  Sparkles,
  Settings,
  HelpCircle,
  ShieldAlert,
  FolderKanban,
  LayoutDashboard,
  Kanban,
  Plus,
  StickyNote,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { ROUTES, getBoardDetailRoute } from "@/constants/routes";
import { boardApi } from "@/apis/board.api";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { CreateWorkspaceModal } from "@/components/workspace";

export const SidebarWorkspaceBoards: React.FC<{
  workspaceId: string;
  isActiveWorkspace: boolean;
  onSelectWorkspace: () => void;
}> = ({ workspaceId, isActiveWorkspace, onSelectWorkspace }) => {
  const location = useLocation();
  const {
    data: boards = [],
    isLoading,
    isError,
    refetch,
  } = useQuery({
    queryKey: ["sidebar-boards", workspaceId],
    queryFn: () => boardApi.getBoards(workspaceId, { includeArchived: false }),
    staleTime: 60_000,
    enabled: Boolean(workspaceId),
  });

  const activeBoards = React.useMemo(() => boards.filter((b) => b.status === "active"), [boards]);
  const visibleBoards = activeBoards.slice(0, 5);
  const hasMore = activeBoards.length > 5;
  if (isError)
    return (
      <button
        type="button"
        className="text-error-700 px-2 py-1 text-xs"
        onClick={() => void refetch()}
      >
        Could not load boards. Retry
      </button>
    );

  if (isLoading) {
    return (
      <div className="space-y-1 px-2 py-1">
        <div className="h-5 w-4/5 animate-pulse rounded bg-neutral-100" />
        <div className="h-5 w-3/5 animate-pulse rounded bg-neutral-100" />
      </div>
    );
  }

  if (visibleBoards.length === 0) {
    return null;
  }

  return (
    <>
      {visibleBoards.map((board) => {
        const boardHref = getBoardDetailRoute(board.id);
        const isBoardActive = location.pathname === boardHref;
        return (
          <Link
            key={board.id}
            to={boardHref}
            aria-current={isBoardActive ? "page" : undefined}
            onClick={() => {
              if (!isActiveWorkspace) onSelectWorkspace();
            }}
            className={cn(
              "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors",
              isBoardActive
                ? "text-primary-700 bg-primary-50 font-semibold"
                : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
            )}
            title={board.name}
          >
            <Kanban
              className={cn(
                "h-3.5 w-3.5 shrink-0",
                isBoardActive ? "text-primary-600" : "text-neutral-400"
              )}
            />
            <span className="truncate">{board.name}</span>
          </Link>
        );
      })}
      {hasMore && (
        <Link
          to={ROUTES.BOARDS}
          aria-current={
            isActiveWorkspace && location.pathname === ROUTES.BOARDS ? "page" : undefined
          }
          onClick={() => {
            if (!isActiveWorkspace) onSelectWorkspace();
          }}
          className="text-primary-600 flex items-center gap-2 rounded-lg px-2 py-1 text-[11px] font-medium transition-colors hover:bg-primary-50"
        >
          <span>View all boards</span>
        </Link>
      )}
    </>
  );
};

export const Sidebar: React.FC = () => {
  const location = useLocation();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const isSystemAdmin = user?.systemRole === "SYSTEM_ADMIN";

  const {
    workspaces,
    activeWorkspaceId,
    isLoading,
    isInitialized,
    fetchWorkspaces,
    setActiveWorkspaceId,
  } = useWorkspaceStore();

  const [expandedWorkspaces, setExpandedWorkspaces] = React.useState<Record<string, boolean>>({});
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);

  React.useEffect(() => {
    if (!isInitialized) {
      void fetchWorkspaces();
    }
  }, [isInitialized, fetchWorkspaces]);

  // Ensure active workspace is expanded by default
  React.useEffect(() => {
    if (activeWorkspaceId) {
      setExpandedWorkspaces((prev) => ({
        ...prev,
        [activeWorkspaceId]: prev[activeWorkspaceId] ?? true,
      }));
    }
  }, [activeWorkspaceId]);

  const toggleWorkspaceExpanded = (id: string) => {
    setExpandedWorkspaces((prev) => ({
      ...prev,
      [id]: !prev[id],
    }));
  };

  const handleSelectWorkspace = (id: string) => {
    setActiveWorkspaceId(id);
    setExpandedWorkspaces((prev) => ({ ...prev, [id]: true }));
    navigate(ROUTES.BOARDS);
  };

  const isHomeActive = location.pathname === ROUTES.HOME;
  const isWorkspaceOverviewActive = location.pathname === ROUTES.BOARDS;
  const isMyTasksActive = location.pathname === ROUTES.MY_TASKS;
  const isCalendarActive = location.pathname === ROUTES.CALENDAR;
  const isQuickNotesActive = location.pathname === ROUTES.QUICK_NOTES;
  const isKnowledgeActive =
    location.pathname === ROUTES.KNOWLEDGE_BASE ||
    location.pathname.startsWith(`${ROUTES.KNOWLEDGE_BASE}/`);
  const isAssistantActive = location.pathname.startsWith(ROUTES.AI_ASSISTANT);
  const isHelpActive = location.pathname === ROUTES.HELP;
  const isSettingsActive =
    location.pathname === ROUTES.SETTINGS || location.pathname === ROUTES.PROFILE;

  return (
    <aside className="hidden h-[calc(100vh-3.5rem)] w-56 shrink-0 select-none flex-col justify-between overflow-y-auto border-r border-neutral-200 bg-white px-3 py-4 md:flex">
      {/* Top Navigation Sections */}
      <div className="space-y-6">
        {/* Section 1: MENU */}
        <div>
          <span className="px-2.5 text-[11px] font-medium text-neutral-500">Menu</span>
          <nav className="mt-2 space-y-1">
            <Link
              to={ROUTES.HOME}
              aria-current={isHomeActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                isHomeActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Home
                className={cn("h-4 w-4", isHomeActive ? "text-primary-600" : "text-neutral-500")}
              />
              <span>Home</span>
            </Link>

            <Link
              to={ROUTES.MY_TASKS}
              aria-current={isMyTasksActive ? "page" : undefined}
              className={cn(
                "flex items-center justify-between rounded-lg px-2.5 py-2 text-xs transition-colors",
                isMyTasksActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <div className="flex items-center gap-2.5">
                <CheckCircle2
                  className={cn(
                    "h-4 w-4",
                    isMyTasksActive ? "text-primary-600" : "text-neutral-500"
                  )}
                />
                <span>My Tasks</span>
              </div>
            </Link>

            <Link
              to={ROUTES.CALENDAR}
              aria-current={isCalendarActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                isCalendarActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Calendar
                className={cn(
                  "h-4 w-4",
                  isCalendarActive ? "text-primary-600" : "text-neutral-500"
                )}
              />
              <span>Calendar</span>
            </Link>
          </nav>
        </div>

        {/* Section 2: WORKSPACES */}
        <div>
          <span className="px-2.5 text-[11px] font-medium text-neutral-500">Workspaces</span>
          <div className="mt-2 space-y-1">
            {isLoading && workspaces.length === 0 ? (
              <div className="space-y-1 px-2.5 py-1">
                <div className="h-6 w-full animate-pulse rounded-md bg-neutral-100" />
                <div className="h-6 w-3/4 animate-pulse rounded-md bg-neutral-100" />
              </div>
            ) : workspaces.length === 0 ? (
              <div className="px-2.5 py-1 text-[11px] text-neutral-400">No workspaces found</div>
            ) : (
              workspaces.map((ws) => {
                const isActive = ws.id === activeWorkspaceId;
                const isExpanded = Boolean(expandedWorkspaces[ws.id]);
                const isArchived = ws.status === "archived";

                return (
                  <div key={ws.id}>
                    <button
                      type="button"
                      onClick={() => {
                        if (isActive) {
                          toggleWorkspaceExpanded(ws.id);
                        } else {
                          handleSelectWorkspace(ws.id);
                        }
                      }}
                      className={cn(
                        "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-semibold transition-colors",
                        isActive
                          ? "bg-neutral-100 font-bold text-neutral-900"
                          : "text-neutral-700 hover:bg-neutral-50"
                      )}
                      title={ws.name}
                    >
                      <div className="flex items-center gap-2 truncate">
                        <FolderKanban
                          className={cn(
                            "h-3.5 w-3.5 shrink-0",
                            isActive ? "text-primary-600" : "text-neutral-400"
                          )}
                        />
                        <span className="truncate">{ws.name}</span>
                        {isArchived && (
                          <span className="shrink-0 text-[9px] font-normal text-neutral-400">
                            (Archived)
                          </span>
                        )}
                      </div>
                      {isExpanded ? (
                        <ChevronDown className="h-3 w-3 shrink-0 text-neutral-400" />
                      ) : (
                        <ChevronRight className="h-3 w-3 shrink-0 text-neutral-400" />
                      )}
                    </button>

                    {isExpanded && (
                      <div className="mt-1 space-y-0.5 pl-4">
                        <Link
                          to={ROUTES.BOARDS}
                          aria-current={isActive && isWorkspaceOverviewActive ? "page" : undefined}
                          onClick={() => {
                            if (!isActive) {
                              setActiveWorkspaceId(ws.id);
                            }
                          }}
                          className={cn(
                            "flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs font-medium transition-colors",
                            isActive && isWorkspaceOverviewActive
                              ? "text-primary-700 bg-primary-50 font-semibold"
                              : "text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
                          )}
                        >
                          <LayoutDashboard
                            className={cn(
                              "h-3.5 w-3.5",
                              isActive && isWorkspaceOverviewActive
                                ? "text-primary-600"
                                : "text-neutral-400"
                            )}
                          />
                          <span>Overview</span>
                        </Link>
                        <SidebarWorkspaceBoards
                          workspaceId={ws.id}
                          isActiveWorkspace={isActive}
                          onSelectWorkspace={() => setActiveWorkspaceId(ws.id)}
                        />
                      </div>
                    )}
                  </div>
                );
              })
            )}

            {/* Add Workspace Action Button */}
            <button
              type="button"
              onClick={() => setIsCreateOpen(true)}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-xs font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <Plus className="h-3.5 w-3.5 text-neutral-400" />
              <span>Add Workspace</span>
            </button>
          </div>
        </div>

        {/* Create Workspace Modal */}
        <CreateWorkspaceModal
          isOpen={isCreateOpen}
          onClose={() => setIsCreateOpen(false)}
          onSuccess={(newId) => {
            navigate(ROUTES.BOARDS);
            setExpandedWorkspaces((prev) => ({ ...prev, [newId]: true }));
          }}
        />

        {/* Section 3: TOOLS */}
        <div>
          <span className="px-2.5 text-[11px] font-medium text-neutral-500">Tools</span>
          <nav className="mt-2 space-y-1">
            <Link
              to={ROUTES.QUICK_NOTES}
              aria-current={isQuickNotesActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                isQuickNotesActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <StickyNote
                className={cn(
                  "h-4 w-4",
                  isQuickNotesActive ? "text-primary-600" : "text-neutral-500"
                )}
              />
              <span>Quick Notes</span>
            </Link>
            <Link
              to={ROUTES.KNOWLEDGE_BASE}
              aria-current={isKnowledgeActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                isKnowledgeActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <BookOpen
                className={cn(
                  "h-4 w-4",
                  isKnowledgeActive ? "text-primary-600" : "text-neutral-500"
                )}
              />
              <span>Knowledge Base</span>
            </Link>

            <Link
              to={ROUTES.AI_ASSISTANT}
              aria-current={isAssistantActive ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                isAssistantActive
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <Sparkles
                className={cn(
                  "h-4 w-4",
                  isAssistantActive ? "text-primary-600" : "text-neutral-500"
                )}
              />
              <span>AI Assistant</span>
            </Link>
          </nav>
        </div>
      </div>

      {/* Bottom Pinned: SYSTEM */}
      <div className="border-t border-neutral-200/80 pt-3">
        <span className="px-2.5 text-[11px] font-medium text-neutral-500">System</span>
        <nav className="mt-1.5 space-y-0.5">
          {isSystemAdmin && (
            <Link
              to={ROUTES.SYSTEM_ADMIN}
              aria-current={location.pathname.startsWith(ROUTES.SYSTEM_ADMIN) ? "page" : undefined}
              className={cn(
                "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
                location.pathname.startsWith(ROUTES.SYSTEM_ADMIN)
                  ? "text-primary-700 bg-primary-50 font-semibold"
                  : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
              )}
            >
              <ShieldAlert
                className={cn(
                  "h-4 w-4",
                  location.pathname.startsWith(ROUTES.SYSTEM_ADMIN)
                    ? "text-primary-600"
                    : "text-neutral-500"
                )}
              />
              <span>Admin Console</span>
            </Link>
          )}
          <Link
            to={ROUTES.SETTINGS}
            aria-current={isSettingsActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
              isSettingsActive
                ? "text-primary-700 bg-primary-50 font-semibold"
                : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
            )}
          >
            <Settings
              className={cn("h-4 w-4", isSettingsActive ? "text-primary-600" : "text-neutral-500")}
            />
            <span>Settings</span>
          </Link>
          <Link
            to={ROUTES.HELP}
            aria-current={isHelpActive ? "page" : undefined}
            className={cn(
              "flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-xs transition-colors",
              isHelpActive
                ? "text-primary-700 bg-primary-50 font-semibold"
                : "font-medium text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900"
            )}
          >
            <HelpCircle
              className={cn("h-4 w-4", isHelpActive ? "text-primary-600" : "text-neutral-500")}
            />
            <span>Help & Docs</span>
          </Link>
        </nav>
      </div>
    </aside>
  );
};
