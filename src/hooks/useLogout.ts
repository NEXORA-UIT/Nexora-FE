import * as React from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { authApi } from "@/apis/auth.api";
import { ROUTES } from "@/constants/routes";
import { useAuthStore } from "@/stores/auth.store";
import { getUserFacingApiError } from "@/utils/api-error-message";

export function useLogout() {
  const navigate = useNavigate();
  const clearAuth = useAuthStore((state) => state.clearAuth);
  const [isLoggingOut, setIsLoggingOut] = React.useState(false);

  const logout = React.useCallback(
    async (options?: { onBeforeRedirect?: () => void }) => {
      setIsLoggingOut(true);
      try {
        await authApi.logout();
      } catch (error) {
        toast.error(
          getUserFacingApiError(
            error,
            "Could not reach the server to revoke your session; signed out locally.",
          ),
        );
      } finally {
        setIsLoggingOut(false);
        options?.onBeforeRedirect?.();
        clearAuth({ broadcast: true });
        navigate(ROUTES.LOGIN);
      }
    },
    [clearAuth, navigate],
  );

  return { logout, isLoggingOut };
}
