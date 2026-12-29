import * as React from "react";
import { apiClient } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import type { RealtimeClient } from "@/types/realtime";
import { createRealtimeClient } from "./realtime-client";
import { RealtimeContext, type RealtimeContextValue } from "./realtime-hooks";

interface RealtimeClientEntry extends RealtimeContextValue {
  token: string;
  client: RealtimeClient;
}

export function RealtimeProvider({ children }: React.PropsWithChildren) {
  const accessToken = useAuthStore((state) => state.accessToken);
  const [entry, setEntry] = React.useState<RealtimeClientEntry | null>(null);

  React.useEffect(() => {
    if (!accessToken) {
      setEntry(null);
      return;
    }

    const client = createRealtimeClient({
      token: accessToken,
      origin: import.meta.env.VITE_SOCKET_URL || window.location.origin,
      onAuthExpired: async () => {
        await apiClient.get("/auth/me");
      },
    });
    setEntry({ token: accessToken, client, status: client.getStatus() });
    const unsubscribeStatus = client.onStatus((status) => {
      setEntry((current) => (current?.client === client ? { ...current, status } : current));
    });

    return () => {
      unsubscribeStatus();
      client.dispose();
    };
  }, [accessToken]);

  const currentEntry = entry?.token === accessToken ? entry : null;
  const value = React.useMemo<RealtimeContextValue>(
    () => ({
      client: currentEntry?.client ?? null,
      status: currentEntry?.status ?? (accessToken ? "connecting" : "idle"),
    }),
    [accessToken, currentEntry]
  );

  return <RealtimeContext.Provider value={value}>{children}</RealtimeContext.Provider>;
}
