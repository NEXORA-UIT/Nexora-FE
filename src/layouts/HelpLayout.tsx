import * as React from "react";
import { Link, Outlet } from "react-router-dom";

import { ROUTES } from "@/constants/routes";
import { useAuthStore } from "@/stores/auth.store";

const AppLayout = React.lazy(() => import("./AppLayout").then((m) => ({ default: m.AppLayout })));
const RealtimeProvider = React.lazy(() =>
  import("@/providers/RealtimeProvider").then((m) => ({ default: m.RealtimeProvider }))
);
/**
 * Renders Help & Guides inside AppLayout when authenticated,
 * or inside a minimal public shell when signed out.
 */
export const HelpLayout: React.FC = () => {
  const isAuthenticated = useAuthStore(
    (state) => state.isAuthenticated && Boolean(state.accessToken)
  );

  if (isAuthenticated) {
    return (
      <React.Suspense fallback={<p role="status">Loading help...</p>}>
        <RealtimeProvider>
          <AppLayout />
        </RealtimeProvider>
      </React.Suspense>
    );
  }

  return (
    <div className="min-h-screen bg-[#F8FAFC] px-4 py-8 sm:px-6 md:py-10">
      <div className="mx-auto mb-6 flex max-w-6xl items-center justify-between">
        <Link
          to={ROUTES.LANDING}
          className="hover:text-primary-600 text-sm font-medium text-neutral-900"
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
