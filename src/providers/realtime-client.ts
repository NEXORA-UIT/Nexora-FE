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

interface BoardListener {
  onJoined: (joined: boolean) => void;
}

interface BoardSubscription {
  joined: boolean;
  joinPending: boolean;
  joinBlocked: boolean;
  listeners: Set<BoardListener>;
}

const MAX_RECONNECT_DELAY_MS = 30000;
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const statusListeners = new Set<(status: RealtimeStatus) => void>();
  const eventListeners = new Set<(event: RealtimeEvent) => void>();
  const boardSubscriptions = new Map<string, BoardSubscription>();

  let status: RealtimeStatus = options.token ? "connecting" : "idle";
  let disposed = false;
  let socket: Socket | null = null;

  const publishStatus = (nextStatus: RealtimeStatus) => {
    if (status === nextStatus) return;
    status = nextStatus;
    statusListeners.forEach((listener) => listener(status));
  };

  const publishJoined = (subscription: BoardSubscription, joined: boolean) => {
    if (subscription.joined === joined) return;
    subscription.joined = joined;
    subscription.listeners.forEach((listener) => listener.onJoined(joined));
  };

  const publishEvent = (event: RealtimeEvent) => {
    eventListeners.forEach((listener) => listener(event));
  };

  const joinBoardOnSocket = (boardId: string, subscription: BoardSubscription) => {
    if (
      disposed ||
      !socket ||
      !socket.connected ||
      subscription.joined ||
      subscription.joinPending
    ) {
      return;
    }
    subscription.joinPending = true;
    socket.emit(
      "board:join",
      { boardId },
      (ack?: { ok: boolean; code?: string }) => {
        if (disposed) return;
        const current = boardSubscriptions.get(boardId);
        if (!current) return;
        current.joinPending = false;
        if (ack?.ok) {
          if (current.listeners.size === 0) {
            socket?.emit("board:leave", { boardId });
            boardSubscriptions.delete(boardId);
            return;
          }
          publishJoined(current, true);
        } else {
          current.joinBlocked = true;
          publishJoined(current, false);
          publishEvent({
            event: "JOIN_ERROR",
            boardId,
            error: ack?.code ?? "BOARD_FORBIDDEN",
          });
        }
      },
    );
  };

  const connect = () => {
    if (disposed || !options.token) {
      publishStatus("idle");
      return;
    }
    publishStatus("connecting");
    const s = io(options.origin, {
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
      publishStatus("connected");
      boardSubscriptions.forEach((subscription, boardId) => {
        subscription.joinPending = false;
        subscription.joinBlocked = false;
        if (subscription.listeners.size === 0) {
          boardSubscriptions.delete(boardId);
          return;
        }
        joinBoardOnSocket(boardId, subscription);
      });
    });

    s.on("disconnect", () => {
      if (disposed || socket !== s) return;
      boardSubscriptions.forEach((subscription) => {
        subscription.joinPending = false;
        publishJoined(subscription, false);
      });
      publishStatus("reconnecting");
    });

    s.on("connect_error", (err: Error & { data?: { code?: string } }) => {
      if (disposed || socket !== s) return;
      const code = err?.data?.code ?? err?.message;
      if (code === "AUTH_INVALID" || code === "AUTH_REQUIRED") {
        void options.onAuthExpired?.();
        return;
      }
      publishStatus("reconnecting");
    });

    s.on("session:expired", () => {
      if (disposed || socket !== s) return;
      void options.onAuthExpired?.();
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
        publishEvent({
          event: "AI_PROPOSAL_UPDATED",
          boardId: typeof payload?.boardId === "string" ? payload.boardId : undefined,
          data: payload,
        });
      },
    );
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
      if (!UUID_REGEX.test(boardId)) {
        onJoined(false);
        return () => undefined;
      }
      let subscription = boardSubscriptions.get(boardId);
      if (!subscription) {
        subscription = {
          joined: false,
          joinPending: false,
          joinBlocked: false,
          listeners: new Set(),
        };
        boardSubscriptions.set(boardId, subscription);
      }
      const registration = { onJoined };
      const wasEmpty = subscription.listeners.size === 0;
      subscription.listeners.add(registration);
      onJoined(subscription.joined);
      if (wasEmpty) joinBoardOnSocket(boardId, subscription);

      return () => {
        const current = boardSubscriptions.get(boardId);
        if (!current || !current.listeners.delete(registration)) return;
        if (current.listeners.size > 0) return;
        if (current.joined || current.joinPending) {
          publishJoined(current, false);
          socket?.emit("board:leave", { boardId });
        }
        boardSubscriptions.delete(boardId);
      };
    },
    reconnect() {
      if (disposed || !options.token) return;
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
      boardSubscriptions.forEach((subscription) => publishJoined(subscription, false));
      boardSubscriptions.clear();
      eventListeners.clear();
      publishStatus("idle");
      statusListeners.clear();
      const s = socket;
      socket = null;
      s?.disconnect();
    },
  };

  if (options.token) connect();
  return client;
}
