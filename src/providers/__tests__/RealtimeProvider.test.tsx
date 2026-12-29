import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { ApiError, apiClient } from "@/apis/client";
import { boardApi } from "@/apis/board.api";
import { useAuthStore } from "@/stores/auth.store";
import { RealtimeProvider } from "../RealtimeProvider";
import {
  useBoardRealtime,
  useRealtime,
  useWorkspaceRealtime,
} from "../realtime-hooks";

type EventHandler = (...args: unknown[]) => void;

class FakeSocketIo {
  connected = false;
  disconnected = false;
  readonly token: string;
  emitted: Array<{ event: string; payload: unknown; ack?: (res: unknown) => void }> = [];
  private handlers = new Map<string, Set<EventHandler>>();

  constructor(token: string) {
    this.token = token;
  }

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
  io: vi.fn((_origin: string, opts?: { auth?: { token?: string } }) => {
    const socket = new FakeSocketIo(opts?.auth?.token ?? "");
    sockets.push(socket);
    return socket;
  }),
}));

vi.mock("@/apis/client", () => ({
  apiClient: { get: vi.fn() },
  ApiError: class MockApiError extends Error {
    readonly status: number;
    constructor(message: string, _code: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));

vi.mock("@/apis/board.api", () => ({ boardApi: { getBoard: vi.fn() } }));

const wrapper = ({ children }: React.PropsWithChildren) => (
  <RealtimeProvider>{children}</RealtimeProvider>
);
const strictWrapper = ({ children }: React.PropsWithChildren) => (
  <React.StrictMode>
    <RealtimeProvider>{children}</RealtimeProvider>
  </React.StrictMode>
);

const BOARD_ID = "00000000-0000-0000-0000-000000000001";
const NEXT_BOARD_ID = "00000000-0000-0000-0000-000000000002";

function BoardSubscriptionPair() {
  const reload = React.useCallback(async () => undefined, []);
  useBoardRealtime(BOARD_ID, reload);
  useBoardRealtime(BOARD_ID, reload);
  return null;
}
function BoardSubscriberHarness({ subscribed }: { subscribed: boolean }) {
  return subscribed ? <BoardSubscriptionPair /> : null;
}

describe("Socket.IO RealtimeProvider", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    sockets.length = 0;
    useAuthStore.setState({ accessToken: "test-access-token" });
    vi.mocked(apiClient.get).mockResolvedValue({ data: {} });
    vi.mocked(boardApi.getBoard).mockResolvedValue({ id: BOARD_ID } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("does not create a socket without an access token", () => {
    useAuthStore.setState({ accessToken: null });
    const { result } = renderHook(() => useRealtime(), { wrapper });

    expect(result.current.status).toBe("idle");
    expect(sockets).toHaveLength(0);
  });

  it("opens a Socket.IO connection and replaces it when the access token changes", async () => {
    const { result } = renderHook(() => useRealtime(), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(sockets[0].token).toBe("test-access-token");

    act(() => sockets[0].trigger("connect"));
    expect(result.current.status).toBe("connected");

    act(() => useAuthStore.setState({ accessToken: "next-access-token" }));
    await waitFor(() => expect(sockets).toHaveLength(2));

    expect(sockets[0].disconnected).toBe(true);
    expect(sockets[1].token).toBe("next-access-token");
  });

  it("validates the session through /auth/me on session:expired", async () => {
    renderHook(() => useRealtime(), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].trigger("connect"));
    act(() => sockets[0].trigger("session:expired"));

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith("/auth/me"));
  });

  it("joins the requested board and refreshes only for that board's events", async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].trigger("connect"));

    expect(sockets[0].emitted[0]).toMatchObject({
      event: "board:join",
      payload: { boardId: BOARD_ID },
    });
    act(() => sockets[0].emitted[0].ack?.({ ok: true }));
    await waitFor(() => expect(result.current.isJoined).toBe(true));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    vi.useFakeTimers();
    act(() => {
      sockets[0].trigger("board:changed", {
        boardId: NEXT_BOARD_ID,
        change: "CARD_UPDATED",
      });
      sockets[0].trigger("board:changed", {
        boardId: BOARD_ID,
        change: "CARD_UPDATED",
      });
      sockets[0].trigger("board:changed", {
        boardId: BOARD_ID,
        change: "CARD_UPDATED",
      });
    });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(80);
    });

    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("shares one joined socket across same-board hooks under StrictMode", async () => {
    const { rerender, unmount } = render(<BoardSubscriberHarness subscribed />, {
      wrapper: strictWrapper,
    });
    await act(async () => Promise.resolve());

    const activeSockets = sockets.filter((socket) => !socket.disconnected);
    expect(activeSockets).toHaveLength(1);
    act(() => activeSockets[0].trigger("connect"));
    expect(activeSockets[0].emitted).toHaveLength(1);
    expect(activeSockets[0].emitted[0]).toMatchObject({
      event: "board:join",
      payload: { boardId: BOARD_ID },
    });
    act(() => activeSockets[0].emitted[0].ack?.({ ok: true }));

    rerender(<BoardSubscriberHarness subscribed={false} />);
    expect(activeSockets[0].emitted[1]).toMatchObject({
      event: "board:leave",
      payload: { boardId: BOARD_ID },
    });
    expect(typeof activeSockets[0].emitted[1].ack).toBe("function");
    unmount();
    expect(activeSockets[0].disconnected).toBe(true);
  });

  it("checks board access on JOIN_ERROR and stops retrying on 403/404", async () => {
    vi.mocked(boardApi.getBoard).mockRejectedValueOnce(new ApiError("forbidden", "FORBIDDEN", 403));
    const reload = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].trigger("connect"));
    act(() => sockets[0].emitted[0].ack?.({ ok: false, code: "FORBIDDEN" }));

    await waitFor(() => expect(boardApi.getBoard).toHaveBeenCalledWith(BOARD_ID));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    expect(result.current.isJoined).toBe(false);
  });

  it("joins workspace room, refreshes on workspace:changed, visible/focus, reconnect, and leaves with ACK", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const reload = vi.fn().mockResolvedValue(undefined);
    let subscribed = true;
    const { rerender, unmount } = renderHook(
      ({ active }: { active: boolean }) =>
        useWorkspaceRealtime(active ? "workspace-1" : undefined, reload),
      { wrapper, initialProps: { active: subscribed } }
    );
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].trigger("connect"));

    expect(sockets[0].emitted[0]).toMatchObject({
      event: "workspace:join",
      payload: { workspaceId: "workspace-1" },
    });
    expect(typeof sockets[0].emitted[0].ack).toBe("function");
    act(() => sockets[0].emitted[0].ack?.({ ok: true }));

    await act(async () => {
      sockets[0].trigger("workspace:changed", { workspaceId: "workspace-1", change: "BOARD_CREATED" });
      await Promise.resolve();
    });
    expect(reload).toHaveBeenCalledTimes(1);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
    });
    expect(reload).toHaveBeenCalledTimes(2);

    act(() => sockets[0].trigger("disconnect"));
    await act(async () => {
      sockets[0].trigger("connect");
      await Promise.resolve();
    });
    expect(reload).toHaveBeenCalledTimes(3);

    subscribed = false;
    rerender({ active: subscribed });
    expect(sockets[0].emitted.at(-1)).toMatchObject({
      event: "workspace:leave",
      payload: { workspaceId: "workspace-1" },
    });
    expect(typeof sockets[0].emitted.at(-1)?.ack).toBe("function");
    act(() => window.dispatchEvent(new Event("focus")));
    expect(reload).toHaveBeenCalledTimes(3);
    unmount();
  });
});
