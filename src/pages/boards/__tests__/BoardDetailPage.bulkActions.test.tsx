import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { BoardDetailPage } from "../BoardDetailPage";
import { cardApi } from "@/apis/card.api";
import { workspaceApi } from "@/apis/workspace.api";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import * as hooksModule from "@/hooks";
import type {
  BoardCardFilters,
  BoardDetail,
  KanbanCard,
  KanbanList,
  ListWorkspaceMembersResponse,
} from "@/types";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    info: vi.fn(),
    warning: vi.fn(),
    error: vi.fn(),
  },
}));

vi.mock("@/components/kanban/BoardCalendar", () => ({
  BoardCalendar: () => <div data-testid="board-calendar">Calendar</div>,
}));
vi.mock("@/components/kanban/BoardPlanningView", () => ({
  BoardPlanningView: () => <div data-testid="board-planning">Planning</div>,
}));
vi.mock("@/components/kanban/CardDetailDrawer", () => ({
  CardDetailDrawer: () => <div data-testid="card-drawer">Drawer</div>,
}));

const defaultFilters: BoardCardFilters = {
  statusGroup: "ALL",
  priority: "ALL",
  assigneeIds: [],
  dueDate: "ALL",
  labelIds: [],
};

const card1: KanbanCard = {
  id: "card-1",
  boardId: "board-101",
  listId: "list-todo",
  code: "NX-1",
  title: "First card",
  priority: "LOW",
  position: 1024,
  status: "ACTIVE",
  assignees: [{ id: "user-alice", name: "Alice Member", initials: "AM" }],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T01:00:00.000Z",
};

const card2: KanbanCard = {
  id: "card-2",
  boardId: "board-101",
  listId: "list-todo",
  code: "NX-2",
  title: "Second card",
  priority: "MEDIUM",
  position: 2048,
  status: "ACTIVE",
  assignees: [],
  labels: [],
  tasksCount: 0,
  completedTasksCount: 0,
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T02:00:00.000Z",
};

const todoList: KanbanList = {
  id: "list-todo",
  boardId: "board-101",
  name: "To Do",
  category: "TODO",
  position: 1024,
  status: "ACTIVE",
  cards: [card1, card2],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

const baseBoard: BoardDetail = {
  id: "board-101",
  workspaceId: "ws-1",
  name: "Sprint Bulk",
  description: "Testing bulk actions",
  status: "ACTIVE",
  members: [
    { id: "user-alice", name: "Alice Member", initials: "AM", role: "MEMBER" },
    { id: "user-bob", name: "Bob Teammate", initials: "BT", role: "MEMBER" },
  ],
  labels: [],
  lists: [todoList],
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
};

function createHookReturn(
  overrides?: Partial<ReturnType<typeof hooksModule.useBoardDetail>>
): ReturnType<typeof hooksModule.useBoardDetail> {
  return {
    board: baseBoard,
    filteredLists: [todoList],
    allBoardCards: [card1, card2],
    isLoading: false,
    realtimeConnected: false,
    realtime: { isConnected: false, isJoined: false, status: "idle" },
    error: null,
    refreshError: null,
    reload: vi.fn().mockResolvedValue(undefined),
    boardRefreshVersion: 0,
    searchQuery: "",
    setSearchQuery: vi.fn(),
    cardFilters: defaultFilters,
    setCardFilters: vi.fn(),
    activeView: "board",
    setActiveView: vi.fn(),
    selectedCardId: null,
    selectedCard: null,
    handleSelectCard: vi.fn(),
    handleCloseCardDetail: vi.fn(),
    handleAddCard: vi.fn(),
    handleAddColumn: vi.fn(),
    handleCommitMoveCard: vi.fn(),
    handleUpdateBoard: vi.fn(),
    ...overrides,
  } as unknown as ReturnType<typeof hooksModule.useBoardDetail>;
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={["/boards/board-101"]}>
      <Routes>
        <Route path="/boards/:boardId" element={<BoardDetailPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("BoardDetailPage bulk actions integration", () => {
  beforeEach(() => {
    vi.clearAllMocks();

    useAuthStore.setState({
      user: {
        id: "user-alice",
        email: "alice@test.com",
        fullName: "Alice Member",
        avatarUrl: null,
        status: "ACTIVE",
        createdAt: "2026-10-01T00:00:00.000Z",
        updatedAt: "2026-10-01T00:00:00.000Z",
      },
    });

    useWorkspaceStore.setState({
      workspaces: [
        {
          id: "ws-1",
          name: "Test Workspace",
          slug: "test-workspace",
          description: "",
          teamType: "engineering",
          initials: "TW",
          status: "active",
          isFrozen: false,
        },
      ],
      activeWorkspaceId: "ws-1",
      isLoading: false,
      error: null,
      isInitialized: true,
    });

    const mockMembersRes: ListWorkspaceMembersResponse = {
      items: [
        {
          id: "mem-1",
          workspaceId: "ws-1",
          userId: "user-alice",
          role: "MEMBER",
          user: {
            id: "user-alice",
            fullName: "Alice Member",
            email: "alice@test.com",
            status: "ACTIVE",
          },
          createdAt: "2026-10-01T00:00:00.000Z",
          updatedAt: "2026-10-01T00:00:00.000Z",
          endedAt: null,
        },
      ],
    };
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue(mockMembersRes);
  });

  it("selects 2 cards, executes PRIORITY bulk update, reloads, distinguishes skipped toast, and clears selection", async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(createHookReturn({ reload }));
    const bulkSpy = vi.spyOn(cardApi, "bulkUpdateCards").mockResolvedValue({
      action: "PRIORITY",
      succeeded: [
        { cardId: "card-1", updatedAt: "2026-10-01T03:00:00.000Z" },
        { cardId: "card-2", updatedAt: "2026-10-01T02:00:00.000Z", skipped: true },
      ],
      failed: [],
    });

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-2/i }));

    expect(screen.getByText(/2 selected/i)).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: /Select NX-1/i }).closest('[aria-disabled="true"]')
    ).toBeNull();

    // Unassignable dropdown lists only Alice (assigned to card-1), not Bob
    const unassignSelect = screen.getByLabelText(/Unassign member from selected cards/i);
    expect(unassignSelect.querySelector('option[value="user-alice"]')).not.toBeNull();
    expect(unassignSelect.querySelector('option[value="user-bob"]')).toBeNull();

    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });

    await waitFor(() => {
      expect(bulkSpy).toHaveBeenCalledWith("board-101", {
        action: "PRIORITY",
        priority: "HIGH",
        items: [
          { cardId: "card-1", updatedAt: card1.updatedAt },
          { cardId: "card-2", updatedAt: card2.updatedAt },
        ],
      });
    });

    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });
    expect(toast.success).toHaveBeenCalledWith("Updated 1 card(s), 1 unchanged.");
    expect(screen.queryByRole("toolbar", { name: /Bulk card actions/i })).toBeNull();
  });

  it("reloads once and keeps only failed cards selected on partial failure", async () => {
    const reload = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(createHookReturn({ reload }));
    vi.spyOn(cardApi, "bulkUpdateCards").mockResolvedValue({
      action: "MOVE",
      succeeded: [{ cardId: "card-1", updatedAt: "2026-10-01T03:00:00.000Z" }],
      failed: [
        {
          cardId: "card-2",
          code: "CARD_CONFLICT",
          message: "Card was updated by someone else",
        },
      ],
    });

    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-2/i }));

    fireEvent.change(screen.getByLabelText(/Move selected cards/i), {
      target: { value: "list-todo" },
    });

    await waitFor(() => {
      expect(reload).toHaveBeenCalledTimes(1);
    });

    expect(toast.warning).toHaveBeenCalledWith(
      expect.stringContaining("Card was updated by someone else")
    );
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("1 updated"));
    expect(toast.warning).toHaveBeenCalledWith(expect.stringContaining("1 failed"));
    expect(screen.getByText(/1 selected/i)).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: /Select NX-2/i }).getAttribute("aria-checked")
    ).toBe("true");
    expect(
      screen.getByRole("checkbox", { name: /Select NX-1/i }).getAttribute("aria-checked")
    ).toBe("false");
  });

  it("hides Select button and BulkCardActionBar on an archived board", async () => {
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(
      createHookReturn({ board: { ...baseBoard, status: "ARCHIVED" } })
    );

    renderPage();
    expect(await screen.findByRole("heading", { name: "Sprint Bulk" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Select$/i })).toBeNull();
    expect(screen.queryByRole("toolbar", { name: /Bulk card actions/i })).toBeNull();
  });

  it("ignores stale bulk action responses after switching boards", async () => {
    const reloadA = vi.fn().mockResolvedValue(undefined);
    const reloadB = vi.fn().mockResolvedValue(undefined);
    const boardBCard: KanbanCard = {
      ...card1,
      id: "card-b1",
      boardId: "board-202",
      listId: "list-b-todo",
      code: "B2-1",
      title: "Board B card",
    };
    const boardB: BoardDetail = {
      ...baseBoard,
      id: "board-202",
      name: "Board Two",
      lists: [{ ...todoList, id: "list-b-todo", boardId: "board-202", cards: [boardBCard] }],
    };

    const hookSpy = vi.spyOn(hooksModule, "useBoardDetail").mockImplementation((id) =>
      id === "board-202"
        ? createHookReturn({
            board: boardB,
            filteredLists: boardB.lists,
            allBoardCards: [boardBCard],
            reload: reloadB,
          })
        : createHookReturn({ reload: reloadA })
    );

    let resolveBoardA!: (value: Awaited<ReturnType<typeof cardApi.bulkUpdateCards>>) => void;
    vi.spyOn(cardApi, "bulkUpdateCards").mockImplementation(
      () =>
        new Promise((resolve) => {
          resolveBoardA = resolve;
        })
    );

    const { rerender } = render(
      <MemoryRouter initialEntries={["/boards/board-101"]}>
        <Routes>
          <Route path="/boards/:boardId" element={<BoardDetailPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });

    // Swap hook return to board-202 on the same mounted BoardDetailPage instance
    hookSpy.mockReturnValue(
      createHookReturn({
        board: boardB,
        filteredLists: boardB.lists,
        allBoardCards: [boardBCard],
        reload: reloadB,
      })
    );
    rerender(
      <MemoryRouter initialEntries={["/boards/board-101"]}>
        <Routes>
          <Route path="/boards/:boardId" element={<BoardDetailPage />} />
        </Routes>
      </MemoryRouter>
    );
    expect(await screen.findByRole("heading", { name: "Board Two" })).toBeTruthy();

    // On Board B, select B2-1 — controls must NOT be stuck disabled
    fireEvent.click(screen.getByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select B2-1/i }));
    expect(
      (screen.getByLabelText(/Set priority for selected cards/i) as HTMLSelectElement).disabled
    ).toBe(false);

    // Now Board A resolves with a partial failure — must NOT toast, reload, or overwrite Board B selection
    resolveBoardA({
      action: "PRIORITY",
      succeeded: [],
      failed: [{ cardId: "card-1", code: "CARD_CONFLICT", message: "Stale on Board A" }],
    });

    await new Promise((r) => setTimeout(r, 20));
    expect(toast.warning).not.toHaveBeenCalled();
    expect(reloadA).not.toHaveBeenCalled();
    expect(reloadB).not.toHaveBeenCalled();
    expect(
      screen.getByRole("checkbox", { name: /Select B2-1/i }).getAttribute("aria-checked")
    ).toBe("true");
  });

  it("handles all-failed reload, all-skipped info toast without reload, network error toast, and unavailable workspace context", async () => {
    // 1. All-failed still reloads once
    const reloadFail = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(createHookReturn({ reload: reloadFail }));
    vi.spyOn(cardApi, "bulkUpdateCards").mockResolvedValueOnce({
      action: "PRIORITY",
      succeeded: [],
      failed: [{ cardId: "card-1", code: "CARD_CONFLICT", message: "Conflict" }],
    });
    const view1 = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });
    await waitFor(() => expect(reloadFail).toHaveBeenCalledTimes(1));
    expect(toast.warning).toHaveBeenCalled();
    view1.unmount();

    // 2. All-skipped skips reload and fires toast.info
    const reloadSkip = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(createHookReturn({ reload: reloadSkip }));
    vi.spyOn(cardApi, "bulkUpdateCards").mockResolvedValueOnce({
      action: "PRIORITY",
      succeeded: [{ cardId: "card-1", updatedAt: card1.updatedAt, skipped: true }],
      failed: [],
    });
    const view2 = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "LOW" },
    });
    await waitFor(() =>
      expect(toast.info).toHaveBeenCalledWith("No changes needed (1 unchanged).")
    );
    expect(reloadSkip).not.toHaveBeenCalled();
    view2.unmount();

    // 3. Caught API error fires toast.error
    vi.spyOn(cardApi, "bulkUpdateCards").mockRejectedValueOnce(new Error("Network down"));
    const view3 = renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });
    await waitFor(() => expect(toast.error).toHaveBeenCalled());
    view3.unmount();

    // 4. Unavailable workspace context hides Select button (fail-closed)
    useWorkspaceStore.setState({ workspaces: [] });
    renderPage();
    expect(await screen.findByRole("heading", { name: "Sprint Bulk" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: /^Select$/i })).toBeNull();
  });

  it("preserves cards selected mid-flight when a bulk request succeeds", async () => {
    let resolveBulk!: (value: Awaited<ReturnType<typeof cardApi.bulkUpdateCards>>) => void;
    const bulkPromise = new Promise<Awaited<ReturnType<typeof cardApi.bulkUpdateCards>>>(
      (resolve) => {
        resolveBulk = resolve;
      }
    );
    const reload = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(createHookReturn({ reload }));
    vi.spyOn(cardApi, "bulkUpdateCards").mockReturnValueOnce(bulkPromise);

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });

    // Select NX-2 while NX-1 bulk request is still in flight
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-2/i }));
    expect(
      screen.getByRole("checkbox", { name: /Select NX-2/i }).getAttribute("aria-checked")
    ).toBe("true");

    resolveBulk({
      action: "PRIORITY",
      succeeded: [
        { cardId: "card-1", updatedAt: "2026-10-01T03:00:00.000Z", skipped: false },
      ],
      failed: [],
    });

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.success).toHaveBeenCalledWith("Updated 1 card(s)."));
    expect(
      screen.getByRole("checkbox", { name: /Select NX-1/i }).getAttribute("aria-checked")
    ).toBe("false");
    expect(
      screen.getByRole("checkbox", { name: /Select NX-2/i }).getAttribute("aria-checked")
    ).toBe("true");
    expect(screen.getByText(/1 selected/i)).toBeTruthy();
  });

  it("keeps both failed and mid-flight selected cards after partial failure", async () => {
    const card3: KanbanCard = {
      ...card2,
      id: "card-3",
      code: "NX-3",
      title: "Third card",
      position: 3072,
    };
    const threeCardList: KanbanList = { ...todoList, cards: [card1, card2, card3] };
    const threeCardBoard: BoardDetail = { ...baseBoard, lists: [threeCardList] };
    let resolveBulk!: (value: Awaited<ReturnType<typeof cardApi.bulkUpdateCards>>) => void;
    const bulkPromise = new Promise<Awaited<ReturnType<typeof cardApi.bulkUpdateCards>>>(
      (resolve) => {
        resolveBulk = resolve;
      }
    );
    const reload = vi.fn().mockResolvedValue(undefined);
    vi.spyOn(hooksModule, "useBoardDetail").mockReturnValue(
      createHookReturn({
        board: threeCardBoard,
        filteredLists: [threeCardList],
        allBoardCards: [card1, card2, card3],
        reload,
      })
    );
    vi.spyOn(cardApi, "bulkUpdateCards").mockReturnValueOnce(bulkPromise);

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /^Select$/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-1/i }));
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-2/i }));
    fireEvent.change(screen.getByLabelText(/Set priority for selected cards/i), {
      target: { value: "HIGH" },
    });

    // Select NX-3 while request for NX-1 + NX-2 is pending
    fireEvent.click(screen.getByRole("checkbox", { name: /Select NX-3/i }));

    resolveBulk({
      action: "PRIORITY",
      succeeded: [
        { cardId: "card-1", updatedAt: "2026-10-01T03:00:00.000Z", skipped: false },
      ],
      failed: [
        { cardId: "card-2", code: "CARD_CONFLICT", message: "Stale version" },
      ],
    });

    await waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(toast.warning).toHaveBeenCalled());
    expect(
      screen.getByRole("checkbox", { name: /Select NX-1/i }).getAttribute("aria-checked")
    ).toBe("false");
    expect(
      screen.getByRole("checkbox", { name: /Select NX-2/i }).getAttribute("aria-checked")
    ).toBe("true");
    expect(
      screen.getByRole("checkbox", { name: /Select NX-3/i }).getAttribute("aria-checked")
    ).toBe("true");
    expect(screen.getByText(/2 selected/i)).toBeTruthy();
  });
});
