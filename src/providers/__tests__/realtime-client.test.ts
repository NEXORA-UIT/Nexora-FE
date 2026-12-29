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

  removeAllListeners() {
    this.handlers.clear();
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
const WORKSPACE_ID = "ws-1";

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
    vi.useRealTimers();
    vi.clearAllMocks();
    sockets.length = 0;
  });

  afterEach(() => {
    client?.dispose();
    vi.useRealTimers();
  });

  it("connects via Socket.IO with normalized origin, /realtime/socket.io, websocket transport, auth token, and credentials", () => {
    createClient({ origin: "https://realtime.example.test/api/v1?x=1", token: "jwt-abc" });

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
    expect(typeof sockets[0].emitted[0].ack).toBe("function");
  });

  it("publishes status transitions and forwards events without lifting ai:proposal:updated boardId", () => {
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
      workspaceId: WORKSPACE_ID,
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
        workspaceId: WORKSPACE_ID,
        data: {
          workspaceId: WORKSPACE_ID,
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
        data: { boardId: BOARD_ID, proposalId: "prop-1", status: "APPROVED" },
      },
    ]);
    expect(events[3].boardId).toBeUndefined();
  });

  it("joins once for multiple subscribers and emits board:leave WITH ACK only after last leaves while connected", () => {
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
    expect(typeof sockets[0].emitted[1].ack).toBe("function");
  });

  it("does not queue board:leave while disconnected", () => {
    createClient();
    const unsub = client.subscribeBoard(BOARD_ID, vi.fn());
    sockets[0].trigger("connect");
    sockets[0].emitted[0].ack?.({ ok: true });

    sockets[0].trigger("disconnect", "transport close");
    unsub();

    expect(sockets[0].emitted).toHaveLength(1);
  });

  it("subscribes to workspace rooms with ACK, re-joins on reconnect, and leaves with ACK", () => {
    createClient();
    const onJoined = vi.fn();
    const unsub = client.subscribeWorkspace(WORKSPACE_ID, onJoined);

    sockets[0].trigger("connect");
    expect(sockets[0].emitted[0]).toMatchObject({
      event: "workspace:join",
      payload: { workspaceId: WORKSPACE_ID },
    });
    expect(typeof sockets[0].emitted[0].ack).toBe("function");
    sockets[0].emitted[0].ack?.({ ok: true });
    expect(onJoined).toHaveBeenLastCalledWith(true);

    sockets[0].trigger("disconnect", "transport close");
    expect(onJoined).toHaveBeenLastCalledWith(false);
    sockets[0].trigger("connect");
    expect(sockets[0].emitted[1]).toMatchObject({
      event: "workspace:join",
      payload: { workspaceId: WORKSPACE_ID },
    });
    sockets[0].emitted[1].ack?.({ ok: true });

    unsub();
    expect(sockets[0].emitted[2]).toMatchObject({
      event: "workspace:leave",
      payload: { workspaceId: WORKSPACE_ID },
    });
    expect(typeof sockets[0].emitted[2].ack).toBe("function");
  });

  it("ignores stale board:join ACK after immediate unsubscribe and resubscribe", () => {
    createClient();
    sockets[0].trigger("connect");

    const firstJoined = vi.fn();
    const unsub1 = client.subscribeBoard(BOARD_ID, firstJoined);
    const firstAck = sockets[0].emitted[0].ack!;
    unsub1();

    const secondJoined = vi.fn();
    client.subscribeBoard(BOARD_ID, secondJoined);
    const secondAck = sockets[0].emitted.filter((e) => e.event === "board:join")[1].ack!;

    const events: RealtimeEvent[] = [];
    client.onEvent((e) => events.push(e));

    // Late error ACK for sub1 must not affect sub2 or emit JOIN_ERROR.
    firstAck({ ok: false, code: "FORBIDDEN" });
    expect(secondJoined).toHaveBeenLastCalledWith(false);
    expect(events).toEqual([]);

    secondAck({ ok: true });
    expect(secondJoined).toHaveBeenLastCalledWith(true);
  });

  it("emits JOIN_TIMEOUT when board:join ACK never arrives", async () => {
    vi.useFakeTimers();
    createClient();
    const events: RealtimeEvent[] = [];
    client.onEvent((e) => events.push(e));
    client.subscribeBoard(BOARD_ID, vi.fn());

    sockets[0].trigger("connect");
    await vi.advanceTimersByTimeAsync(10_000);

    expect(events).toEqual([{ event: "JOIN_TIMEOUT", boardId: BOARD_ID }]);
    expect(sockets[0].emitted.map((e) => e.event)).toEqual([
      "board:join",
      "board:leave",
    ]);
    expect(typeof sockets[0].emitted[1].ack).toBe("function");
  });

  it.each([
    ["workspace", WORKSPACE_ID, "workspace:join", "workspace:leave"],
    ["board", BOARD_ID, "board:join", "board:leave"],
  ] as const)(
    "sends %s leave after timeout + unsubscribe and ignores late old ACK after resubscribe",
    async (kind, roomId, joinEvent, leaveEvent) => {
      vi.useFakeTimers();
      createClient();
      const events: RealtimeEvent[] = [];
      client.onEvent((e) => events.push(e));

      const subscribe = (id: string, cb: (joined: boolean) => void) =>
        kind === "board"
          ? client.subscribeBoard(id, cb)
          : client.subscribeWorkspace(id, cb);

      const firstJoined = vi.fn();
      const unsub1 = subscribe(roomId, firstJoined);
      sockets[0].trigger("connect");
      const firstAck = sockets[0].emitted[0].ack!;

      // Timeout expires before ACK arrives; client must emit leave to cancel/exit room.
      await vi.advanceTimersByTimeAsync(10_001);
      unsub1();

      expect(sockets[0].emitted.map((e) => e.event)).toEqual([
        joinEvent,
        leaveEvent,
      ]);

      // Resubscribe to the exact same room ID; new ACK succeeds first, then late old ACK arrives.
      const secondJoined = vi.fn();
      subscribe(roomId, secondJoined);
      const joinCalls = sockets[0].emitted.filter((e) => e.event === joinEvent);
      expect(joinCalls).toHaveLength(2);
      const secondAck = joinCalls[1].ack!;

      secondAck({ ok: true });
      expect(secondJoined).toHaveBeenLastCalledWith(true);

      const emitsBeforeLateAck = sockets[0].emitted.length;
      firstAck({ ok: true });

      // Late ACK from timed-out sub1 must NOT evict or alter sub2.
      expect(secondJoined).toHaveBeenLastCalledWith(true);
      expect(sockets[0].emitted.length).toBe(emitsBeforeLateAck);
    },
  );

  it("retries workspace join with backoff after timeout, ignores stale ACK, receives events, and cancels retry on unsubscribe/disconnect/permission error", async () => {
    vi.useFakeTimers();
    createClient();
    const events: RealtimeEvent[] = [];
    const onJoined = vi.fn();
    client.onEvent((e) => events.push(e));

    const unsub = client.subscribeWorkspace(WORKSPACE_ID, onJoined);
    sockets[0].trigger("connect");

    const firstJoin = sockets[0].emitted[0];
    expect(firstJoin.event).toBe("workspace:join");

    // 1. Timeout leaves room and schedules retry after 1s backoff
    await vi.advanceTimersByTimeAsync(10_000);
    expect(events).toEqual([{ event: "JOIN_TIMEOUT", workspaceId: WORKSPACE_ID }]);
    expect(sockets[0].emitted.map((e) => e.event)).toEqual([
      "workspace:join",
      "workspace:leave",
    ]);

    await vi.advanceTimersByTimeAsync(1_000);
    const joinsAfterFirstRetry = sockets[0].emitted.filter(
      (e) => e.event === "workspace:join",
    );
    expect(joinsAfterFirstRetry).toHaveLength(2);

    // 2. Second join succeeds; late ACK from first join must not alter state; events arrive
    joinsAfterFirstRetry[1].ack?.({ ok: true });
    expect(onJoined).toHaveBeenLastCalledWith(true);

    const emitsBeforeLateAck = sockets[0].emitted.length;
    firstJoin.ack?.({ ok: false, code: "FORBIDDEN" });
    expect(onJoined).toHaveBeenLastCalledWith(true);
    expect(sockets[0].emitted.length).toBe(emitsBeforeLateAck);

    sockets[0].trigger("workspace:changed", {
      workspaceId: WORKSPACE_ID,
      change: "MEMBER_UPDATED",
    });
    expect(events[events.length - 1]).toMatchObject({
      event: "WORKSPACE_CHANGED",
      workspaceId: WORKSPACE_ID,
    });

    // 3. Reconnect -> timeout -> permission error stops retries
    sockets[0].trigger("disconnect", "transport close");
    sockets[0].trigger("connect");
    const joinsAfterReconnect = sockets[0].emitted.filter(
      (e) => e.event === "workspace:join",
    );
    expect(joinsAfterReconnect).toHaveLength(3);
    joinsAfterReconnect[2].ack?.({ ok: false, code: "WORKSPACE_FORBIDDEN" });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(
      sockets[0].emitted.filter((e) => e.event === "workspace:join"),
    ).toHaveLength(3);

    // 4. Reconnect -> timeout -> unsubscribe cancels pending retry timer
    sockets[0].trigger("disconnect", "transport close");
    sockets[0].trigger("connect");
    const joinsBeforeUnsub = sockets[0].emitted.filter(
      (e) => e.event === "workspace:join",
    ).length;
    await vi.advanceTimersByTimeAsync(10_000);
    unsub();
    await vi.advanceTimersByTimeAsync(60_000);
    expect(
      sockets[0].emitted.filter((e) => e.event === "workspace:join"),
    ).toHaveLength(joinsBeforeUnsub);
  });

  it("cancels pending workspace join retry when socket disconnects", async () => {
    vi.useFakeTimers();
    createClient();
    client.subscribeWorkspace(WORKSPACE_ID, vi.fn());
    sockets[0].trigger("connect");

    await vi.advanceTimersByTimeAsync(10_000);
    expect(
      sockets[0].emitted.filter((e) => e.event === "workspace:join"),
    ).toHaveLength(1);

    sockets[0].trigger("disconnect", "transport close");
    await vi.advanceTimersByTimeAsync(60_000);
    expect(
      sockets[0].emitted.filter((e) => e.event === "workspace:join"),
    ).toHaveLength(1);
  });

  it("retries onAuthExpired with backoff without unhandled rejection and reconnects after success", async () => {
    vi.useFakeTimers();
    createClient();
    onAuthExpired
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(undefined);

    const connectSpy = vi.spyOn(sockets[0], "connect");
    const disconnectSpy = vi.spyOn(sockets[0], "disconnect");

    sockets[0].trigger(
      "connect_error",
      Object.assign(new Error("AUTH_INVALID"), { data: { code: "AUTH_INVALID" } }),
    );
    await Promise.resolve();
    await Promise.resolve();
    expect(disconnectSpy).toHaveBeenCalledTimes(1);
    expect(onAuthExpired).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1_000);
    await Promise.resolve();
    expect(onAuthExpired).toHaveBeenCalledTimes(2);
    expect(connectSpy).toHaveBeenCalledTimes(1);
  });

  it("reconnects with backoff after non-auth io server disconnect", async () => {
    vi.useFakeTimers();
    createClient();
    sockets[0].trigger("connect");
    const connectSpy = vi.spyOn(sockets[0], "connect");

    sockets[0].trigger("disconnect", "io server disconnect");
    expect(connectSpy).not.toHaveBeenCalled();

    await vi.advanceTimersByTimeAsync(1_000);
    expect(connectSpy).toHaveBeenCalledTimes(1);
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

    // Wait-free second test with a fresh client because auth validation is in-flight guarded.
    client.dispose();
    createClient();
    sockets[1].trigger("session:expired");
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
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
