import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { io } from "socket.io-client";
import { createRealtimeClient } from "../realtime-client";
import type { RealtimeEvent, RealtimeStatus } from "../../types/realtime";

type EventHandler = (...args: unknown[]) => void;

class FakeSocketIo {
  connected = false;
  disconnected = false;
  emitted: Array<{ event: string; payload: unknown; ack?: (res: unknown) => void }> = [];
  private handlers = new Map<string, Set<EventHandler>>();

  on(event: string, handler: EventHandler) {
    let set = this.handlers.get(event);
    if (!set) {
      set = new Set();
      this.handlers.set(event, set);
    }
    set.add(handler);
    return this;
  }

  emit(event: string, payload?: unknown, ack?: (res: unknown) => void) {
    this.emitted.push({ event, payload, ack });
    return this;
  }

  connect() {
    this.disconnected = false;
    return this;
  }

  disconnect() {
    this.connected = false;
    this.disconnected = true;
    return this;
  }

  trigger(event: string, ...args: unknown[]) {
    if (event === "connect") this.connected = true;
    if (event === "disconnect") this.connected = false;
    this.handlers.get(event)?.forEach((handler) => handler(...args));
  }
}

const sockets: FakeSocketIo[] = [];

vi.mock("socket.io-client", () => ({
  io: vi.fn(() => {
    const socket = new FakeSocketIo();
    sockets.push(socket);
    return socket;
  }),
}));

const BOARD_ID = "00000000-0000-0000-0000-000000000001";

describe("Socket.IO realtime client", () => {
  let onAuthExpired: ReturnType<typeof vi.fn>;
  let client: ReturnType<typeof createRealtimeClient>;

  const createClient = (overrides: { origin?: string; token?: string } = {}) => {
    onAuthExpired = vi.fn().mockResolvedValue(undefined);
    client = createRealtimeClient({
      token: overrides.token ?? "test-token",
      origin: overrides.origin ?? "http://localhost:5173",
      onAuthExpired,
    });
    return client;
  };

  beforeEach(() => {
    vi.clearAllMocks();
    sockets.length = 0;
  });

  afterEach(() => {
    client?.dispose();
  });

  it("connects via Socket.IO with /realtime/socket.io, websocket transport, auth token, and credentials", () => {
    createClient({ origin: "https://realtime.example.test", token: "jwt-abc" });

    expect(io).toHaveBeenCalledTimes(1);
    expect(io).toHaveBeenCalledWith(
      "https://realtime.example.test",
      expect.objectContaining({
        path: "/realtime/socket.io",
        transports: ["websocket"],
        auth: { token: "jwt-abc" },
        reconnection: true,
        withCredentials: true,
      })
    );
  });

  it("stays idle and does not open a socket when token is empty", () => {
    createClient({ token: "" });

    expect(io).not.toHaveBeenCalled();
    expect(client.getStatus()).toBe("idle");
  });

  it("ignores invalid board IDs without affecting valid board subscriptions", () => {
    createClient();
    sockets[0].trigger("connect");

    const invalidJoined = vi.fn();
    const unsubInvalid = client.subscribeBoard("not-a-uuid", invalidJoined);
    unsubInvalid();

    client.subscribeBoard(BOARD_ID, vi.fn());

    expect(invalidJoined).toHaveBeenCalledWith(false);
    expect(sockets[0].emitted).toHaveLength(1);
    expect(sockets[0].emitted[0]).toMatchObject({
      event: "board:join",
      payload: { boardId: BOARD_ID },
    });
  });

  it("publishes status transitions and forwards board, workspace, notification, and proposal events", () => {
    createClient();
    const statuses: RealtimeStatus[] = [];
    const events: RealtimeEvent[] = [];
    client.onStatus((status) => statuses.push(status));
    client.onEvent((event) => events.push(event));

    sockets[0].trigger("connect");
    sockets[0].trigger("board:changed", {
      boardId: BOARD_ID,
      change: "CARD_UPDATED",
      occurredAt: "2026-12-29T00:00:00.000Z",
    });
    sockets[0].trigger("workspace:changed", {
      workspaceId: "ws-1",
      change: "BOARD_CREATED",
      occurredAt: "2026-12-29T00:00:01.000Z",
    });
    sockets[0].trigger("notifications:changed", { change: "CREATED" });
    sockets[0].trigger("ai:proposal:updated", {
      boardId: BOARD_ID,
      proposalId: "prop-1",
      status: "APPROVED",
    });
    sockets[0].trigger("disconnect");

    expect(statuses).toEqual(["connecting", "connected", "reconnecting"]);
    expect(events).toEqual([
      {
        event: "CARD_UPDATED",
        boardId: BOARD_ID,
        data: {
          boardId: BOARD_ID,
          change: "CARD_UPDATED",
          occurredAt: "2026-12-29T00:00:00.000Z",
        },
        occurredAt: "2026-12-29T00:00:00.000Z",
      },
      {
        event: "WORKSPACE_CHANGED",
        workspaceId: "ws-1",
        data: {
          workspaceId: "ws-1",
          change: "BOARD_CREATED",
          occurredAt: "2026-12-29T00:00:01.000Z",
        },
        occurredAt: "2026-12-29T00:00:01.000Z",
      },
      {
        event: "NOTIFICATION_CREATED",
        data: { change: "CREATED" },
      },
      {
        event: "AI_PROPOSAL_UPDATED",
        boardId: BOARD_ID,
        data: { boardId: BOARD_ID, proposalId: "prop-1", status: "APPROVED" },
      },
    ]);
  });

  it("joins once for multiple subscribers and emits board:leave only after the last subscriber leaves", () => {
    createClient();
    const firstJoin = vi.fn();
    const secondJoin = vi.fn();
    const unsubFirst = client.subscribeBoard(BOARD_ID, firstJoin);
    const unsubSecond = client.subscribeBoard(BOARD_ID, secondJoin);

    sockets[0].trigger("connect");
    expect(sockets[0].emitted).toHaveLength(1);
    expect(sockets[0].emitted[0].event).toBe("board:join");

    sockets[0].emitted[0].ack?.({ ok: true });
    expect(firstJoin).toHaveBeenLastCalledWith(true);
    expect(secondJoin).toHaveBeenLastCalledWith(true);

    unsubFirst();
    expect(sockets[0].emitted).toHaveLength(1);

    unsubSecond();
    expect(sockets[0].emitted).toHaveLength(2);
    expect(sockets[0].emitted[1]).toMatchObject({
      event: "board:leave",
      payload: { boardId: BOARD_ID },
    });
  });

  it("emits JOIN_ERROR when board:join ack denies access", () => {
    createClient();
    const events: RealtimeEvent[] = [];
    const onJoined = vi.fn();
    client.onEvent((event) => events.push(event));
    client.subscribeBoard(BOARD_ID, onJoined);

    sockets[0].trigger("connect");
    sockets[0].emitted[0].ack?.({ ok: false, code: "FORBIDDEN" });

    expect(onJoined).toHaveBeenLastCalledWith(false);
    expect(events).toEqual([
      { event: "JOIN_ERROR", boardId: BOARD_ID, error: "FORBIDDEN" },
    ]);
  });

  it("triggers onAuthExpired on AUTH_INVALID connect_error and session:expired", () => {
    createClient();

    const authErr = Object.assign(new Error("AUTH_INVALID"), {
      data: { code: "AUTH_INVALID" },
    });
    sockets[0].trigger("connect_error", authErr);
    expect(onAuthExpired).toHaveBeenCalledTimes(1);

    sockets[0].trigger("session:expired");
    expect(onAuthExpired).toHaveBeenCalledTimes(2);
  });

  it("disconnects and reconnects the underlying socket on reconnect()", () => {
    createClient();
    const disconnectSpy = vi.spyOn(sockets[0], "disconnect");
    const connectSpy = vi.spyOn(sockets[0], "connect");

    client.reconnect();

    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });
});
