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
  leavePending: boolean;
  joinBlocked: boolean;
  listeners: Set<BoardListener>;
}

const RECONNECT_DELAYS_MS = [1000, 2000, 4000, 8000, 16000, 30000] as const;
const MAX_RECONNECT_DELAY_MS = 30000;
const JOIN_TIMEOUT_MS = 8000;
const USER_SCOPED_EVENTS = new Set(["NOTIFICATION_CREATED", "AI_PROPOSAL_UPDATED"]);
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function createWebSocketUrl(origin: string, token: string): string {
  const url = new URL(origin);
  url.protocol = url.protocol === "https:" || url.protocol === "wss:" ? "wss:" : "ws:";
  url.pathname = "/realtime";
  url.search = "";
  url.hash = "";
  url.searchParams.set("token", token);
  return url.toString();
}

export function createRealtimeClient(options: RealtimeClientOptions): RealtimeClient {
  const statusListeners = new Set<(status: RealtimeStatus) => void>();
  const eventListeners = new Set<(event: RealtimeEvent) => void>();
  const boardSubscriptions = new Map<string, BoardSubscription>();
  const createSocket = options.createWebSocket ?? ((url: string) => new WebSocket(url));
  const random = options.random ?? Math.random;
  const socketUrl = createWebSocketUrl(options.origin, options.token);

  let status: RealtimeStatus = options.token ? "connecting" : "idle";
  let socket: WebSocket | null = null;
  let disposed = false;
  let reconnectAttempt = 0;
  let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  let joinTimeoutTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingJoinBoardId: string | null = null;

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

  const clearJoinTimeout = () => {
    if (joinTimeoutTimer !== null) clearTimeout(joinTimeoutTimer);
    joinTimeoutTimer = null;
  };

  const send = (payload: unknown) => {
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;
    try {
      socket.send(JSON.stringify(payload));
      return true;
    } catch {
      // The close event owns reconnect scheduling; a failed send is not an auth signal.
      return false;
    }
  };

  const sendJoin = (boardId: string, subscription: BoardSubscription) => {
    if (pendingJoinBoardId !== null) return;
    if (send({ action: "JOIN_BOARD", boardId })) {
      subscription.joinPending = true;
      pendingJoinBoardId = boardId;
      clearJoinTimeout();
      joinTimeoutTimer = setTimeout(() => {
        joinTimeoutTimer = null;
        if (disposed || pendingJoinBoardId !== boardId) return;
        const currentSubscription = boardSubscriptions.get(boardId);
        if (!currentSubscription?.joinPending) return;

        currentSubscription.joinPending = false;
        currentSubscription.joinBlocked = true;
        pendingJoinBoardId = null;
        if (currentSubscription.listeners.size === 0) {
          sendLeave(boardId, currentSubscription);
          if (!currentSubscription.leavePending) boardSubscriptions.delete(boardId);
          requestReconnect();
          return;
        }

        publishEvent({ event: "JOIN_TIMEOUT", boardId });
        ensurePendingJoin();
      }, JOIN_TIMEOUT_MS);
    }
  };

  const sendLeave = (boardId: string, subscription: BoardSubscription) => {
    if (send({ action: "LEAVE_BOARD", boardId })) subscription.leavePending = true;
  };

  const ensurePendingJoin = () => {
    if (disposed || pendingJoinBoardId !== null || !socket || socket.readyState !== WebSocket.OPEN)
      return;
    for (const [boardId, subscription] of boardSubscriptions) {
      if (
        subscription.listeners.size === 0 ||
        subscription.joined ||
        subscription.joinPending ||
        subscription.leavePending ||
        subscription.joinBlocked
      ) {
        continue;
      }
      sendJoin(boardId, subscription);
      if (pendingJoinBoardId !== null) return;
    }
  };

  const nextReconnectDelay = () => {
    const baseDelay =
      RECONNECT_DELAYS_MS[Math.min(reconnectAttempt, RECONNECT_DELAYS_MS.length - 1)];
    reconnectAttempt++;
    const jitter = Math.max(0, Math.min(1, random())) * 0.2;
    return Math.min(MAX_RECONNECT_DELAY_MS, Math.round(baseDelay * (1 + jitter)));
  };

  const scheduleReconnect = () => {
    if (disposed || reconnectTimer !== null || !options.token) return;
    publishStatus("reconnecting");
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, nextReconnectDelay());
  };

  const requestReconnect = () => {
    if (disposed || !options.token) return;
    if (socket && socket.readyState < WebSocket.CLOSING) {
      socket.close(4000, "CLIENT_RECONNECT");
      return;
    }
    scheduleReconnect();
  };

  const scheduleAuthValidationRetry = () => {
    if (disposed || reconnectTimer !== null || !options.token) return;
    publishStatus("reconnecting");
    reconnectTimer = setTimeout(() => {
      reconnectTimer = null;
      validateExpiredSession(true);
    }, nextReconnectDelay());
  };

  const validateExpiredSession = (retrying: boolean) => {
    if (disposed) return;
    let validation: Promise<void>;
    try {
      validation = Promise.resolve(options.onAuthExpired());
    } catch {
      scheduleAuthValidationRetry();
      return;
    }

    void validation
      .then(() => {
        if (disposed) return;
        if (retrying) connect();
        else scheduleReconnect();
      })
      .catch(scheduleAuthValidationRetry);
  };

  const handleMessage = (event: MessageEvent) => {
    if (disposed || typeof event.data !== "string") return;

    let message: unknown;
    try {
      message = JSON.parse(event.data);
    } catch {
      return;
    }

    if (!message || typeof message !== "object" || !("event" in message)) return;
    const frame = message as Record<string, unknown>;
    if (typeof frame.event !== "string") return;

    if (frame.event === "JOINED_BOARD" && typeof frame.boardId === "string") {
      const subscription = boardSubscriptions.get(frame.boardId);
      if (!subscription?.joinPending || pendingJoinBoardId !== frame.boardId) return;
      clearJoinTimeout();
      subscription.joinPending = false;
      pendingJoinBoardId = null;
      if (subscription.leavePending || subscription.listeners.size === 0) {
        subscription.joined = false;
        if (!subscription.leavePending) {
          sendLeave(frame.boardId, subscription);
          if (!subscription.leavePending) boardSubscriptions.delete(frame.boardId);
        }
        ensurePendingJoin();
        return;
      }
      publishJoined(subscription, true);
      ensurePendingJoin();
      return;
    }

    if (frame.event === "LEFT_BOARD" && typeof frame.boardId === "string") {
      const subscription = boardSubscriptions.get(frame.boardId);
      if (!subscription?.leavePending) return;
      subscription.leavePending = false;
      publishJoined(subscription, false);
      if (subscription.listeners.size === 0) {
        if (!subscription.joinPending) boardSubscriptions.delete(frame.boardId);
      }
      ensurePendingJoin();
      return;
    }

    if (frame.event === "ERROR") {
      if (pendingJoinBoardId === null) return;
      const deniedBoardId = pendingJoinBoardId;
      clearJoinTimeout();
      pendingJoinBoardId = null;
      const subscription = boardSubscriptions.get(deniedBoardId);
      if (subscription) {
        subscription.joinPending = false;
        subscription.joinBlocked = true;
        subscription.joined = false;
        if (subscription.listeners.size === 0 && !subscription.leavePending) {
          boardSubscriptions.delete(deniedBoardId);
        }
      }
      publishEvent({ event: "JOIN_ERROR", boardId: deniedBoardId, error: frame.error });
      ensurePendingJoin();
      return;
    }

    if (typeof frame.boardId !== "string" && !USER_SCOPED_EVENTS.has(frame.event)) return;
    publishEvent(frame as RealtimeEvent);
  };

  const connect = () => {
    if (disposed || !options.token) {
      publishStatus("idle");
      return;
    }

    publishStatus(reconnectAttempt === 0 && socket === null ? "connecting" : "reconnecting");
    try {
      const currentSocket = createSocket(socketUrl);
      socket = currentSocket;

      currentSocket.onopen = () => {
        if (disposed || socket !== currentSocket) return;
        reconnectAttempt = 0;
        pendingJoinBoardId = null;
        boardSubscriptions.forEach((subscription, boardId) => {
          subscription.joinPending = false;
          subscription.leavePending = false;
          subscription.joinBlocked = false;
          publishJoined(subscription, false);
          if (subscription.listeners.size === 0) {
            boardSubscriptions.delete(boardId);
          }
        });
        ensurePendingJoin();
        publishStatus("connected");
      };

      currentSocket.onmessage = (event) => {
        if (disposed || socket !== currentSocket) return;
        handleMessage(event);
      };
      currentSocket.onerror = () => {
        // Browsers do not expose upgrade status through WebSocket.onerror.
        // Wait for close before retrying; a transport error is never proof of invalid auth.
      };

      currentSocket.onclose = (event) => {
        if (disposed || socket !== currentSocket) return;
        socket = null;
        clearJoinTimeout();
        pendingJoinBoardId = null;
        boardSubscriptions.forEach((subscription, boardId) => {
          subscription.joinPending = false;
          subscription.leavePending = false;
          publishJoined(subscription, false);
          if (subscription.listeners.size === 0) boardSubscriptions.delete(boardId);
        });
        publishStatus("reconnecting");

        if (event.code === 4401) {
          validateExpiredSession(false);
          return;
        }

        scheduleReconnect();
      };
    } catch {
      socket = null;
      scheduleReconnect();
    }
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
          leavePending: false,
          joinBlocked: false,
          listeners: new Set(),
        };
        boardSubscriptions.set(boardId, subscription);
      }

      const registration = { onJoined };
      const wasEmpty = subscription.listeners.size === 0;
      subscription.listeners.add(registration);
      onJoined(subscription.joined);
      if (wasEmpty) ensurePendingJoin();

      return () => {
        const currentSubscription = boardSubscriptions.get(boardId);
        if (!currentSubscription || !currentSubscription.listeners.delete(registration)) return;
        if (currentSubscription.listeners.size > 0) return;

        const needsLeave = currentSubscription.joinPending || currentSubscription.joined;
        if (currentSubscription.joined) publishJoined(currentSubscription, false);
        if (needsLeave) {
          sendLeave(boardId, currentSubscription);
          if (!currentSubscription.leavePending && !currentSubscription.joinPending) {
            boardSubscriptions.delete(boardId);
          }
        } else {
          boardSubscriptions.delete(boardId);
        }
      };
    },

    reconnect() {
      requestReconnect();
    },

    dispose() {
      if (disposed) return;
      disposed = true;
      if (reconnectTimer !== null) clearTimeout(reconnectTimer);
      reconnectTimer = null;
      clearJoinTimeout();
      boardSubscriptions.forEach((subscription) => publishJoined(subscription, false));
      boardSubscriptions.clear();
      eventListeners.clear();
      publishStatus("idle");
      statusListeners.clear();

      const currentSocket = socket;
      socket = null;
      if (currentSocket && currentSocket.readyState < WebSocket.CLOSING) currentSocket.close();
    },
  };

  if (options.token) connect();
  return client;
}
