import * as React from "react";
import { NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { CalendarDays, CheckCircle2, House, Kanban, StickyNote } from "lucide-react";
import { AiCopilotDrawer } from "@/components/ai-copilot/AiCopilotDrawer";
import { AsyncJobTracker } from "@/components/layout/AsyncJobTracker";
import { CommandPalette } from "@/components/navigation/CommandPalette";
import { Topbar } from "@/components/navigation/Topbar";
import { Sidebar } from "@/components/navigation/Sidebar";
import { useSession } from "@/hooks/useSession";
import { getBoardDetailRoute, ROUTES } from "@/constants/routes";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { AppLayoutProps } from "@/types";

export const AppLayout: React.FC<AppLayoutProps> = () => {
  useSession();
  const location = useLocation();
  const navigate = useNavigate();
  const activeCopilotBoardId = useAiCopilotStore((state) => state.activeBoardId);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const prevWorkspaceIdRef = React.useRef<string | null>(activeWorkspaceId);
  const isOnAssistantPage = location.pathname === ROUTES.AI_ASSISTANT;

  React.useEffect(() => {
    if (prevWorkspaceIdRef.current && prevWorkspaceIdRef.current !== activeWorkspaceId) {
      useAiCopilotStore.getState().resetStore();
    }
    prevWorkspaceIdRef.current = activeWorkspaceId;
  }, [activeWorkspaceId]);

  const [paletteOpen, setPaletteOpen] = React.useState(false);
  React.useEffect(() => {
    const open = () => setPaletteOpen(true);
    window.addEventListener("nexora:open-palette", open);
    return () => window.removeEventListener("nexora:open-palette", open);
  }, []);

  return (
    <div className="flex min-h-screen flex-col bg-[#F8FAFC] text-neutral-900">
      {/* Pinned Top Navigation Bar */}
      <Topbar />
      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} />

      {/* Main Workspace Body with Sidebar & Content Area */}
      <div className="flex flex-1 overflow-hidden">
        {/* Left Sidebar */}
        <Sidebar />

        {/* Scrollable Main Content Area */}
        <main className="flex-1 overflow-y-auto p-4 pb-[calc(5.5rem+env(safe-area-inset-bottom))] sm:p-6 sm:pb-[calc(5.5rem+env(safe-area-inset-bottom))] md:p-8 md:pb-8">
          <div className="mx-auto max-w-7xl">
            <Outlet />
          </div>
        </main>
      </div>

      {!isOnAssistantPage && (
        <AiCopilotDrawer
          boardId={activeCopilotBoardId ?? ""}
          onSelectCard={(cardId) => {
            if (activeCopilotBoardId) {
              navigate(getBoardDetailRoute(activeCopilotBoardId, cardId));
            }
          }}
        />
      )}

      <AsyncJobTracker />

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 px-2 pb-[env(safe-area-inset-bottom)] shadow-[0_-8px_24px_rgba(15,23,42,0.06)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid max-w-lg grid-cols-5">
          {[
            { label: "Home", href: ROUTES.HOME, icon: House, end: true },
            { label: "Boards", href: ROUTES.BOARDS, icon: Kanban, end: false },
            { label: "Tasks", href: ROUTES.MY_TASKS, icon: CheckCircle2, end: true },
            { label: "Calendar", href: ROUTES.CALENDAR, icon: CalendarDays, end: true },
            { label: "Notes", href: ROUTES.QUICK_NOTES, icon: StickyNote, end: true },
          ].map(({ label, href, icon: Icon, end }) => (
            <NavLink
              key={href}
              to={href}
              end={end}
              className={({ isActive }) =>
                `flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[10px] font-medium transition ${isActive ? "text-blue-700" : "text-slate-500 hover:text-slate-900"}`
              }
            >
              {({ isActive }) => (
                <>
                  <Icon
                    aria-hidden="true"
                    className={`h-4 w-4 ${isActive ? "text-blue-700" : "text-slate-400"}`}
                  />
                  <span>{label}</span>
                </>
              )}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
};
