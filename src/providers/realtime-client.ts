import { io, type Socket } from "socket.io-client";
import type {
  RealtimeClient,
  RealtimeClientOptions,
  RealtimeEvent,
  RealtimeStatus,
} from "../types/realtime";

export type {
  RealtimeClient,
  RealtimeClientOptions,
  RealtimeEvent,
  RealtimeStatus,
} from "../types/realtime";

interface RoomListener {
  onJoined: (joined: boolean) => void;
}

interface RoomSubscription {
  joined: boolean;
  joinPending: boolean;
  needsLeave: boolean;
  joinAttemptSeq: number;
  joinRetryAttempt: number;
  joinTimeoutId: number | null;
  joinRetryTimerId: number | null;
  listeners: Set<RoomListener>;
}

const MAX_RECONNECT_DELAY_MS = 30_000;
const JOIN_TIMEOUT_MS = 10_000;
const JOIN_RETRY_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;
const SERVER_DISCONNECT_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;
const AUTH_RETRY_BACKOFF_MS = [1_000, 2_000, 4_000, 8_000, 16_000, 30_000] as const;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function normalizeSocketOrigin(rawOrigin: string): string {
  try {
    return new URL(rawOrigin).origin;
  } catch {
    return rawOrigin;
  }
}

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const statusListeners = new Set<(status: RealtimeStatus) => void>();
  const eventListeners = new Set<(event: RealtimeEvent) => void>();
  const boardSubscriptions = new Map<string, RoomSubscription>();
  const workspaceSubscriptions = new Map<string, RoomSubscription>();

  let status: RealtimeStatus = options.token ? "connecting" : "idle";
  let disposed = false;
  let socket: Socket | null = null;
  let serverDisconnectTimer: number | null = null;
  let serverDisconnectAttempt = 0;
  let authRetryTimer: number | null = null;
  let authRetryAttempt = 0;
  let authValidationInFlight = false;
  let authExpiredPause = false;
  let roomJoinSeq = 0;

  const publishStatus = (nextStatus: RealtimeStatus) => {
    if (status === nextStatus) return;
    status = nextStatus;
    statusListeners.forEach((listener) => listener(status));
  };

  const publishJoined = (subscription: RoomSubscription, joined: boolean) => {
    if (subscription.joined === joined) return;
    subscription.joined = joined;
    subscription.listeners.forEach((listener) => listener.onJoined(joined));
  };

  const publishEvent = (event: RealtimeEvent) => {
    eventListeners.forEach((listener) => listener(event));
  };

  const clearJoinTimeout = (subscription: RoomSubscription) => {
    if (subscription.joinTimeoutId !== null) {
      window.clearTimeout(subscription.joinTimeoutId);
      subscription.joinTimeoutId = null;
    }
  };

  const clearJoinRetryTimer = (subscription: RoomSubscription) => {
    if (subscription.joinRetryTimerId !== null) {
      window.clearTimeout(subscription.joinRetryTimerId);
      subscription.joinRetryTimerId = null;
    }
  };

  const clearServerDisconnectTimer = () => {
    if (serverDisconnectTimer !== null) {
      window.clearTimeout(serverDisconnectTimer);
      serverDisconnectTimer = null;
    }
  };

  const clearAuthRetryTimer = () => {
    if (authRetryTimer !== null) {
      window.clearTimeout(authRetryTimer);
      authRetryTimer = null;
    }
  };

  const scheduleServerReconnect = () => {
    if (disposed || authExpiredPause || serverDisconnectTimer !== null) return;
    const idx = Math.min(serverDisconnectAttempt, SERVER_DISCONNECT_BACKOFF_MS.length - 1);
    const delay = SERVER_DISCONNECT_BACKOFF_MS[idx];
    serverDisconnectAttempt += 1;
    serverDisconnectTimer = window.setTimeout(() => {
      serverDisconnectTimer = null;
      if (!disposed && !authExpiredPause && socket && !socket.connected) {
        socket.connect();
      }
    }, delay);
  };

  const runAuthValidation = () => {
    if (disposed || authValidationInFlight) return;
    authValidationInFlight = true;
    authExpiredPause = true;
    clearServerDisconnectTimer();
    clearAuthRetryTimer();

    let validationPromise: Promise<unknown>;
    try {
      validationPromise = Promise.resolve(options.onAuthExpired());
    } catch (error) {
      validationPromise = Promise.reject(error);
    }

    validationPromise
      .then(() => {
        if (disposed) return;
        authRetryAttempt = 0;
        authExpiredPause = false;
        // If access token did not change (cookie/session still valid), reconnect cleanly.
        if (socket && !socket.connected) {
          socket.connect();
        }
      })
      .catch(() => {
        if (disposed) return;
        publishStatus("reconnecting");
        const idx = Math.min(authRetryAttempt, AUTH_RETRY_BACKOFF_MS.length - 1);
        const delay = AUTH_RETRY_BACKOFF_MS[idx];
        authRetryAttempt += 1;
        authRetryTimer = window.setTimeout(() => {
          authRetryTimer = null;
          runAuthValidation();
        }, delay);
      })
      .finally(() => {
        authValidationInFlight = false;
      });
  };

  const emitRoomLeave = (
    eventName: "board:leave" | "workspace:leave",
    payload: { boardId: string } | { workspaceId: string },
  ) => {
    if (!socket?.connected) return;
    socket.emit(eventName, payload, () => undefined);
  };

  const scheduleRoomJoinRetry = (
    kind: "board" | "workspace",
    roomId: string,
    subscription: RoomSubscription,
  ) => {
    const activeSocket = socket;
    const store = kind === "board" ? boardSubscriptions : workspaceSubscriptions;
    if (
      kind !== "workspace" ||
      disposed ||
      !activeSocket?.connected ||
      store.get(roomId) !== subscription ||
      subscription.listeners.size === 0 ||
      subscription.joined ||
      subscription.joinPending ||
      subscription.joinRetryTimerId !== null
    ) {
      return;
    }
    const idx = Math.min(subscription.joinRetryAttempt, JOIN_RETRY_BACKOFF_MS.length - 1);
    const delay = JOIN_RETRY_BACKOFF_MS[idx];
    subscription.joinRetryAttempt += 1;
    subscription.joinRetryTimerId = window.setTimeout(() => {
      subscription.joinRetryTimerId = null;
      if (
        disposed ||
        socket !== activeSocket ||
        !activeSocket.connected ||
        store.get(roomId) !== subscription ||
        subscription.listeners.size === 0 ||
        subscription.joined ||
        subscription.joinPending
      ) {
        return;
      }
      joinRoomOnSocket(kind, roomId, subscription);
    }, delay);
  };

  const joinRoomOnSocket = (
    kind: "board" | "workspace",
    roomId: string,
    subscription: RoomSubscription,
  ) => {
    const activeSocket = socket;
    if (
      disposed ||
      !activeSocket ||
      !activeSocket.connected ||
      subscription.joined ||
      subscription.joinPending
    ) {
      return;
    }

    const store = kind === "board" ? boardSubscriptions : workspaceSubscriptions;
    const joinEvent = kind === "board" ? "board:join" : "workspace:join";
    const leaveEvent = kind === "board" ? "board:leave" : "workspace:leave";
    const payload = kind === "board" ? { boardId: roomId } : { workspaceId: roomId };

    const attemptSeq = ++roomJoinSeq;
    subscription.joinAttemptSeq = attemptSeq;
    subscription.joinPending = true;
    subscription.needsLeave = true;
    clearJoinRetryTimer(subscription);
    clearJoinTimeout(subscription);
    subscription.joinTimeoutId = window.setTimeout(() => {
      subscription.joinTimeoutId = null;
      if (
        disposed ||
        socket !== activeSocket ||
        store.get(roomId) !== subscription ||
        subscription.joinAttemptSeq !== attemptSeq
      ) {
        return;
      }
      if (!subscription.joinPending) return;
      subscription.joinPending = false;
      // Invalidate late ACK for this timed-out join attempt and send leave so
      // the server cancels/leaves if it processed the join.
      subscription.joinAttemptSeq = ++roomJoinSeq;
      if (subscription.needsLeave) {
        subscription.needsLeave = false;
        emitRoomLeave(leaveEvent, payload);
      }
      publishJoined(subscription, false);
      publishEvent(
        kind === "board"
          ? { event: "JOIN_TIMEOUT", boardId: roomId }
          : { event: "JOIN_TIMEOUT", workspaceId: roomId },
      );
      if (kind === "workspace" && subscription.listeners.size > 0) {
        scheduleRoomJoinRetry(kind, roomId, subscription);
      }
    }, JOIN_TIMEOUT_MS);

    activeSocket.emit(
      joinEvent,
      payload,
      (ack?: { ok: boolean; code?: string }) => {
        if (disposed || socket !== activeSocket) return;
        if (
          store.get(roomId) !== subscription ||
          subscription.joinAttemptSeq !== attemptSeq
        ) {
          return;
        }
        clearJoinTimeout(subscription);
        clearJoinRetryTimer(subscription);
        subscription.joinPending = false;
        if (ack?.ok) {
          subscription.joinRetryAttempt = 0;
          if (subscription.listeners.size === 0) {
            if (subscription.needsLeave) {
              subscription.needsLeave = false;
              emitRoomLeave(leaveEvent, payload);
            }
            store.delete(roomId);
            return;
          }
          publishJoined(subscription, true);
        } else {
          subscription.needsLeave = false;
          subscription.joinRetryAttempt = 0;
          publishJoined(subscription, false);
          const fallbackCode = kind === "board" ? "BOARD_FORBIDDEN" : "WORKSPACE_FORBIDDEN";
          publishEvent(
            kind === "board"
              ? { event: "JOIN_ERROR", boardId: roomId, error: ack?.code ?? fallbackCode }
              : { event: "JOIN_ERROR", workspaceId: roomId, error: ack?.code ?? fallbackCode },
          );
        }
      },
    );
  };

  const resetAndJoinRooms = (
    kind: "board" | "workspace",
    store: Map<string, RoomSubscription>,
  ) => {
    store.forEach((subscription, roomId) => {
      clearJoinTimeout(subscription);
      clearJoinRetryTimer(subscription);
      subscription.joinAttemptSeq = ++roomJoinSeq;
      subscription.joinRetryAttempt = 0;
      subscription.joinPending = false;
      subscription.needsLeave = false;
      publishJoined(subscription, false);
      if (subscription.listeners.size === 0) {
        store.delete(roomId);
        return;
      }
      joinRoomOnSocket(kind, roomId, subscription);
    });
  };

  const resetRoomsOnDisconnect = (store: Map<string, RoomSubscription>) => {
    store.forEach((subscription) => {
      clearJoinTimeout(subscription);
      clearJoinRetryTimer(subscription);
      subscription.joinAttemptSeq = ++roomJoinSeq;
      subscription.joinRetryAttempt = 0;
      subscription.joinPending = false;
      subscription.needsLeave = false;
      publishJoined(subscription, false);
    });
  };

  const connect = () => {
    if (disposed || !options.token) {
      publishStatus("idle");
      return;
    }
    publishStatus("connecting");
    const s = io(normalizeSocketOrigin(options.origin), {
      path: "/realtime/socket.io",
      transports: ["websocket"],
      auth: { token: options.token },
      reconnection: true,
      reconnectionDelay: 1000,
      reconnectionDelayMax: MAX_RECONNECT_DELAY_MS,
      withCredentials: true,
    });
    socket = s;

    s.on("connect", () => {
      if (disposed || socket !== s) return;
      serverDisconnectAttempt = 0;
      authRetryAttempt = 0;
      authExpiredPause = false;
      clearServerDisconnectTimer();
      clearAuthRetryTimer();
      publishStatus("connected");
      resetAndJoinRooms("board", boardSubscriptions);
      resetAndJoinRooms("workspace", workspaceSubscriptions);
    });

    s.on("disconnect", (reason?: string) => {
      if (disposed || socket !== s) return;
      resetRoomsOnDisconnect(boardSubscriptions);
      resetRoomsOnDisconnect(workspaceSubscriptions);
      publishStatus("reconnecting");
      if (reason === "io server disconnect" && !authExpiredPause) {
        scheduleServerReconnect();
      }
    });

    s.on("connect_error", (err: Error & { data?: { code?: string } }) => {
      if (disposed || socket !== s) return;
      const code = err?.data?.code ?? err?.message;
      if (code === "AUTH_INVALID" || code === "AUTH_REQUIRED") {
        publishStatus("reconnecting");
        // Pause Socket.IO auto-reconnect while validating session via /auth/me.
        s.disconnect();
        runAuthValidation();
        return;
      }
      publishStatus("reconnecting");
    });

    s.on("session:expired", () => {
      if (disposed || socket !== s) return;
      runAuthValidation();
    });

    s.on(
      "board:changed",
      (payload: { boardId?: string; change?: string; occurredAt?: string }) => {
        if (disposed || socket !== s || typeof payload?.boardId !== "string") return;
        publishEvent({
          event: payload.change || "BOARD_CHANGED",
          boardId: payload.boardId,
          data: payload,
          occurredAt: payload.occurredAt,
        });
      },
    );

    s.on(
      "workspace:changed",
      (payload: { workspaceId?: string; change?: string; occurredAt?: string }) => {
        if (disposed || socket !== s) return;
        publishEvent({
          event: "WORKSPACE_CHANGED",
          workspaceId:
            typeof payload?.workspaceId === "string" ? payload.workspaceId : undefined,
          data: payload,
          occurredAt: payload?.occurredAt,
        });
      },
    );

    s.on("notifications:changed", (payload: { change?: string }) => {
      if (disposed || socket !== s) return;
      publishEvent({
        event: "NOTIFICATION_CREATED",
        data: payload,
      });
    });

    s.on(
      "ai:proposal:updated",
      (payload: { boardId?: string; proposalId?: string; status?: string }) => {
        if (disposed || socket !== s) return;
        // Keep boardId inside data (not top-level) so proposal updates do not trigger
        // redundant board/member reloads in useBoardRealtime.
        publishEvent({
          event: "AI_PROPOSAL_UPDATED",
          data: payload,
        });
      },
    );

    s.on(
      "wiki:index:updated",
      (payload: { pageId?: string; workspaceId?: string; boardId?: string | null }) => {
        if (disposed || socket !== s) return;
        publishEvent({
          event: "WIKI_INDEX_UPDATED",
          workspaceId: typeof payload?.workspaceId === "string" ? payload.workspaceId : undefined,
          data: payload,
        });
      },
    );

    s.on(
      "ai:job:updated",
      (payload: { jobId?: string; workspaceId?: string; boardId?: string | null }) => {
        if (disposed || socket !== s) return;
        publishEvent({
          event: "AI_JOB_UPDATED",
          workspaceId: typeof payload?.workspaceId === "string" ? payload.workspaceId : undefined,
          data: payload,
        });
      },
    );
  };

  const subscribeRoom = (
    kind: "board" | "workspace",
    roomId: string,
    onJoined: (joined: boolean) => void,
  ) => {
    if (disposed || !roomId || (kind === "board" && !UUID_REGEX.test(roomId))) {
      onJoined(false);
      return () => undefined;
    }
    const store = kind === "board" ? boardSubscriptions : workspaceSubscriptions;
    const leaveEvent = kind === "board" ? "board:leave" : "workspace:leave";
    const payload = kind === "board" ? { boardId: roomId } : { workspaceId: roomId };

    let subscription = store.get(roomId);
    if (!subscription) {
      subscription = {
        joined: false,
        joinPending: false,
        needsLeave: false,
        joinAttemptSeq: 0,
        joinRetryAttempt: 0,
        joinTimeoutId: null,
        joinRetryTimerId: null,
        listeners: new Set(),
      };
      store.set(roomId, subscription);
    }
    const registration: RoomListener = { onJoined };
    const wasEmpty = subscription.listeners.size === 0;
    subscription.listeners.add(registration);
    onJoined(subscription.joined);
    if (wasEmpty) joinRoomOnSocket(kind, roomId, subscription);

    return () => {
      const current = store.get(roomId);
      if (!current || !current.listeners.delete(registration)) return;
      if (current.listeners.size > 0) return;
      clearJoinTimeout(current);
      clearJoinRetryTimer(current);
      current.joinAttemptSeq = ++roomJoinSeq;
      current.joinRetryAttempt = 0;
      if (current.joined || current.joinPending || current.needsLeave) {
        current.needsLeave = false;
        current.joinPending = false;
        publishJoined(current, false);
        emitRoomLeave(leaveEvent, payload);
      }
      store.delete(roomId);
    };
  };

  const client: RealtimeClient = {
    getStatus: () => status,
    onStatus(listener) {
      statusListeners.add(listener);
      listener(status);
      return () => statusListeners.delete(listener);
    },
    onEvent(listener) {
      eventListeners.add(listener);
      return () => eventListeners.delete(listener);
    },
    subscribeBoard(boardId, onJoined) {
      return subscribeRoom("board", boardId, onJoined);
    },
    subscribeWorkspace(workspaceId, onJoined = () => undefined) {
      return subscribeRoom("workspace", workspaceId, onJoined);
    },
    reconnect() {
      if (disposed || !options.token) return;
      clearServerDisconnectTimer();
      clearAuthRetryTimer();
      authExpiredPause = false;
      serverDisconnectAttempt = 0;
      if (socket) {
        socket.disconnect();
        socket.connect();
      } else {
        connect();
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      clearServerDisconnectTimer();
      clearAuthRetryTimer();
      boardSubscriptions.forEach((subscription) => {
        clearJoinTimeout(subscription);
        clearJoinRetryTimer(subscription);
        publishJoined(subscription, false);
      });
      boardSubscriptions.clear();
      workspaceSubscriptions.forEach((subscription) => {
        clearJoinTimeout(subscription);
        clearJoinRetryTimer(subscription);
        publishJoined(subscription, false);
      });
      workspaceSubscriptions.clear();
      eventListeners.clear();
      publishStatus("idle");
      statusListeners.clear();
      const s = socket;
      socket = null;
      s?.removeAllListeners?.();
      s?.disconnect();
    },
  };

  if (options.token) connect();
  return client;
}
