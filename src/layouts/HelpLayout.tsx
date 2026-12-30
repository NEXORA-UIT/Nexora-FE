import * as React from "react";
import { Link, Outlet } from "react-router-dom";
import { AppLayout } from "@/layouts/AppLayout";
import { ROUTES } from "@/constants/routes";
import { useAuthStore } from "@/stores/auth.store";

/**
 * Renders Help & Guides inside AppLayout when authenticated,
 * or inside a minimal public shell when signed out.
 */
export const HelpLayout: React.FC = () => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);

  if (isAuthenticated) {
    return <AppLayout />;
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:px-6 md:py-10">
      <div className="mx-auto mb-6 flex max-w-6xl items-center justify-between">
        <Link
          to={ROUTES.LANDING}
          className="text-sm font-medium text-neutral-900 hover:text-primary-600"
        >
          ← Back to Nexora
        </Link>
        <Link
          to={ROUTES.LOGIN}
          className="rounded-lg border border-neutral-200 bg-white px-3.5 py-1.5 text-xs font-medium text-neutral-700 hover:bg-neutral-50"
        >
          Sign in
        </Link>
      </div>
      <main>
        <Outlet />
      </main>
    </div>
  );
};
