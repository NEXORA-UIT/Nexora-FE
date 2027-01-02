import { useEffect } from "react";
import { useLocation, useNavigate } from "react-router-dom";

export function useCreateIntent(intent: string, ready: boolean, run: () => void) {
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => {
    if (!ready || location.state?.createIntent !== intent) return;
    const state = { ...location.state };
    delete state.createIntent;
    navigate(location.pathname + location.search + location.hash, { replace: true, state });
    run();
  }, [intent, ready, location, navigate, run]);
}
