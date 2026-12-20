import * as React from "react";
import { Outlet } from "react-router-dom";
import { Menu, Shield } from "lucide-react";
import { AdminSidebar } from "./AdminSidebar";

export const AdminLayout: React.FC = () => {
  const [mobileOpen, setMobileOpen] = React.useState(false);

  return (
    <div className="flex min-h-screen bg-neutral-50/70 text-neutral-950 dark:bg-neutral-950 dark:text-neutral-50">
      <AdminSidebar
        mobileOpen={mobileOpen}
        onCloseMobile={() => setMobileOpen(false)}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile Header */}
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-neutral-200/80 bg-white px-4 md:hidden dark:border-neutral-800/80 dark:bg-neutral-950">
          <button
            type="button"
            onClick={() => setMobileOpen(true)}
            aria-label="Open navigation"
            className="rounded-md p-1.5 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900 dark:text-neutral-400 dark:hover:bg-neutral-900 dark:hover:text-neutral-100"
          >
            <Menu className="h-5 w-5" strokeWidth={1.5} />
          </button>
          <div className="flex items-center gap-2">
            <Shield className="h-4 w-4 text-neutral-700 dark:text-neutral-300" strokeWidth={1.5} />
            <span className="text-sm font-medium">Nexora Admin</span>
          </div>
        </header>

        {/* Main Content */}
        <main className="mx-auto w-full max-w-[1440px] flex-1 px-4 py-6 sm:px-6 md:px-8 md:py-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
};
