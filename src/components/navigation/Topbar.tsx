import * as React from "react";
import { Link, useNavigate } from "react-router-dom";
import {
  Plus,
  Sparkles,
  ChevronDown,
  Layers,
  LogOut,
  Menu,
  Check,
  LayoutGrid,
  StickyNote,
  FileUp,
  Search,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { useLogout } from "@/hooks/useLogout";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { UserMenu } from "./UserMenu";
import { MobileNavDrawer } from "./MobileNavDrawer";
import nexoraLogoSrc from "@/assets/logo/logo.png";
import { NotificationCenter } from "./NotificationCenter";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";

export const Topbar: React.FC = () => {
  const navigate = useNavigate();
  const [showLogoutConfirm, setShowLogoutConfirm] = React.useState(false);
  const [isDrawerOpen, setIsDrawerOpen] = React.useState(false);

  const { logout, isLoggingOut } = useLogout();
  const workspaces = useWorkspaceStore((state) => state.workspaces);
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const setActiveWorkspaceId = useWorkspaceStore((state) => state.setActiveWorkspaceId);
  const activeWorkspace = useWorkspaceStore((state) => state.getActiveWorkspace());

  const handleConfirmLogout = async () => {
    await logout({
      onBeforeRedirect: () => setShowLogoutConfirm(false),
    });
  };

  return (
    <header className="sticky top-0 z-30 flex h-14 w-full select-none items-center justify-between border-b border-neutral-200 bg-white px-4 sm:px-6">
      {/* Left: Brand Logo & Workspace Selector */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3.5">
        <button
          type="button"
          onClick={() => setIsDrawerOpen(true)}
          className="flex h-9 w-9 items-center justify-center rounded-lg text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 md:hidden"
          aria-label="Open navigation menu"
        >
          <Menu className="h-5 w-5" />
        </button>
        <Link to={ROUTES.HOME} className="flex shrink-0 items-center gap-2">
          <img
            src={nexoraLogoSrc}
            alt="Nexora Logo"
            className="h-6 w-6 rounded-md object-contain"
          />
          <span className="text-base font-bold tracking-tight text-neutral-900">Nexora</span>
        </Link>

        {/* Subtle Divider */}
        <div className="hidden h-4 w-px bg-neutral-200 sm:block" />

        {/* Workspace Switcher Dropdown */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="hidden min-w-0 max-w-[140px] items-center gap-1.5 rounded-lg px-2 py-1 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/40 sm:flex lg:max-w-[220px]"
              title={`Active Workspace: ${activeWorkspace?.name || "None"}`}
              aria-label="Switch workspace"
            >
              <Layers className="text-primary-600 h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{activeWorkspace?.name || "Select Workspace"}</span>
              <ChevronDown className="h-3 w-3 shrink-0 text-neutral-400" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="start" className="w-60">
            <DropdownMenuLabel className="text-xs text-neutral-500">Workspaces</DropdownMenuLabel>
            <DropdownMenuSeparator />
            {workspaces.length === 0 ? (
              <div className="px-2.5 py-2 text-xs text-neutral-400">No workspaces yet</div>
            ) : (
              <div className="max-h-60 overflow-y-auto">
                {workspaces.map((ws) => {
                  const isActive = ws.id === activeWorkspaceId;
                  return (
                    <DropdownMenuItem
                      key={ws.id}
                      onSelect={() => {
                        if (!isActive) {
                          setActiveWorkspaceId(ws.id);
                          navigate(ROUTES.BOARDS);
                        }
                      }}
                      className="justify-between"
                    >
                      <span className="flex min-w-0 items-center gap-2">
                        <Layers
                          className={
                            isActive
                              ? "text-primary-600 h-3.5 w-3.5 shrink-0"
                              : "h-3.5 w-3.5 shrink-0 text-neutral-400"
                          }
                        />
                        <span className="truncate">{ws.name}</span>
                        {ws.status === "archived" && (
                          <span className="shrink-0 text-[10px] font-normal text-neutral-400">
                            (Archived)
                          </span>
                        )}
                      </span>
                      {isActive && <Check className="text-primary-600 h-3.5 w-3.5 shrink-0" />}
                    </DropdownMenuItem>
                  );
                })}
              </div>
            )}
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => navigate(ROUTES.BOARDS, { state: { createIntent: "workspace" } })}
            >
              <Plus className="h-3.5 w-3.5 text-neutral-500" />
              <span>Create Workspace</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Right: Actions & User Menu */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        {/* Command Palette Trigger */}
        <button
          type="button"
          onClick={() => window.dispatchEvent(new Event("nexora:open-palette"))}
          aria-label="Search and jump (Ctrl+K)"
          title="Search & jump (Ctrl+K)"
          className="hidden h-8 items-center gap-2 rounded-lg border border-neutral-200 bg-neutral-50/80 px-2.5 text-xs text-neutral-500 transition-colors hover:border-neutral-300 hover:bg-white hover:text-neutral-800 sm:flex"
        >
          <Search className="h-3.5 w-3.5 text-neutral-400" />
          <span className="hidden lg:inline">Search...</span>
          <kbd className="rounded border border-neutral-200 bg-white px-1 py-0.5 text-[10px] font-medium text-neutral-400">
            Ctrl K
          </kbd>
        </button>

        {/* + Create Dropdown Menu */}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button
              type="button"
              size="sm"
              className="shadow-xs h-8 gap-1 rounded-lg bg-primary-600 px-2.5 text-xs font-medium text-white hover:bg-primary-700 sm:px-3"
              title="Create"
              aria-label="Create menu"
            >
              <Plus className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Create</span>
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel className="text-xs text-neutral-500">Quick Create</DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => navigate(ROUTES.BOARDS, { state: { createIntent: "board" } })}
            >
              <LayoutGrid className="h-3.5 w-3.5 text-neutral-500" />
              <span>New Board</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() => navigate(ROUTES.QUICK_NOTES, { state: { createIntent: "note" } })}
            >
              <StickyNote className="h-3.5 w-3.5 text-neutral-500" />
              <span>Quick Note</span>
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={() =>
                navigate(ROUTES.KNOWLEDGE_BASE, { state: { createIntent: "upload" } })
              }
            >
              <FileUp className="h-3.5 w-3.5 text-neutral-500" />
              <span>Upload KB Doc</span>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              onSelect={() => navigate(ROUTES.AI_ASSISTANT, { state: { createIntent: "ask" } })}
            >
              <Sparkles className="text-primary-600 h-3.5 w-3.5" />
              <span>Ask AI</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>

        <NotificationCenter />

        {/* AI Assistant Quick Launcher */}
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shadow-xs hover:text-primary-700 h-8 gap-1.5 rounded-lg border-neutral-200 bg-white px-2 text-xs font-semibold text-neutral-700 transition-colors hover:border-primary-300 hover:bg-primary-50/50 sm:px-2.5"
          onClick={() => navigate(ROUTES.AI_ASSISTANT)}
          title="Open AI Assistant"
          aria-label="Open AI Assistant"
        >
          <Sparkles className="text-primary-600 h-3.5 w-3.5" />
          <span className="hidden sm:inline">AI Assistant</span>
        </Button>

        {/* User Account Menu Dropdown */}
        <UserMenu onLogoutClick={() => setShowLogoutConfirm(true)} />
      </div>

      <DialogRoot
        open={showLogoutConfirm}
        onOpenChange={(open) => {
          if (!open && !isLoggingOut) setShowLogoutConfirm(false);
        }}
      >
        <DialogContent
          size="sm"
          aria-labelledby="logout-confirm-title"
          onEscapeKeyDown={(event) => {
            if (isLoggingOut) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (isLoggingOut) event.preventDefault();
          }}
        >
          <DialogHeader>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-error-50 text-error-600">
                <LogOut className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <DialogTitle
                  id="logout-confirm-title"
                  className="text-base font-bold text-neutral-900"
                >
                  Confirm Sign Out
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs text-neutral-500">
                  Your current session will end.
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm leading-relaxed text-neutral-600">
              Are you sure you want to sign out of Nexora? You will need to sign in again to access
              your Workspace.
            </p>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={isLoggingOut}
              onClick={() => setShowLogoutConfirm(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="hover:bg-error-700 bg-error-600 text-white"
              disabled={isLoggingOut}
              onClick={() => void handleConfirmLogout()}
            >
              {isLoggingOut ? "Signing out..." : "Sign out"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>

      {/* Mobile Navigation Drawer */}
      <MobileNavDrawer isOpen={isDrawerOpen} onClose={() => setIsDrawerOpen(false)} />
    </header>
  );
};
