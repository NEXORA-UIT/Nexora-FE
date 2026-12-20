import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, renderHook, waitFor } from "@testing-library/react";
import { ApiError, apiClient } from "@/apis/client";
import { boardApi } from "@/apis/board.api";
import { useAuthStore } from "@/stores/auth.store";
import {
  RealtimeProvider,
  useBoardRealtime,
  useRealtime,
  useWorkspaceRealtime,
} from "../RealtimeProvider";

const sockets: FakeWebSocket[] = [];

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
    sockets.push(this);
  }

  send(message: string) {
    this.sent.push(message);
  }

  close(code = 1000, reason = "") {
    if (this.readyState >= FakeWebSocket.CLOSING) return;
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }

  open() {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.({} as Event);
  }

  message(payload: unknown) {
    const data = typeof payload === "string" ? payload : JSON.stringify(payload);
    this.onmessage?.({ data } as MessageEvent);
  }
}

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
function BoardSubscriptionPair() {
  const reload = React.useCallback(async () => undefined, []);
  useBoardRealtime(BOARD_ID, reload);
  useBoardRealtime(BOARD_ID, reload);
  return null;
}
function BoardSubscriberHarness({ subscribed }: { subscribed: boolean }) {
  return subscribed ? <BoardSubscriptionPair /> : null;
}

const BOARD_ID = "00000000-0000-0000-0000-000000000001";
const NEXT_BOARD_ID = "00000000-0000-0000-0000-000000000002";

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("native realtime provider", () => {
  beforeEach(() => {
    vi.useRealTimers();
    vi.clearAllMocks();
    vi.stubGlobal("WebSocket", FakeWebSocket);
    sockets.length = 0;
    useAuthStore.setState({ accessToken: "test-access-token" });
    vi.mocked(apiClient.get).mockResolvedValue({ data: {} });
    vi.mocked(boardApi.getBoard).mockResolvedValue({ id: BOARD_ID } as never);
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not create a socket without an access token", () => {
    useAuthStore.setState({ accessToken: null });
    const { result } = renderHook(() => useRealtime(), { wrapper });

    expect(result.current.status).toBe("idle");
    expect(sockets).toHaveLength(0);
  });

  it("opens a native socket and replaces it when the access token changes", async () => {
    const { result } = renderHook(() => useRealtime(), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    expect(new URL(sockets[0].url).searchParams.get("token")).toBe("test-access-token");

    act(() => sockets[0].open());
    expect(result.current.status).toBe("connected");

    act(() => useAuthStore.setState({ accessToken: "next-access-token" }));
    await waitFor(() => expect(sockets).toHaveLength(2));

    expect(sockets[0].readyState).toBe(FakeWebSocket.CLOSED);
    expect(new URL(sockets[1].url).searchParams.get("token")).toBe("next-access-token");
  });

  it("validates the session through the existing HTTP auth path after close 4401", async () => {
    renderHook(() => useRealtime(), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].open());
    act(() => sockets[0].close(4401, "TOKEN_EXPIRED"));

    await waitFor(() => expect(apiClient.get).toHaveBeenCalledWith("/auth/me"));
    expect(useAuthStore.getState().accessToken).toBe("test-access-token");
  });

  it("joins the requested board and refreshes only for that board's events", async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    const { result } = renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].open());

    expect(sockets[0].sent).toEqual([JSON.stringify({ action: "JOIN_BOARD", boardId: BOARD_ID })]);
    act(() => sockets[0].message({ event: "JOINED_BOARD", boardId: BOARD_ID }));
    await waitFor(() => expect(result.current.isJoined).toBe(true));
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    vi.useFakeTimers();
    act(() => {
      sockets[0].message({
        event: "CARD_UPDATED",
        boardId: "00000000-0000-0000-0000-000000000002",
      });
      sockets[0].message({ event: "CARD_UPDATED", boardId: BOARD_ID });
      sockets[0].message({ event: "CARD_UPDATED", boardId: BOARD_ID });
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

    const activeSockets = sockets.filter((socket) => socket.readyState < FakeWebSocket.CLOSING);
    expect(activeSockets).toHaveLength(1);
    act(() => activeSockets[0].open());
    expect(activeSockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: BOARD_ID }),
    ]);
    act(() => activeSockets[0].message({ event: "JOINED_BOARD", boardId: BOARD_ID }));

    rerender(<BoardSubscriberHarness subscribed={false} />);
    expect(activeSockets[0].sent).toEqual([
      JSON.stringify({ action: "JOIN_BOARD", boardId: BOARD_ID }),
      JSON.stringify({ action: "LEAVE_BOARD", boardId: BOARD_ID }),
    ]);
    unmount();
    expect(activeSockets[0].readyState).toBe(FakeWebSocket.CLOSED);
  });

  it("checks board access after JOIN timeout and reconnects with backoff when access remains", async () => {
    vi.useFakeTimers();
    const reload = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await act(async () => Promise.resolve());
    expect(sockets).toHaveLength(1);
    act(() => sockets[0].open());

    await act(async () => {
      await vi.advanceTimersByTimeAsync(8000);
    });
    expect(boardApi.getBoard).toHaveBeenCalledWith(BOARD_ID);
    expect(sockets).toHaveLength(1);

    await act(async () => {
      await vi.advanceTimersByTimeAsync(999);
    });
    expect(sockets).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(201);
    });
    expect(sockets).toHaveLength(2);
    act(() => sockets[1].open());
    expect(sockets[1].sent).toEqual([JSON.stringify({ action: "JOIN_BOARD", boardId: BOARD_ID })]);
  });

  it("ignores a late access denial from a board after switching to another board", async () => {
    vi.useFakeTimers();
    const accessCheck = deferred<Awaited<ReturnType<typeof boardApi.getBoard>>>();
    vi.mocked(boardApi.getBoard).mockReturnValueOnce(accessCheck.promise);
    const oldReload = vi.fn().mockResolvedValue(undefined);
    const newReload = vi.fn().mockResolvedValue(undefined);
    const { result, rerender, unmount } = renderHook(
      ({ boardId, reload }) => useBoardRealtime(boardId, reload),
      { initialProps: { boardId: BOARD_ID, reload: oldReload }, wrapper }
    );
    await act(async () => Promise.resolve());
    act(() => sockets[0].open());
    act(() => sockets[0].message({ event: "ERROR", error: { code: "FORBIDDEN" } }));
    expect(boardApi.getBoard).toHaveBeenCalledWith(BOARD_ID);

    rerender({ boardId: NEXT_BOARD_ID, reload: newReload });
    act(() => sockets[0].message({ event: "JOINED_BOARD", boardId: NEXT_BOARD_ID }));
    expect(result.current.isJoined).toBe(true);

    await act(async () => {
      accessCheck.reject(new ApiError("missing", "NOT_FOUND", 404));
      await Promise.resolve();
    });

    expect(result.current.isJoined).toBe(true);
    expect(newReload).not.toHaveBeenCalled();
    expect(sockets[0].readyState).toBe(FakeWebSocket.OPEN);
    unmount();
  });

  it("refreshes workspace data on visible/focus and reconnect without workspace JOIN frames", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const reload = vi.fn().mockResolvedValue(undefined);
    const { unmount } = renderHook(() => useWorkspaceRealtime("workspace-1", reload), { wrapper });
    await act(async () => Promise.resolve());
    expect(sockets).toHaveLength(1);
    act(() => sockets[0].open());
    expect(sockets[0].sent).toEqual([]);

    await act(async () => {
      document.dispatchEvent(new Event("visibilitychange"));
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
    });
    expect(reload).toHaveBeenCalledTimes(1);

    act(() => sockets[0].close(1006, "network lost"));
    await act(async () => vi.advanceTimersByTimeAsync(1200));
    expect(sockets).toHaveLength(2);
    act(() => sockets[1].open());
    await act(async () => Promise.resolve());
    expect(reload).toHaveBeenCalledTimes(2);

    unmount();
    act(() => window.dispatchEvent(new Event("focus")));
    expect(reload).toHaveBeenCalledTimes(2);
  });

  it("cancels a pending workspace refresh when its callback rejects or the hook unmounts", async () => {
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const reload = vi.fn().mockRejectedValue(new Error("network failure"));
    const { unmount } = renderHook(() => useWorkspaceRealtime("workspace-1", reload), { wrapper });
    await waitFor(() => expect(sockets).toHaveLength(1));
    act(() => sockets[0].open());
    await act(async () => {
      window.dispatchEvent(new Event("focus"));
      await Promise.resolve();
    });
    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));

    unmount();
    act(() => window.dispatchEvent(new Event("focus")));
    expect(reload).toHaveBeenCalledTimes(1);
  });

  it("stops a board subscription after REST confirms access was removed", async () => {
    vi.useFakeTimers();
    vi.mocked(boardApi.getBoard).mockRejectedValue(new ApiError("missing", "NOT_FOUND", 404));
    const reload = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await act(async () => Promise.resolve());
    act(() => sockets[0].open());
    act(() => sockets[0].message({ event: "ERROR", error: { code: "FORBIDDEN" } }));
    await act(async () => Promise.resolve());

    expect(boardApi.getBoard).toHaveBeenCalledWith(BOARD_ID);
    expect(reload).toHaveBeenCalled();
    expect(sockets[0].sent).toEqual([JSON.stringify({ action: "JOIN_BOARD", boardId: BOARD_ID })]);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });
    expect(sockets).toHaveLength(1);
  });

  it("backs off and caps reconnect retries across repeated JOIN_ERROR responses", async () => {
    vi.useFakeTimers();
    const reload = vi.fn().mockResolvedValue(undefined);
    renderHook(() => useBoardRealtime(BOARD_ID, reload), { wrapper });
    await act(async () => Promise.resolve());
    act(() => sockets[0].open());

    // First JOIN_ERROR triggers immediate reconnect (client handles 1s socket backoff).
    act(() => sockets[0].message({ event: "ERROR", error: { code: "SERVER_ERROR" } }));
    await act(async () => Promise.resolve());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1200);
    });
    expect(sockets).toHaveLength(2);
    act(() => sockets[1].open());

    // Second consecutive JOIN_ERROR waits 2000ms before calling client.reconnect().
    act(() => sockets[1].message({ event: "ERROR", error: { code: "SERVER_ERROR" } }));
    await act(async () => Promise.resolve());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1999);
    });
    expect(sockets).toHaveLength(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(sockets).toHaveLength(3);
  });
});
