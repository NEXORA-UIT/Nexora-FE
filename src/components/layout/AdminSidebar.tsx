import * as React from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { NavLink, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  Building2,
  Cpu,
  FileText,
  LayoutDashboard,
  LogOut,
  Shield,
  ShieldAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { authApi } from "@/apis/auth.api";
import { useAuthStore } from "@/stores/auth.store";
import { ROUTES } from "@/constants/routes";

interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
  end?: boolean;
}

const NAV_ITEMS: NavItem[] = [
  { to: ROUTES.SYSTEM_ADMIN, label: "Overview", icon: LayoutDashboard, end: true },
  { to: ROUTES.SYSTEM_ADMIN_USERS, label: "Users", icon: Users },
  { to: ROUTES.SYSTEM_ADMIN_WORKSPACES, label: "Workspaces", icon: Building2 },
  { to: ROUTES.SYSTEM_ADMIN_SECURITY, label: "Security & SOC", icon: ShieldAlert },
  { to: ROUTES.SYSTEM_ADMIN_AI_USAGE, label: "AI Governance & Usage", icon: Cpu },
  { to: ROUTES.SYSTEM_ADMIN_AUDIT_LOGS, label: "Audit Logs", icon: FileText },
];

export interface AdminSidebarProps {
  mobileOpen?: boolean;
  onCloseMobile?: () => void;
}

export const AdminSidebar: React.FC<AdminSidebarProps> = ({
  mobileOpen = false,
  onCloseMobile,
}) => {
  const user = useAuthStore((state) => state.user);
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const navigate = useNavigate();

  const handleSignOut = async () => {
    try {
      await authApi.logout();
    } catch {
      // Clear local session even if server logout fails or access token expired.
    } finally {
      clearAuth();
      navigate(ROUTES.LOGIN);
    }
  };

  const sidebarContent = (
    <div className="flex h-full w-60 flex-col border-r border-neutral-200/80 bg-white dark:border-neutral-800/80 dark:bg-neutral-950">
      {/* Brand Header */}
      <div className="flex h-14 items-center justify-between border-b border-neutral-200/80 px-4 dark:border-neutral-800/80">
        <Link
          to={ROUTES.SYSTEM_ADMIN}
          className="flex items-center gap-2.5 text-neutral-950 dark:text-neutral-50"
          onClick={onCloseMobile}
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-neutral-200/80 bg-neutral-100 text-neutral-900 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100">
            <Shield className="h-4 w-4" strokeWidth={1.5} />
          </span>
          <span className="text-sm font-medium tracking-tight">Nexora Admin</span>
        </Link>
        {onCloseMobile && (
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close navigation"
            className="rounded-md p-1 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 md:hidden dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        )}
      </div>

      {/* Navigation */}
      <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-4" aria-label="Admin navigation">
        <p className="px-2.5 pb-1.5 text-xs font-medium text-neutral-500 dark:text-neutral-400">
          Console
        </p>
        {NAV_ITEMS.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onCloseMobile}
            className={({ isActive }) =>
              cn(
                "flex h-9 items-center gap-2.5 rounded-md px-2.5 text-sm transition-colors",
                isActive
                  ? "bg-neutral-100 font-medium text-neutral-950 dark:bg-neutral-800/80 dark:text-neutral-50"
                  : "text-neutral-600 hover:bg-neutral-100/70 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
              )
            }
          >
            <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>

      {/* Footer */}
      <div className="border-t border-neutral-200/80 p-3 dark:border-neutral-800/80">
        {user && (
          <div className="mb-3 px-2.5">
            <p className="truncate text-sm font-medium text-neutral-900 dark:text-neutral-100">
              {user.fullName}
            </p>
            <p className="truncate text-xs text-neutral-500 dark:text-neutral-400">
              {user.email}
            </p>
          </div>
        )}
        <div className="space-y-0.5">
          <Link
            to={ROUTES.HOME}
            onClick={onCloseMobile}
            className="flex h-8 items-center gap-2.5 rounded-md px-2.5 text-sm text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
          >
            <ArrowLeft className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Back to App</span>
          </Link>
          <button
            type="button"
            onClick={handleSignOut}
            className="flex h-8 w-full items-center gap-2.5 rounded-md px-2.5 text-left text-sm text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
          >
            <LogOut className="h-4 w-4 shrink-0" strokeWidth={1.5} />
            <span>Sign out</span>
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden md:sticky md:top-0 md:flex md:h-screen md:shrink-0">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      <Dialog.Root
        open={mobileOpen}
        onOpenChange={(open) => {
          if (!open) onCloseMobile?.();
        }}
      >
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-neutral-950/30 md:hidden" />
          <Dialog.Content
            aria-describedby={undefined}
            className="fixed inset-y-0 left-0 z-50 flex h-full outline-none md:hidden"
          >
            <Dialog.Title className="sr-only">Admin navigation</Dialog.Title>
            {sidebarContent}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </>
  );
};
