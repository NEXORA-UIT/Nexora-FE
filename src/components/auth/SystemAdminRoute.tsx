import * as React from "react";
import { Navigate, Outlet, useLocation } from "react-router-dom";
import { useAuthStore } from "@/stores/auth.store";
import { ROUTES } from "@/constants/routes";

interface SystemAdminRouteProps {
  children?: React.ReactNode;
}

/**
 * Route guard restricting access to users with systemRole === "SYSTEM_ADMIN".
 * Unauthenticated users are redirected to Login; non-admin users are redirected to Home.
 */
export const SystemAdminRoute: React.FC<SystemAdminRouteProps> = ({ children }) => {
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const accessToken = useAuthStore((state) => state.accessToken);
  const user = useAuthStore((state) => state.user);
  const location = useLocation();

  if (!isAuthenticated || !accessToken) {
    return <Navigate to={ROUTES.LOGIN} state={{ from: location }} replace />;
  }

  if (user?.systemRole !== "SYSTEM_ADMIN") {
    return <Navigate to={ROUTES.HOME} replace />;
  }

  return children ? <>{children}</> : <Outlet />;
};
