import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createRealtimeClient } from "../realtime-client";
import type { RealtimeEvent, RealtimeStatus } from "../../types/realtime";

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;

  readonly url: string;
  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(url: string) {
    this.url = url;
  }

  send(message: string) {
    this.sent.push(message);
  }

  close(code = 1000, reason = "") {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({} as Event);
  }

  message(payload: unknown) {
    this.onmessage?.({
      data: typeof payload === "string" ? payload : JSON.stringify(payload),
    } as MessageEvent);
  }
}

describe("native realtime client", () => {
  let sockets: FakeWebSocket[];
  let createWebSocket: ReturnType<typeof vi.fn>;
  let onAuthExpired: ReturnType<typeof vi.fn>;
  let client: ReturnType<typeof createRealtimeClient>;

  const createClient = (
    overrides: { origin?: string; token?: string; random?: () => number } = {}
  ) => {
    createWebSocket = vi.fn((url: string) => {
      const socket = new FakeWebSocket(url);
      sockets.push(socket);
      return socket as unknown as WebSocket;
    });
    onAuthExpired = vi.fn().mockResolvedValue(undefined);
    client = createRealtimeClient({
      token: overrides.token ?? "test token",
      origin: overrides.origin ?? "http://localhost:5173",
      onAuthExpired,
      createWebSocket,
      random: overrides.random ?? (() => 0),
    });
    return client;
  };

  beforeEach(() => {
    vi.useFakeTimers();
    sockets = [];
  });

  afterEach(() => {
    client?.dispose();
    vi.useRealTimers();
  });

  it("opens a native ws URL with the normalized path and encoded token", () => {
    createClient({ origin: "https://realtime.example.test/old/path?ignored=1" });

    expect(createWebSocket).toHaveBeenCalledTimes(1);
    expect(sockets[0].url).toBe("wss://realtime.example.test/realtime?token=test+token");
  });

  it("does not open a socket when there is no authenticated token", () => {
    createClient({ token: "" });

    expect(createWebSocket).not.toHaveBeenCalled();
    expect(client.getStatus()).toBe("idle");
  });

  it("ignores invalid board IDs without affecting a valid board subscription", () => {
    createClient();
    sockets[0].open();
    const invalidJoined = vi.fn();
    const unsubscribeInvalid = client.subscribeBoard("invalid-board-id", invalidJoined);
    unsubscribeInvalid();
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());

    expect(invalidJoined).toHaveBeenCalledWith(false);
    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
  });

  it("publishes connection state and well-formed events, ignoring malformed frames", () => {
    createClient();
    const statuses: RealtimeStatus[] = [];
    const events: RealtimeEvent[] = [];
    client.onStatus((status) => statuses.push(status));
    client.onEvent((event) => events.push(event));

    sockets[0].open();
    sockets[0].message({
      event: "CARD_UPDATED",
      boardId: "00000000-0000-0000-0000-000000000001",
      data: { cardId: "card-1" },
    });
    expect(() => sockets[0].message("not json")).not.toThrow();
    sockets[0].message({ boardId: "00000000-0000-0000-0000-000000000001" });
    sockets[0].message({ event: "CARD_UPDATED", data: { cardId: "missing-board" } });
    sockets[0].message({ event: "UNKNOWN_USER_EVENT" });

    expect(statuses).toEqual(["connecting", "connected"]);
    expect(events).toEqual([
      {
        event: "CARD_UPDATED",
        boardId: "00000000-0000-0000-0000-000000000001",
        data: { cardId: "card-1" },
      },
    ]);
  });

  it("forwards planned user-scoped notification and proposal events", () => {
    createClient();
    const events: RealtimeEvent[] = [];
    client.onEvent((event) => events.push(event));
    sockets[0].open();

    sockets[0].message({ event: "NOTIFICATION_CREATED" });
    sockets[0].message({ event: "AI_PROPOSAL_UPDATED" });

    expect(events).toEqual([{ event: "NOTIFICATION_CREATED" }, { event: "AI_PROPOSAL_UPDATED" }]);
  });

  it("joins once for multiple subscribers and leaves only after the last subscriber", () => {
    createClient();
    const firstJoin = vi.fn();
    const secondJoin = vi.fn();
    const unsubscribeFirst = client.subscribeBoard(
      "00000000-0000-0000-0000-000000000001",
      firstJoin
    );
    const unsubscribeSecond = client.subscribeBoard(
      "00000000-0000-0000-0000-000000000001",
      secondJoin
    );
    sockets[0].open();

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
    sockets[0].message({
      event: "JOINED_BOARD",
      boardId: "00000000-0000-0000-0000-000000000001",
      occurredAt: "2026-12-08T00:00:00.000Z",
    });
    expect(firstJoin).toHaveBeenLastCalledWith(true);
    expect(secondJoin).toHaveBeenLastCalledWith(true);

    unsubscribeFirst();
    expect(sockets[0].sent).toHaveLength(1);
    unsubscribeSecond();
    expect(sockets[0].sent[1]).toBe(
      JSON.stringify({ action: "LEAVE_BOARD", boardId: "00000000-0000-0000-0000-000000000001" })
    );
  });

  it("keeps duplicate callback registrations independently subscribed", () => {
    createClient();
    sockets[0].open();
    const joined = vi.fn();
    const unsubscribeFirst = client.subscribeBoard("00000000-0000-0000-0000-000000000001", joined);
    const unsubscribeSecond = client.subscribeBoard("00000000-0000-0000-0000-000000000001", joined);

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
    unsubscribeFirst();
    expect(sockets[0].sent).toHaveLength(1);
    unsubscribeSecond();
    expect(sockets[0].sent[1]).toBe(
      JSON.stringify({ action: "LEAVE_BOARD", boardId: "00000000-0000-0000-0000-000000000001" })
    );
  });

  it("reconciles a late JOIN acknowledgment after immediate unsubscribe", async () => {
    createClient();
    const unsubscribe = client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    sockets[0].open();
    unsubscribe();

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
      JSON.stringify({ action: "LEAVE_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);

    sockets[0].message({ event: "LEFT_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });
    sockets[0].message({ event: "JOINED_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });
    expect(sockets[0].sent[2]).toBe(
      JSON.stringify({ action: "LEAVE_BOARD", boardId: "00000000-0000-0000-0000-000000000001" })
    );
    sockets[0].message({ event: "LEFT_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });

    sockets[0].close(1006, "network lost");
    await vi.advanceTimersByTimeAsync(1000);
    sockets[1].open();
    expect(sockets[1].sent).toEqual([]);
  });

  it("waits for a pending leave before rejoining a board", () => {
    createClient();
    sockets[0].open();
    const unsubscribeFirst = client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    sockets[0].message({ event: "JOINED_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });
    unsubscribeFirst();
    const secondJoined = vi.fn();
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", secondJoined);

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
      JSON.stringify({ action: "LEAVE_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
    sockets[0].message({ event: "LEFT_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });
    expect(sockets[0].sent[2]).toBe(
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" })
    );
    sockets[0].message({ event: "JOINED_BOARD", boardId: "00000000-0000-0000-0000-000000000001" });
    expect(secondJoined).toHaveBeenLastCalledWith(true);
  });

  it("allows a new join after a denied join is left and revisited", () => {
    createClient();
    const events: RealtimeEvent[] = [];
    client.onEvent((event) => events.push(event));
    const unsubscribeFirst = client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    sockets[0].open();
    sockets[0].message({ event: "ERROR", error: { code: "FORBIDDEN", message: "denied" } });
    expect(events).toEqual([
      {
        event: "JOIN_ERROR",
        boardId: "00000000-0000-0000-0000-000000000001",
        error: { code: "FORBIDDEN", message: "denied" },
      },
    ]);
    unsubscribeFirst();
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
  });

  it("emits a board-scoped timeout and reconnects after the caller confirms access", async () => {
    createClient();
    const events: RealtimeEvent[] = [];
    client.onEvent((event) => events.push(event));
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    sockets[0].open();

    await vi.advanceTimersByTimeAsync(7999);
    expect(events).toEqual([]);
    await vi.advanceTimersByTimeAsync(1);
    expect(events).toEqual([
      { event: "JOIN_TIMEOUT", boardId: "00000000-0000-0000-0000-000000000001" },
    ]);

    client.reconnect();
    await vi.advanceTimersByTimeAsync(999);
    expect(sockets).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(sockets).toHaveLength(2);
    sockets[1].open();
    expect(sockets[1].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
  });

  it("does not duplicate a join when a connected listener subscribes", () => {
    createClient();
    client.onStatus((status) => {
      if (status === "connected")
        client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    });

    sockets[0].open();

    expect(sockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: "00000000-0000-0000-0000-000000000001" }),
    ]);
  });

  it("ignores a join acknowledgment for a different board", () => {
    createClient();
    const joined = vi.fn();
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", joined);
    sockets[0].open();
    joined.mockClear();

    sockets[0].message({
      event: "JOINED_BOARD",
      boardId: "00000000-0000-0000-0000-000000000002",
      occurredAt: "2026-12-08T00:00:00.000Z",
    });

    expect(joined).not.toHaveBeenCalled();
  });

  it("reconnects with bounded exponential delays and rejoins subscribed boards", async () => {
    createClient();
    client.subscribeBoard("00000000-0000-0000-0000-000000000001", vi.fn());
    const delays = [1000, 2000, 4000, 8000, 16000, 30000, 30000];

    for (const delay of delays) {
      const socket = sockets.at(-1)!;
      const socketCountBeforeRetry = sockets.length;
      socket.close(1006, "network lost");
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(sockets).toHaveLength(socketCountBeforeRetry);
      await vi.advanceTimersByTimeAsync(1);
      expect(sockets).toHaveLength(socketCountBeforeRetry + 1);
    }

    sockets.at(-1)!.open();
    expect(JSON.parse(sockets.at(-1)!.sent[0])).toEqual({
      action: "JOIN_BOARD",
      boardId: "00000000-0000-0000-0000-000000000001",
    });
  });

  it("ignores events from a socket that was replaced during reconnect", async () => {
    createClient();
    const events = vi.fn();
    client.onEvent(events);
    sockets[0].open();
    sockets[0].close(1006, "network lost");
    await vi.advanceTimersByTimeAsync(1000);
    sockets[1].open();

    sockets[0].message({
      event: "CARD_UPDATED",
      boardId: "00000000-0000-0000-0000-000000000001",
      data: { cardId: "stale" },
    });

    expect(events).not.toHaveBeenCalled();
  });

  it("adds at most twenty percent jitter and caps reconnect delay at thirty seconds", async () => {
    createClient({ random: () => 1 });
    const delays = [1200, 2400, 4800, 9600, 19200, 30000, 30000];

    for (const delay of delays) {
      const socketCountBeforeRetry = sockets.length;
      sockets.at(-1)!.close(1006, "network lost");
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(sockets).toHaveLength(socketCountBeforeRetry);
      await vi.advanceTimersByTimeAsync(1);
      expect(sockets).toHaveLength(socketCountBeforeRetry + 1);
    }
  });

  it("validates an expired connection and reconnects even if the token is unchanged", async () => {
    createClient();
    sockets[0].open();
    sockets[0].close(4401, "TOKEN_EXPIRED");

    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1000);

    expect(createWebSocket).toHaveBeenCalledTimes(2);
    expect(new URL(sockets[1].url).searchParams.get("token")).toBe("test token");
  });

  it("does not start auth validation if a reconnecting listener disposes the client", () => {
    createClient();
    client.onStatus((status) => {
      if (status === "reconnecting") client.dispose();
    });
    sockets[0].open();
    sockets[0].close(4401, "TOKEN_EXPIRED");

    expect(onAuthExpired).not.toHaveBeenCalled();
    expect(client.getStatus()).toBe("idle");
  });

  it("retries transient auth validation with backoff before opening another socket", async () => {
    createClient();
    onAuthExpired
      .mockRejectedValueOnce(new Error("temporary refresh failure"))
      .mockRejectedValueOnce(new Error("temporary refresh failure"))
      .mockResolvedValue(undefined);
    sockets[0].open();
    sockets[0].close(4401, "TOKEN_EXPIRED");

    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(999);
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    expect(createWebSocket).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(onAuthExpired).toHaveBeenCalledTimes(2);
    expect(createWebSocket).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1999);
    expect(onAuthExpired).toHaveBeenCalledTimes(2);
    expect(createWebSocket).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(onAuthExpired).toHaveBeenCalledTimes(3);
    expect(createWebSocket).toHaveBeenCalledTimes(2);
  });

  it("does not reconnect or notify listeners after disposal", async () => {
    createClient();
    const status = vi.fn();
    client.onStatus(status);
    onAuthExpired.mockRejectedValueOnce(new Error("temporary refresh failure"));
    sockets[0].open();
    sockets[0].close(4401, "TOKEN_EXPIRED");
    await vi.advanceTimersByTimeAsync(0);
    const callsBeforeDispose = status.mock.calls.length;
    client.dispose();
    await vi.advanceTimersByTimeAsync(60000);

    expect(createWebSocket).toHaveBeenCalledTimes(1);
    expect(onAuthExpired).toHaveBeenCalledTimes(1);
    expect(status).toHaveBeenCalledTimes(callsBeforeDispose + 1);
    expect(client.getStatus()).toBe("idle");
  });
});
