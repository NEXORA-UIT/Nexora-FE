import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotificationCenter } from "../NotificationCenter";
import { notificationsApi, type NotificationDto } from "@/apis/notifications.api";
import { cardApi, boardApi, listApi } from "@/apis";
import { ApiError } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import type { Board, KanbanCard, KanbanList, UserProfile } from "@/types";

const fake = vi.hoisted(() => {
  const listeners = new Set<(event: { event: string }) => void>();
  return {
    navigate: vi.fn(),
    error: vi.fn(),
    listeners,
    status: "idle" as "idle" | "connecting" | "connected" | "reconnecting" | "auth-required",
    client: {
      onEvent: (listener: (event: { event: string }) => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
});
vi.mock("react-router-dom", () => ({ useNavigate: () => fake.navigate }));
vi.mock("sonner", () => ({ toast: { error: fake.error } }));
vi.mock("@/providers/realtime-hooks", () => ({
  useRealtime: () => ({ client: fake.client, status: fake.status }),
}));
vi.mock("@/apis/notifications.api", () => ({
  notificationsApi: {
    getUnreadCount: vi.fn(),
    list: vi.fn(),
    markAllRead: vi.fn(),
    markRead: vi.fn(),
    remove: vi.fn(),
  },
}));
vi.mock("@/apis", () => ({
  cardApi: { getCardById: vi.fn() },
  boardApi: { getBoard: vi.fn() },
  listApi: { getBoardLists: vi.fn() },
}));

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  void promise.catch(() => undefined);
  return { promise, resolve, reject };
}
function login(id = "u1") {
  useAuthStore.getState().setAuth({
    accessToken: "fixture-access",
    refreshToken: "fixture-refresh",
    expiresIn: 3600,
    user: { id, fullName: "Fixture" } as UserProfile,
  });
}
const notification = (x: Partial<NotificationDto> = {}): NotificationDto => ({
  id: "n1",
  userId: "u1",
  actorId: null,
  boardId: "old",
  cardId: "c1",
  type: "CARD_ASSIGNED",
  message: "Assigned card",
  isRead: false,
  createdAt: "2026-12-07T00:00:00Z",
  ...x,
});
const card = (x: Partial<KanbanCard> = {}): KanbanCard => ({
  id: "c1",
  boardId: "b1",
  listId: "l1",
  code: "CARD-001",
  title: "Card",
  priority: "MEDIUM",
  position: 0,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "",
  updatedAt: "",
  ...x,
});
const board = (x: Partial<Board> = {}): Board => ({
  id: "b1",
  workspaceId: "w1",
  name: "Board",
  title: "Board",
  status: "active",
  createdAt: "",
  updatedAt: "",
  ...x,
});
const list = (x: Partial<KanbanList> = {}): KanbanList => ({
  id: "l1",
  boardId: "b1",
  name: "List",
  category: "TODO",
  position: 0,
  status: "ACTIVE",
  cards: [],
  createdAt: "",
  updatedAt: "",
  ...x,
});
const page = (rows = [notification()]) => ({
  data: rows,
  page: 1,
  limit: 20,
  total: rows.length,
  totalPages: 1,
});
const unavailable = "This notification’s content has been deleted or is no longer available.";
const emit = (event = "NOTIFICATION_CREATED") =>
  act(() => fake.listeners.forEach((listener) => listener({ event })));
const setVisibility = (state: "visible" | "hidden") => {
  Object.defineProperty(document, "visibilityState", { configurable: true, value: state });
  act(() => document.dispatchEvent(new Event("visibilitychange")));
};
const changeTransportStatus = async (
  view: ReturnType<typeof render>,
  status: typeof fake.status
) => {
  fake.status = status;
  await act(async () => {
    view.rerender(<NotificationCenter />);
    await Promise.resolve();
  });
};
const flush = () =>
  act(async () => {
    await Promise.resolve();
  });
function open() {
  fireEvent.keyDown(screen.getByRole("button", { name: "Notifications" }), { key: "ArrowDown" });
}
const row = (message = "Assigned card") =>
  screen.getByRole("menuitem", { name: new RegExp(message) });
async function mount(rows = [notification()]) {
  vi.mocked(notificationsApi.list).mockResolvedValue(page(rows));
  const view = render(<NotificationCenter />);
  await screen.findByText("2");
  open();
  await screen.findByRole("menuitem", { name: new RegExp(rows[0].message) });
  return view;
}

describe("NotificationCenter verify-and-navigation boundary (API mocks; no route/drawer integration)", () => {
  afterEach(() => {
    vi.useRealTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
  });

  beforeEach(() => {
    vi.resetAllMocks();
    fake.listeners.clear();
    fake.status = "idle";
    useAuthStore.getState().clearAuth();
    login();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(2);
    vi.mocked(notificationsApi.list).mockResolvedValue(page());
    vi.mocked(notificationsApi.markRead).mockResolvedValue(undefined);
    vi.mocked(notificationsApi.markAllRead).mockResolvedValue(undefined);
    vi.mocked(notificationsApi.remove).mockResolvedValue(undefined);
    vi.mocked(cardApi.getCardById).mockResolvedValue(card());
    vi.mocked(boardApi.getBoard).mockResolvedValue(board());
    vi.mocked(listApi.getBoardLists).mockResolvedValue([list()]);
  });
  it("refreshes count and open list for invalidation and reconnect", async () => {
    const view = await mount();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(3);
    emit("NOTIFICATION_CREATED");
    await screen.findByText("3 unread");
    const calls = vi.mocked(notificationsApi.list).mock.calls.length;
    await changeTransportStatus(view, "reconnecting");
    await changeTransportStatus(view, "connected");
    await waitFor(() => expect(notificationsApi.list).toHaveBeenCalledTimes(calls + 1));
  });
  it("polls disconnected notifications at 30 seconds, not earlier", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);

    await act(async () => vi.advanceTimersByTimeAsync(29_999));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(notificationsApi.list).not.toHaveBeenCalled();
  });
  it("stops while hidden and immediately refreshes once when visible again", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);

    setVisibility("hidden");
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);
    setVisibility("visible");
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(29_999));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(1));
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(3);
  });
  it("stops polling after reconnect and refreshes once", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const view = render(<NotificationCenter />);
    await flush();
    await flush();
    await act(async () => vi.advanceTimersByTimeAsync(15_000));

    await changeTransportStatus(view, "connected");
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
  });
  it("coalesces invalidations behind one in-flight count request", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    const poll = deferred<number>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(poll.promise);

    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    emit();
    emit();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);

    await act(async () => poll.resolve(5));
    await flush();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(3);
    open();
    await flush();
    expect(screen.getByText("2 unread")).toBeTruthy();
  });
  it("coalesces invalidations behind one in-flight notification list request", async () => {
    await mount();
    const items = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
    emit();
    await flush();
    expect(notificationsApi.list).toHaveBeenCalledTimes(2);
    emit();
    emit();
    await flush();
    expect(notificationsApi.list).toHaveBeenCalledTimes(2);

    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ message: "Coalesced refresh" })])
    );
    await act(async () => items.resolve(page([notification({ message: "Coalesced refresh" })])));
    await waitFor(() => expect(notificationsApi.list).toHaveBeenCalledTimes(3));
    expect(await screen.findByText("Coalesced refresh")).toBeTruthy();
  });
  it("lets the server response update the badge without optimistic event increments", async () => {
    render(<NotificationCenter />);
    await flush();
    await flush();
    const refreshed = deferred<number>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(refreshed.promise);
    emit();
    emit();
    emit();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(screen.getByText("2")).toBeTruthy();

    await act(async () => refreshed.resolve(7));
    expect(screen.getByText("7")).toBeTruthy();
    expect(fake.error).not.toHaveBeenCalled();
  });
  it("cleans up notification polling after unmount", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    const view = render(<NotificationCenter />);
    await flush();
    await flush();
    view.unmount();
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);
  });
  it("stops notification polling after logout", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    act(() => useAuthStore.getState().clearAuth());
    await flush();
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(1);
  });
  it("preserves the previous unread count when a poll fails", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    vi.mocked(notificationsApi.getUnreadCount).mockRejectedValueOnce(new Error("offline"));

    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    await flush();
    open();
    await flush();
    expect(screen.getByText("2 unread")).toBeTruthy();
    expect(screen.getByText("Unread count is temporarily unavailable.")).toBeTruthy();
    expect(fake.error).not.toHaveBeenCalled();
  });
  it("does not overlap a poll with notification deletion", async () => {
    vi.useFakeTimers();
    Object.defineProperty(document, "visibilityState", { configurable: true, value: "visible" });
    render(<NotificationCenter />);
    await flush();
    await flush();
    open();
    await flush();
    await flush();
    expect(row()).toBeTruthy();
    const poll = deferred<number>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(poll.promise);
    await act(async () => vi.advanceTimersByTimeAsync(30_000));
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);

    const deletion = deferred<void>();
    vi.mocked(notificationsApi.remove).mockReturnValueOnce(deletion.promise);
    fireEvent.click(screen.getByRole("button", { name: "Delete notification: Assigned card" }));
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    await act(async () => poll.resolve(99));
    expect(screen.getByText("2 unread")).toBeTruthy();

    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(1);
    await act(async () => deletion.resolve());
    await flush();
    await flush();
    expect(screen.getByText("1 unread")).toBeTruthy();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(3);
  });
  it("waits for PATCH before target GET then uses canonical Card route", async () => {
    const patch = deferred<void>();
    vi.mocked(notificationsApi.markRead).mockReturnValue(patch.promise);
    await mount();
    fireEvent.click(row());
    expect(notificationsApi.markRead).toHaveBeenCalledWith("n1");
    expect(cardApi.getCardById).not.toHaveBeenCalled();
    expect(fake.navigate).not.toHaveBeenCalled();
    await act(async () => patch.resolve());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledWith("/boards/b1?cardId=c1"));
    expect(listApi.getBoardLists).toHaveBeenCalledWith("b1", { includeArchived: true });
  });
  it("skips PATCH for existing read", async () => {
    await mount([notification({ isRead: true })]);
    fireEvent.click(row());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
    expect(notificationsApi.markRead).not.toHaveBeenCalled();
  });
  it("no-target marks read without target reads/navigation", async () => {
    await mount([notification({ boardId: null, cardId: null })]);
    fireEvent.click(row());
    await flush();
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    expect(cardApi.getCardById).not.toHaveBeenCalled();
    expect(boardApi.getBoard).not.toHaveBeenCalled();
    expect(fake.navigate).not.toHaveBeenCalled();
  });
  it("opens verified Board-only", async () => {
    await mount([notification({ boardId: "b1", cardId: null })]);
    fireEvent.click(row());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledWith("/boards/b1"));
    expect(cardApi.getCardById).not.toHaveBeenCalled();
  });
  it.each(["card", "board", "list", 403, 404])(
    "keeps unavailable %s read on current page",
    async (target) => {
      if (target === "card")
        vi.mocked(cardApi.getCardById).mockResolvedValue(card({ status: "ARCHIVED" }));
      if (target === "board")
        vi.mocked(boardApi.getBoard).mockResolvedValue(board({ status: "archived" }));
      if (target === "list")
        vi.mocked(listApi.getBoardLists).mockResolvedValue([list({ status: "ARCHIVED" })]);
      if (typeof target === "number")
        vi.mocked(cardApi.getCardById).mockRejectedValue(new ApiError("fixture", "DENIED", target));
      await mount();
      fireEvent.click(row());
      expect(await screen.findByText(unavailable)).toBeTruthy();
      expect(fake.navigate).not.toHaveBeenCalled();
      expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    }
  );
  it.each([0, 408, 503])(
    "retries full chain after %i without PATCH or badge arithmetic",
    async (status) => {
      vi.mocked(listApi.getBoardLists).mockRejectedValueOnce(
        new ApiError("fixture", "TEMPORARY", status)
      );
      await mount();
      fireEvent.click(row());
      const retry = await screen.findByRole("menuitem", { name: "Retry verification" });
      expect(screen.queryByText(unavailable)).toBeNull();
      expect(screen.getByText("2 unread")).toBeTruthy();
      vi.mocked(cardApi.getCardById).mockResolvedValue(card({ boardId: "b2", listId: "l2" }));
      vi.mocked(boardApi.getBoard).mockResolvedValue(board({ id: "b2" }));
      vi.mocked(listApi.getBoardLists).mockResolvedValue([list({ id: "l2", boardId: "b2" })]);
      fireEvent.click(retry);
      await waitFor(() => expect(fake.navigate).toHaveBeenCalledWith("/boards/b2?cardId=c1"));
      expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
      expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
      expect(vi.mocked(cardApi.getCardById).mock.invocationCallOrder[1]).toBeLessThan(
        vi.mocked(boardApi.getBoard).mock.invocationCallOrder[1]
      );
      expect(screen.getByText("2 unread")).toBeTruthy();
      fireEvent.click(row());
      await flush();
      expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    }
  );
  it("PATCH failure stops preflight and offers mark-read retry", async () => {
    vi.mocked(notificationsApi.markRead).mockRejectedValueOnce(
      new ApiError("fixture", "FAILED", 500)
    );
    await mount();
    fireEvent.click(row());
    const retry = await screen.findByRole("menuitem", { name: "Retry mark as read" });
    expect(cardApi.getCardById).not.toHaveBeenCalled();
    expect(fake.navigate).not.toHaveBeenCalled();
    fireEvent.click(retry);
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(2);
  });
  it("suppresses duplicate activation before React disabled state commits", async () => {
    const patch = deferred<void>();
    vi.mocked(notificationsApi.markRead).mockReturnValue(patch.promise);
    await mount();
    const item = row();
    act(() => {
      fireEvent.click(item);
      fireEvent.click(item);
    });
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    await act(async () => patch.resolve());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
  });
  it("new intent cancels old target navigation/error/copy", async () => {
    const old = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById).mockReturnValueOnce(old.promise);
    await mount([
      notification({ isRead: true }),
      notification({ id: "n2", cardId: null, boardId: "b1", isRead: true, message: "New intent" }),
    ]);
    fireEvent.click(row());
    fireEvent.click(row("New intent"));
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledWith("/boards/b1"));
    await act(async () => old.reject(new ApiError("old", "DENIED", 404)));
    expect(fake.navigate).toHaveBeenCalledTimes(1);
    expect(screen.queryByText(unavailable)).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Retry verification" })).toBeNull();
  });
  it.each(["latest-first", "obsolete-first"] as const)(
    "A→B→A honors latest A with reverse completions (%s) and one read receipt",
    async (order) => {
      const oldA = deferred<KanbanCard>();
      const pendingB = deferred<KanbanCard>();
      const latestA = deferred<KanbanCard>();
      vi.mocked(cardApi.getCardById)
        .mockReturnValueOnce(oldA.promise)
        .mockReturnValueOnce(pendingB.promise)
        .mockReturnValueOnce(latestA.promise);
      await mount([
        notification(),
        notification({ id: "n2", cardId: "c2", isRead: true, message: "Second card" }),
      ]);
      fireEvent.click(row());
      await waitFor(() => expect(cardApi.getCardById).toHaveBeenCalledTimes(1));
      fireEvent.click(row("Second card"));
      await flush();
      fireEvent.click(row());
      await flush();
      if (order === "latest-first") {
        await act(async () => latestA.resolve(card()));
        await act(async () => pendingB.resolve(card({ id: "c2" })));
        await act(async () => oldA.reject(new ApiError("obsolete", "DENIED", 404)));
      } else {
        await act(async () => oldA.resolve(card()));
        await act(async () => pendingB.resolve(card({ id: "c2" })));
        expect(fake.navigate).not.toHaveBeenCalled();
        await act(async () => latestA.resolve(card()));
      }
      await waitFor(() => expect(fake.navigate.mock.calls).toEqual([["/boards/b1?cardId=c1"]]));
      expect(vi.mocked(cardApi.getCardById).mock.calls).toEqual([["c1"], ["c2"], ["c1"]]);
      expect(vi.mocked(notificationsApi.markRead).mock.calls).toEqual([["n1"]]);
      expect(screen.getByText("2 unread")).toBeTruthy();
      expect(screen.queryByText(unavailable)).toBeNull();
    }
  );
  it("old A cleanup cannot unlock a replacement A before same-tick duplicate selection", async () => {
    const oldA = deferred<KanbanCard>();
    const pendingB = deferred<KanbanCard>();
    const latestA = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById)
      .mockReturnValueOnce(oldA.promise)
      .mockReturnValueOnce(pendingB.promise)
      .mockReturnValueOnce(latestA.promise);
    await mount([
      notification({ isRead: true }),
      notification({ id: "n2", cardId: "c2", isRead: true, message: "Second card" }),
    ]);
    fireEvent.click(row());
    fireEvent.click(row("Second card"));
    const enabledA = row();
    await act(async () => {
      fireEvent.click(enabledA);
      expect(cardApi.getCardById).toHaveBeenCalledTimes(3);
      oldA.resolve(card());
      await oldA.promise;
      // Drain verifier cancellation and activation finally before React renders disabled A.
      await Promise.resolve();
      await Promise.resolve();
      fireEvent.click(enabledA);
    });
    expect(cardApi.getCardById).toHaveBeenCalledTimes(3);
    await act(async () => pendingB.resolve(card({ id: "c2" })));
    expect(fake.navigate).not.toHaveBeenCalled();
    await act(async () => latestA.resolve(card()));
    await waitFor(() => expect(fake.navigate.mock.calls).toEqual([["/boards/b1?cardId=c1"]]));
    expect(notificationsApi.markRead).not.toHaveBeenCalled();
  });
  it("keyboard reaches verification Retry then activates it without closing the loaded menu", async () => {
    const retriedCard = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById)
      .mockRejectedValueOnce(new ApiError("temporary", "TEMP", 503))
      .mockReturnValueOnce(retriedCard.promise);
    await mount();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
    await waitFor(() => expect(document.activeElement).toBe(row()));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    const retry = await screen.findByText("Retry verification");
    fireEvent.keyDown(document.activeElement!, { key: "Home" });
    await waitFor(() => expect(document.activeElement).toBe(retry));
    fireEvent.keyDown(document.activeElement!, { key: "Enter" });
    await waitFor(() => expect(cardApi.getCardById).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("menu")).toBeTruthy();
    expect(screen.getByText("Verifying notification…")).toBeTruthy();
    expect(fake.navigate).not.toHaveBeenCalled();
    await act(async () => retriedCard.resolve(card()));
    await waitFor(() => expect(fake.navigate.mock.calls).toEqual([["/boards/b1?cardId=c1"]]));
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
  });
  it.each(["count", "list"] as const)(
    "keyboard reaches Retry %s with no rows and can activate a subsequently loaded row",
    async (channel) => {
      const retryCount = deferred<number>();
      const retryList = deferred<ReturnType<typeof page>>();
      if (channel === "count") {
        vi.mocked(notificationsApi.getUnreadCount)
          .mockRejectedValueOnce(new Error("temporary count"))
          .mockReturnValueOnce(retryCount.promise);
        vi.mocked(notificationsApi.list).mockResolvedValue(page([]));
      } else {
        vi.mocked(notificationsApi.list)
          .mockRejectedValueOnce(new Error("temporary list"))
          .mockReturnValueOnce(retryList.promise);
      }
      render(<NotificationCenter />);
      await flush();
      open();
      const retry = await screen.findByText(
        channel === "count" ? "Retry count" : "Retry notifications"
      );
      expect(screen.queryByText("Assigned card")).toBeNull();
      fireEvent.keyDown(screen.getByRole("menu"), { key: "ArrowDown" });
      await waitFor(() => expect(document.activeElement).toBe(retry));
      fireEvent.keyDown(document.activeElement!, { key: "Enter" });
      await flush();
      expect(screen.getByRole("menu")).toBeTruthy();
      if (channel === "count") {
        expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
        await act(async () => retryCount.resolve(4));
        await screen.findByText("4 unread");
        vi.mocked(notificationsApi.list).mockResolvedValue(page());
        emit();
      } else {
        expect(notificationsApi.list).toHaveBeenCalledTimes(2);
        await act(async () => retryList.resolve(page()));
      }
      await screen.findByText("Assigned card");
      // Retry may be removed after success; End enters the loaded row from menu focus.
      fireEvent.keyDown(document.activeElement!, { key: "End" });
      await waitFor(() => expect(document.activeElement).toBe(row()));
      fireEvent.keyDown(document.activeElement!, { key: "Enter" });
      await waitFor(() => expect(fake.navigate.mock.calls).toEqual([["/boards/b1?cardId=c1"]]));
      expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
    }
  );
  it.each(["read", "read-all", "delete"] as const)(
    "old_response_cannot_commit_during_pending_mutation: %s",
    async (kind) => {
      await mount();
      const oldCount = deferred<number>();
      const oldList = deferred<ReturnType<typeof page>>();
      const patch = deferred<void>();
      vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(oldCount.promise);
      vi.mocked(notificationsApi.list).mockReturnValueOnce(oldList.promise);
      vi.mocked(notificationsApi.markRead).mockReturnValue(patch.promise);
      vi.mocked(notificationsApi.markAllRead).mockReturnValue(patch.promise);
      vi.mocked(notificationsApi.remove).mockReturnValue(patch.promise);
      emit();
      await flush();
      const target =
        kind === "read"
          ? row()
          : screen.getByRole("button", {
              name: kind === "read-all" ? "Mark all read" : "Delete notification: Assigned card",
            });
      act(() => {
        fireEvent.click(target);
        fireEvent.click(target);
      });
      const write =
        kind === "read"
          ? notificationsApi.markRead
          : kind === "read-all"
            ? notificationsApi.markAllRead
            : notificationsApi.remove;
      expect(write).toHaveBeenCalledTimes(1);
      await act(async () => {
        oldCount.resolve(99);
        oldList.resolve(page([notification({ message: "Old response" })]));
      });
      expect(screen.getByText("2 unread")).toBeTruthy();
      expect(screen.queryByText("Old response")).toBeNull();
      expect(screen.getByRole("button", { name: "Mark all read" }).hasAttribute("disabled")).toBe(
        true
      );
      emit();
      emit("NOTIFICATION_CREATED");
      emit();
      await flush();
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
      expect(notificationsApi.list).toHaveBeenCalledTimes(2);
      vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(1);
      vi.mocked(notificationsApi.list).mockResolvedValue(
        page([notification({ id: "n2", message: "Fresh response", isRead: true })])
      );
      await act(async () => patch.resolve());
      await screen.findByText("1 unread");
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(3);
      expect(notificationsApi.list).toHaveBeenCalledTimes(3);
    }
  );
  it.each(["read", "read-all", "delete"] as const)(
    "old error/finally cannot change UI while %s pending",
    async (kind) => {
      await mount();
      const count = deferred<number>();
      const items = deferred<ReturnType<typeof page>>();
      const patch = deferred<void>();
      vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(count.promise);
      vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
      vi.mocked(notificationsApi.markRead).mockReturnValue(patch.promise);
      vi.mocked(notificationsApi.markAllRead).mockReturnValue(patch.promise);
      vi.mocked(notificationsApi.remove).mockReturnValue(patch.promise);
      emit();
      await flush();
      fireEvent.click(
        kind === "read"
          ? row()
          : screen.getByRole("button", {
              name: kind === "delete" ? "Delete notification: Assigned card" : "Mark all read",
            })
      );
      await act(async () => {
        count.reject(new Error("old"));
        items.reject(new Error("old"));
      });
      expect(screen.queryByText(/Unable to load notifications/)).toBeNull();
      expect(fake.error).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: "Mark all read" }).hasAttribute("disabled")).toBe(
        true
      );
      await act(async () => patch.resolve());
    }
  );
  it("reconciles failed mutation with other-session event without rollback", async () => {
    await mount();
    const patch = deferred<void>();
    vi.mocked(notificationsApi.remove).mockReturnValue(patch.promise);
    fireEvent.click(screen.getByRole("button", { name: "Delete notification: Assigned card" }));
    emit();
    emit();
    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ id: "n2", message: "Other session" })])
    );
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(7);
    await act(async () => patch.reject(new Error("fixture")));
    await screen.findByText("Other session");
    expect(screen.getByText("7 unread")).toBeTruthy();
    expect(screen.queryByText("Assigned card")).toBeNull();
    expect(notificationsApi.remove).toHaveBeenCalledTimes(1);
  });
  it("latest B wins over older A success/error/finally across both channels", async () => {
    await mount();
    const count = deferred<number>();
    const items = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(count.promise);
    vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
    emit();
    await flush();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(8);
    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ message: "Newest B" })])
    );
    emit();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(notificationsApi.list).toHaveBeenCalledTimes(2);
    await act(async () => {
      count.resolve(99);
      items.reject(new Error("old"));
    });
    await screen.findByText("Newest B");
    await screen.findByText("8 unread");
    expect(screen.getByText("Newest B")).toBeTruthy();
    expect(screen.getByText("8 unread")).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: "Retry notifications" })).toBeNull();
    expect(fake.error).not.toHaveBeenCalled();
  });
  it("invalidates before the replacement GET begins", async () => {
    const old = deferred<number>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(old.promise);
    render(<NotificationCenter />);
    await flush();
    emit();
    await act(async () => old.resolve(99));
    await screen.findByText("2");
    expect(screen.queryByText("99")).toBeNull();
  });
  it("closed panel fetches count only; open preserves count ownership", async () => {
    render(<NotificationCenter />);
    await screen.findByText("2");
    const count = deferred<number>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(count.promise);
    emit();
    await flush();
    expect(notificationsApi.list).not.toHaveBeenCalled();
    open();
    await screen.findByText("Assigned card");
    await act(async () => count.resolve(6));
    expect(screen.getByText("6 unread")).toBeTruthy();
  });
  it("count failure leaves REST panel and actions usable", async () => {
    vi.mocked(notificationsApi.getUnreadCount).mockRejectedValueOnce(new Error("fixture"));
    render(<NotificationCenter />);
    open();
    await screen.findByText("Assigned card");
    fireEvent.click(row());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
  });
  it.each(["patch", "target", "retry"])(
    "same-user relogin cancels old %s and listener",
    async (stage) => {
      const patch = deferred<void>();
      const target = deferred<KanbanCard>();
      if (stage === "patch")
        vi.mocked(notificationsApi.markRead).mockReturnValueOnce(patch.promise);
      else if (stage === "target")
        vi.mocked(cardApi.getCardById).mockReturnValueOnce(target.promise);
      else
        vi.mocked(cardApi.getCardById)
          .mockRejectedValueOnce(new ApiError("fixture", "TEMPORARY", 503))
          .mockReturnValueOnce(target.promise);
      await mount();
      const listener = fake.listeners.values().next().value;
      fireEvent.click(row());
      if (stage === "retry")
        fireEvent.click(await screen.findByRole("menuitem", { name: "Retry verification" }));
      else await flush();
      act(() => {
        useAuthStore.getState().clearAuth();
        login();
      });
      await flush();
      const calls = vi.mocked(notificationsApi.getUnreadCount).mock.calls.length;
      await act(async () => {
        listener?.({ event: "NOTIFICATION_CREATED" });
        if (stage === "patch") patch.resolve();
        else target.reject(new ApiError("old", "DENIED", 404));
      });
      expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(calls);
      expect(fake.navigate).not.toHaveBeenCalled();
      expect(screen.queryByText(unavailable)).toBeNull();
      expect(screen.queryByRole("menuitem", { name: "Retry verification" })).toBeNull();
      expect(fake.error).not.toHaveBeenCalled();
    }
  );
  it("same-user token refresh preserves pending REST activation", async () => {
    const pending = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById).mockReturnValueOnce(pending.promise);
    await mount();
    fireEvent.click(row());
    await flush();
    act(() => login());
    await act(async () => pending.resolve(card()));
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
  });
  it("old mutation finally cannot release a new-session barrier", async () => {
    const old = deferred<void>();
    const current = deferred<void>();
    vi.mocked(notificationsApi.markRead)
      .mockReturnValueOnce(old.promise)
      .mockReturnValueOnce(current.promise);
    await mount();
    fireEvent.click(row());
    act(() => {
      useAuthStore.getState().clearAuth();
      login();
    });
    await flush();
    open();
    await screen.findByText("Assigned card");
    fireEvent.click(row());
    await act(async () => old.resolve());
    const calls = vi.mocked(notificationsApi.getUnreadCount).mock.calls.length;
    emit();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(calls);
    expect(screen.getByRole("button", { name: "Mark all read" }).hasAttribute("disabled")).toBe(
      true
    );
    await act(async () => current.resolve());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
  });
  it("unmount removes listeners and cancels target navigation", async () => {
    const pending = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById).mockReturnValueOnce(pending.promise);
    const view = await mount();
    fireEvent.click(row());
    await flush();
    view.unmount();
    await act(async () => pending.resolve(card()));
    expect(fake.navigate).not.toHaveBeenCalled();
    expect(fake.listeners.size).toBe(0);
  });
  it("same-user relogin discards old count/list/error/finally", async () => {
    await mount();
    const count = deferred<number>();
    const items = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(count.promise);
    vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
    emit();
    await flush();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(5);
    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ message: "New session row" })])
    );
    act(() => {
      useAuthStore.getState().clearAuth();
      login();
    });
    await flush();
    open();
    await screen.findByText("New session row");
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(3);
    await act(async () => {
      count.resolve(99);
      items.reject(new Error("old session"));
    });
    expect(screen.getByText("5 unread")).toBeTruthy();
    expect(screen.getByText("New session row")).toBeTruthy();
    expect(screen.queryByText("Assigned card")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Retry notifications" })).toBeNull();
  });
  it("account switch suppresses pending target and clears old rows", async () => {
    const pending = deferred<KanbanCard>();
    vi.mocked(cardApi.getCardById).mockReturnValueOnce(pending.promise);
    await mount();
    fireEvent.click(row());
    await flush();
    act(() => login("u2"));
    await act(async () => pending.resolve(card()));
    expect(fake.navigate).not.toHaveBeenCalled();
    expect(screen.queryByText("Assigned card")).toBeNull();
  });
  it("auth clear during failed refresh cancels target rather than showing unavailable", async () => {
    vi.mocked(cardApi.getCardById).mockImplementationOnce(async () => {
      useAuthStore.getState().clearAuth();
      throw new ApiError("fixture", "REFRESH_FAILED", 401);
    });
    await mount();
    fireEvent.click(row());
    await flush();
    expect(fake.navigate).not.toHaveBeenCalled();
    expect(screen.queryByText(unavailable)).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Retry verification" })).toBeNull();
    expect(screen.queryByText("Assigned card")).toBeNull();
  });
  it("read-all records receipts for known rows despite a later stale unread DTO", async () => {
    await mount();
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await flush();
    fireEvent.click(row());
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledTimes(1));
    expect(notificationsApi.markRead).not.toHaveBeenCalled();
    expect(notificationsApi.markAllRead).toHaveBeenCalledTimes(1);
    expect(screen.getByText("2 unread")).toBeTruthy();
  });
  it("Board-only retry reads a fresh Board and no Card/Lists", async () => {
    vi.mocked(boardApi.getBoard).mockRejectedValueOnce(new ApiError("fixture", "TEMPORARY", 503));
    await mount([notification({ cardId: null, boardId: "b1" })]);
    fireEvent.click(row());
    fireEvent.click(await screen.findByRole("menuitem", { name: "Retry verification" }));
    await waitFor(() => expect(fake.navigate).toHaveBeenCalledWith("/boards/b1"));
    expect(boardApi.getBoard).toHaveBeenCalledTimes(2);
    expect(cardApi.getCardById).not.toHaveBeenCalled();
    expect(listApi.getBoardLists).not.toHaveBeenCalled();
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
  });
  it("Retry re-reads a moved same-Board Card and rejects its archived List", async () => {
    vi.mocked(listApi.getBoardLists).mockRejectedValueOnce(new ApiError("fixture", "TEMPORARY", 0));
    await mount();
    fireEvent.click(row());
    const retry = await screen.findByRole("menuitem", { name: "Retry verification" });
    vi.mocked(cardApi.getCardById).mockResolvedValue(card({ listId: "l2" }));
    vi.mocked(listApi.getBoardLists).mockResolvedValue([list({ id: "l2", status: "ARCHIVED" })]);
    fireEvent.click(retry);
    await screen.findByText(unavailable);
    expect(fake.navigate).not.toHaveBeenCalled();
    expect(cardApi.getCardById).toHaveBeenCalledTimes(2);
    expect(notificationsApi.markRead).toHaveBeenCalledTimes(1);
  });
  it("list failure has manual retry and count reads do not cancel the list", async () => {
    vi.mocked(notificationsApi.list).mockRejectedValueOnce(new Error("fixture"));
    vi.mocked(notificationsApi.getUnreadCount).mockRejectedValueOnce(new Error("fixture"));
    render(<NotificationCenter />);
    open();
    const retry = await screen.findByRole("menuitem", { name: "Retry notifications" });
    const items = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
    fireEvent.click(retry);
    await flush();
    fireEvent.click(screen.getByRole("menuitem", { name: "Retry count" }));
    await flush();
    await act(async () => items.resolve(page()));
    expect(screen.getByText("Assigned card")).toBeTruthy();
    expect(screen.getByText("2 unread")).toBeTruthy();
  });
  it("panel close/open invalidates old list loading ownership", async () => {
    vi.mocked(notificationsApi.list).mockResolvedValueOnce(page([]));
    render(<NotificationCenter />);
    await screen.findByText("2");
    open();
    await screen.findByText("You’re all caught up.");
    const old = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.list).mockReturnValueOnce(old.promise);
    emit();
    await flush();
    fireEvent.keyDown(screen.getByRole("menu"), { key: "Escape" });
    await flush();
    open();
    await flush();
    expect(notificationsApi.list).toHaveBeenCalledTimes(2);
    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ message: "Current reopened row" })])
    );
    await act(async () => old.resolve(page([notification({ message: "Closed panel old row" })])));
    expect(screen.queryByText("Closed panel old row")).toBeNull();
    expect(await screen.findByText("Current reopened row")).toBeTruthy();
    expect(notificationsApi.list).toHaveBeenCalledTimes(3);
  });
  it("invalidation during post-mutation reconciliation cancels that entire read epoch", async () => {
    await mount();
    const count = deferred<number>();
    const items = deferred<ReturnType<typeof page>>();
    vi.mocked(notificationsApi.getUnreadCount).mockReturnValueOnce(count.promise);
    vi.mocked(notificationsApi.list).mockReturnValueOnce(items.promise);
    fireEvent.click(screen.getByRole("button", { name: "Mark all read" }));
    await flush();
    vi.mocked(notificationsApi.getUnreadCount).mockResolvedValue(7);
    vi.mocked(notificationsApi.list).mockResolvedValue(
      page([notification({ message: "Newest reconcile" })])
    );
    emit();
    await flush();
    expect(notificationsApi.getUnreadCount).toHaveBeenCalledTimes(2);
    expect(notificationsApi.list).toHaveBeenCalledTimes(2);
    await act(async () => {
      count.reject(new Error("old"));
      items.resolve(page([notification({ message: "Old reconcile" })]));
    });
    await screen.findByText("Newest reconcile");
    expect(screen.getByText("7 unread")).toBeTruthy();
    expect(screen.queryByText("Old reconcile")).toBeNull();
    expect(screen.queryByRole("menuitem", { name: "Retry count" })).toBeNull();
  });
  it.each(["read", "read-all", "delete"] as const)(
    "rejects a saved old-render %s action during batched same-user relogin",
    async (kind) => {
      await mount();
      const target =
        kind === "read"
          ? row()
          : screen.getByRole("button", {
              name: kind === "read-all" ? "Mark all read" : "Delete notification: Assigned card",
            });
      act(() => {
        useAuthStore.getState().clearAuth();
        login();
        fireEvent.click(target);
      });
      await flush();
      expect(notificationsApi.markRead).not.toHaveBeenCalled();
      expect(notificationsApi.markAllRead).not.toHaveBeenCalled();
      expect(notificationsApi.remove).not.toHaveBeenCalled();
      expect(cardApi.getCardById).not.toHaveBeenCalled();
      expect(fake.navigate).not.toHaveBeenCalled();
    }
  );
  it("preserves the unauthenticated empty panel without requesting private data", async () => {
    useAuthStore.getState().clearAuth();
    render(<NotificationCenter />);
    open();
    expect(await screen.findByRole("heading", { name: "Notifications" })).toBeTruthy();
    expect(screen.getByText("You’re all caught up.")).toBeTruthy();
    expect(notificationsApi.getUnreadCount).not.toHaveBeenCalled();
    expect(notificationsApi.list).not.toHaveBeenCalled();
    expect(notificationsApi.markRead).not.toHaveBeenCalled();
  });
  it("renders the bell trigger without horizontal size=md padding squeezing the icon", async () => {
    render(<NotificationCenter />);
    const trigger = screen.getByRole("button", { name: "Notifications" });
    expect(trigger.className).toContain("p-0");
    expect(trigger.className).toContain("h-9");
    expect(trigger.className).toContain("w-9");
  });
});
