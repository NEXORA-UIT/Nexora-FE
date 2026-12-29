import * as React from "react";
import { ApiError } from "@/apis/client";
import { boardApi } from "@/apis/board.api";
import type { RealtimeClient, RealtimeEvent, RealtimeStatus } from "@/types/realtime";

export interface RealtimeContextValue {
  client: RealtimeClient | null;
  status: RealtimeStatus;
}

export const RealtimeContext = React.createContext<RealtimeContextValue>({
  client: null,
  status: "idle",
});

export function useRealtime(): RealtimeContextValue {
  return React.useContext(RealtimeContext);
}

const JOIN_RETRY_BACKOFF_MS = [0, 2000, 4000, 8000, 16000, 30000] as const;

export function useBoardRealtime(boardId: string | undefined, reloadBoard: () => Promise<void>) {
  const { client, status } = useRealtime();
  const reloadRef = React.useRef(reloadBoard);
  const [isJoined, setIsJoined] = React.useState(false);

  React.useEffect(() => {
    reloadRef.current = reloadBoard;
  }, [reloadBoard]);

  React.useEffect(() => {
    if (!client || !boardId) {
      setIsJoined(false);
      return;
    }

    let disposed = false;
    let refreshTimer: number | null = null;
    let joinRetryTimer: number | null = null;
    let joinRetryAttempt = 0;
    let refreshInProgress = false;
    let refreshRequested = false;
    let followUpUsed = false;
    let accessCheckInProgress = false;
    let unsubscribeBoard: () => void = () => undefined;

    const clearJoinRetryTimer = () => {
      if (joinRetryTimer !== null) {
        window.clearTimeout(joinRetryTimer);
        joinRetryTimer = null;
      }
    };

    const runRefresh = async (isFollowUp = false) => {
      if (disposed) return;
      refreshInProgress = true;
      try {
        await reloadRef.current();
      } catch {
        // The owning data hook presents refresh errors without losing its snapshot.
      } finally {
        refreshInProgress = false;
        if (refreshRequested && !isFollowUp && !disposed) {
          refreshRequested = false;
          followUpUsed = true;
          void runRefresh(true);
        } else {
          refreshRequested = false;
          followUpUsed = false;
        }
      }
    };

    const scheduleRefresh = () => {
      if (disposed) return;
      if (refreshInProgress) {
        if (!followUpUsed) refreshRequested = true;
        return;
      }
      if (refreshTimer !== null) return;
      refreshTimer = window.setTimeout(() => {
        refreshTimer = null;
        void runRefresh();
      }, 80);
    };

    const scheduleJoinReconnect = () => {
      if (disposed || joinRetryAttempt >= JOIN_RETRY_BACKOFF_MS.length) return;
      const delay = JOIN_RETRY_BACKOFF_MS[joinRetryAttempt];
      joinRetryAttempt += 1;
      clearJoinRetryTimer();
      if (delay === 0) {
        client.reconnect();
        return;
      }
      joinRetryTimer = window.setTimeout(() => {
        joinRetryTimer = null;
        if (!disposed) client.reconnect();
      }, delay);
    };

    const verifyBoardAccess = async () => {
      if (accessCheckInProgress || disposed) return;
      accessCheckInProgress = true;
      let accessDenied = false;
      try {
        await boardApi.getBoard(boardId);
      } catch (error) {
        if (disposed) return;
        if (error instanceof ApiError && (error.status === 403 || error.status === 404)) {
          accessDenied = true;
          clearJoinRetryTimer();
          unsubscribeBoard();
          setIsJoined(false);
          void reloadRef.current().catch(() => undefined);
        }
      } finally {
        accessCheckInProgress = false;
        if (!disposed && !accessDenied) scheduleJoinReconnect();
      }
    };

    unsubscribeBoard = client.subscribeBoard(boardId, (joined) => {
      if (disposed) return;
      setIsJoined(joined);
      if (joined) {
        joinRetryAttempt = 0;
        clearJoinRetryTimer();
        scheduleRefresh();
      }
    });

    const unsubscribeEvents = client.onEvent((event: RealtimeEvent) => {
      if (
        event.boardId === boardId &&
        event.event !== "JOIN_ERROR" &&
        event.event !== "JOIN_TIMEOUT"
      ) {
        scheduleRefresh();
        return;
      }
      if (
        event.boardId === boardId &&
        (event.event === "JOIN_ERROR" || event.event === "JOIN_TIMEOUT")
      ) {
        void verifyBoardAccess();
      }
    });

    return () => {
      disposed = true;
      if (refreshTimer !== null) window.clearTimeout(refreshTimer);
      clearJoinRetryTimer();
      unsubscribeEvents();
      unsubscribeBoard();
      setIsJoined(false);
    };
  }, [client, boardId]);

  return { isConnected: status === "connected", isJoined, status };
}

export function useWorkspaceRealtime(
  workspaceId: string | undefined,
  reloadWorkspace: () => Promise<void>
) {
  const { client } = useRealtime();
  const reloadRef = React.useRef(reloadWorkspace);

  React.useEffect(() => {
    reloadRef.current = reloadWorkspace;
  }, [reloadWorkspace]);

  React.useEffect(() => {
    if (!client || !workspaceId) return;

    let disposed = false;
    let refreshQueued = false;
    let refreshInProgress = false;
    let refreshRequested = false;
    let followUpUsed = false;
    let hasConnected = client.getStatus() === "connected";
    let wasConnected = hasConnected;

    const runRefresh = async (isFollowUp = false) => {
      if (disposed) return;
      refreshInProgress = true;
      try {
        await reloadRef.current();
      } catch {
        // Keep workspace refresh failures local to the owning hook.
      } finally {
        refreshInProgress = false;
        if (refreshRequested && !isFollowUp && !disposed) {
          refreshRequested = false;
          followUpUsed = true;
          void runRefresh(true);
        } else {
          refreshRequested = false;
          followUpUsed = false;
        }
      }
    };

    const requestRefresh = () => {
      if (disposed) return;
      if (refreshInProgress) {
        if (!followUpUsed) refreshRequested = true;
        return;
      }
      if (refreshQueued) return;
      refreshQueued = true;
      queueMicrotask(() => {
        refreshQueued = false;
        if (!disposed) void runRefresh();
      });
    };

    const unsubscribeWorkspace = client.subscribeWorkspace(workspaceId);

    const unsubscribeStatus = client.onStatus((status) => {
      if (status === "reconnecting") {
        wasConnected = false;
        return;
      }
      if (status !== "connected") return;
      if (hasConnected && !wasConnected) requestRefresh();
      hasConnected = true;
      wasConnected = true;
    });

    const unsubscribeEvents = client.onEvent((event) => {
      if (
        event.event === "WORKSPACE_CHANGED" &&
        (!event.workspaceId || event.workspaceId === workspaceId)
      ) {
        requestRefresh();
      }
    });

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") requestRefresh();
    };
    const handleFocus = () => {
      if (document.visibilityState === "visible") requestRefresh();
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("focus", handleFocus);

    return () => {
      disposed = true;
      unsubscribeWorkspace();
      unsubscribeStatus();
      unsubscribeEvents();
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      window.removeEventListener("focus", handleFocus);
    };
  }, [client, workspaceId]);
}
