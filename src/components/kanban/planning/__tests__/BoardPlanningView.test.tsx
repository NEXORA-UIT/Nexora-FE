import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, waitFor, fireEvent } from "@testing-library/react";
import { BoardPlanningView } from "../BoardPlanningView";
import { boardApi, cardApi } from "@/apis";
import type { KanbanList, BoardDashboard, KanbanCard } from "@/types";

describe("BoardPlanningView Integration Component", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(cardApi, "getCardDependencies").mockResolvedValue([]);
  });

  const mockCard1: KanbanCard = {
    id: "card-1",
    boardId: "board-1",
    listId: "list-1",
    title: "Setup Auth",
    code: "CARD-1",
    position: 1024,
    status: "ACTIVE",
    priority: "HIGH",
    assignees: [],
    labels: [],
    tasksCount: 0,
    completedTasksCount: 0,
    dependencies: [],
    createdAt: "2026-10-09T08:00:00.000Z",
    updatedAt: "2026-10-09T08:00:00.000Z",
  };

  const mockCard2: KanbanCard = {
    id: "card-2",
    boardId: "board-1",
    listId: "list-2",
    title: "User Profile",
    code: "CARD-2",
    position: 2048,
    status: "ACTIVE",
    priority: "MEDIUM",
    assignees: [],
    labels: [],
    tasksCount: 0,
    completedTasksCount: 0,
    dependencies: [],
    createdAt: "2026-10-09T08:00:00.000Z",
    updatedAt: "2026-10-09T08:00:00.000Z",
  };

  const mockLists: KanbanList[] = [
    {
      id: "list-1",
      boardId: "board-1",
      name: "To Do",
      category: "TODO",
      position: 1024,
      status: "ACTIVE",
      cards: [mockCard1],
      createdAt: "2026-10-09T08:00:00.000Z",
      updatedAt: "2026-10-09T08:00:00.000Z",
    },
    {
      id: "list-2",
      boardId: "board-1",
      name: "Done",
      category: "DONE",
      position: 2048,
      status: "ACTIVE",
      cards: [mockCard2],
      createdAt: "2026-10-09T08:00:00.000Z",
      updatedAt: "2026-10-09T08:00:00.000Z",
    },
  ];

  it("renders live metrics and hydrates dependencies without refetching dashboard on list filter change", async () => {
    const liveMetrics: BoardDashboard = {
      totalCards: 20,
      completedCards: 10,
      inProgressCards: 5,
      todoCards: 5,
      overdueCards: 0,
      completionRate: 50,
    };
    const dashboardSpy = vi
      .spyOn(boardApi, "getBoardDashboard")
      .mockResolvedValue(liveMetrics);
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation(async (cardId) =>
      cardId === "card-2"
        ? [
            {
              id: "dep-1",
              cardId: "card-2",
              prerequisiteCardId: "card-1",
              prerequisiteCode: "CARD-1",
              prerequisiteTitle: "Setup Auth",
              prerequisiteStatus: "TODO",
              isCompleted: false,
            },
          ]
        : []
    );

    const { rerender } = render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        onCardClick={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("50%")).toBeDefined();
      expect(screen.getByText(/10 of 20 cards completed/i)).toBeDefined();
      expect(screen.getByText("Blocked by (1)")).toBeDefined();
    });
    expect(dashboardSpy).toHaveBeenCalledTimes(1);

    // Simulating board search typing: `lists` shrinks to [DONE], `allLists` stays full
    rerender(
      <BoardPlanningView
        boardId="board-1"
        lists={[mockLists[1]]}
        allLists={mockLists}
        hasActiveFilter={true}
        onCardClick={vi.fn()}
      />
    );

    expect(dashboardSpy).toHaveBeenCalledTimes(1);
    expect(screen.getAllByText("Filtered view").length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/10 of 20 cards completed/i)).toBeDefined();
  });

  it("shows error banner, Estimated fallback, and recovers on Retry when getBoardDashboard fails", async () => {
    vi.spyOn(boardApi, "getBoardDashboard")
      .mockRejectedValueOnce(new Error("Network offline"))
      .mockResolvedValueOnce({
        totalCards: 10,
        completedCards: 8,
        inProgressCards: 1,
        todoCards: 1,
        overdueCards: 0,
        completionRate: 80,
      });

    render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        onCardClick={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByRole("alert")).toBeDefined();
      expect(screen.getByText("Estimated")).toBeDefined();
      expect(screen.getByText(/1 of 2 cards completed/i)).toBeDefined();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.getByText("80%")).toBeDefined();
      expect(screen.queryByText("Estimated")).toBeNull();
    });
  });

  it("triggers onCardClick with full card object when clicking a hydrated dependency chip", async () => {
    vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue({
      totalCards: 2,
      completedCards: 1,
      inProgressCards: 0,
      todoCards: 1,
      overdueCards: 0,
      completionRate: 50,
    });
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation(async (cardId) =>
      cardId === "card-2"
        ? [
            {
              id: "dep-1",
              cardId: "card-2",
              prerequisiteCardId: "card-1",
              prerequisiteCode: "CARD-1",
              prerequisiteTitle: "Setup Auth",
              prerequisiteStatus: "TODO",
              isCompleted: false,
            },
          ]
        : []
    );

    const handleCardClick = vi.fn();
    render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        onCardClick={handleCardClick}
      />
    );

    await waitFor(() => {
      expect(screen.getAllByText("Setup Auth").length).toBeGreaterThanOrEqual(1);
    });

    const cardButton = screen.getAllByText("Setup Auth")[0].closest("button");
    expect(cardButton).not.toBeNull();
    fireEvent.click(cardButton!);
    expect(handleCardClick).toHaveBeenCalledWith(expect.objectContaining({ id: "card-1" }));
  });

  it("shows partial failure banner with Retry when a card dependency request fails", async () => {
    vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue({
      totalCards: 2,
      completedCards: 1,
      inProgressCards: 0,
      todoCards: 1,
      overdueCards: 0,
      completionRate: 50,
    });
    const depsSpy = vi
      .spyOn(cardApi, "getCardDependencies")
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(new Error("429"))
      .mockResolvedValue([]);

    render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        onCardClick={vi.fn()}
      />
    );

    await waitFor(() => {
    expect(screen.getByText(/Could not load dependencies for 1 card/i)).toBeDefined();
    expect(screen.getByText(/Dependency status could not be verified/i)).toBeDefined();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.queryByRole("status")).toBeNull();
    });
    expect(depsSpy).toHaveBeenCalledTimes(4);
  });

  it("keeps remaining dependency links on DELETE 200 -> GET refresh failure and recovers on Retry", async () => {
    vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue({
      totalCards: 2,
      completedCards: 1,
      inProgressCards: 0,
      todoCards: 1,
      overdueCards: 0,
      completionRate: 50,
    });
    const depsSpy = vi
      .spyOn(cardApi, "getCardDependencies")
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "dep-1",
          cardId: "card-2",
          prerequisiteCardId: "card-1",
          prerequisiteCode: "CARD-1",
          prerequisiteTitle: "Setup Auth",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
        {
          id: "dep-2",
          cardId: "card-2",
          prerequisiteCardId: "card-3",
          prerequisiteCode: "CARD-3",
          prerequisiteTitle: "Setup DB",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ])
      .mockRejectedValueOnce(new Error("refresh failed"))
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([
        {
          id: "dep-2",
          cardId: "card-2",
          prerequisiteCardId: "card-3",
          prerequisiteCode: "CARD-3",
          prerequisiteTitle: "Setup DB",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ]);

    const onDelete = vi.fn().mockResolvedValue(undefined);
    render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        canManageDependencies={true}
        onCardClick={vi.fn()}
        onDeleteDependency={onDelete}
      />
    );

    await waitFor(() => {
      expect(screen.getByText("Blocked by (2)")).toBeDefined();
    });

    fireEvent.click(
      screen.getByRole("button", { name: /Unlink prerequisite CARD-1 from CARD-2/i })
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));

    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith("card-2", "dep-1");
      // Only dep-1 was dropped locally; dep-2 MUST remain visible and partial failure banner shown.
      expect(screen.getByText("Blocked by (1)")).toBeDefined();
      expect(screen.getAllByText("Setup DB").length).toBeGreaterThanOrEqual(1);
      expect(screen.getByText(/Could not load dependencies for 1 card/i)).toBeDefined();
      expect(screen.queryByText("All scheduled cards are on track")).toBeNull();
    });

    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));
    await waitFor(() => {
      expect(screen.queryByText(/Could not load dependencies/i)).toBeNull();
      expect(screen.getByText("Blocked by (1)")).toBeDefined();
    });
    expect(depsSpy).toHaveBeenCalledTimes(5);
  });

  it("derives filtered warnings against allLists even when prerequisite card is filtered out", async () => {
    vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue({
      totalCards: 2,
      completedCards: 1,
      inProgressCards: 0,
      todoCards: 1,
      overdueCards: 0,
      completionRate: 50,
    });
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation(async (cardId) =>
      cardId === "card-2"
        ? [
            {
              id: "dep-1",
              cardId: "card-2",
              prerequisiteCardId: "card-1",
              prerequisiteCode: "CARD-1",
              prerequisiteTitle: "Setup Auth",
              prerequisiteStatus: "TODO",
              isCompleted: false,
            },
          ]
        : []
    );

    render(
      <BoardPlanningView
        boardId="board-1"
        lists={[mockLists[1]]} // only card-2 visible; prereq card-1 filtered out
        allLists={mockLists}
        hasActiveFilter={true}
        onCardClick={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(
        screen.getByText(/Blocked by incomplete prerequisite CARD-1/i)
      ).toBeDefined();
    });
  });

  it("keeps unverified dependency state while Retry GET is pending instead of showing 'All scheduled cards are on track'", async () => {
    vi.spyOn(boardApi, "getBoardDashboard").mockResolvedValue({
      totalCards: 2,
      completedCards: 1,
      inProgressCards: 0,
      todoCards: 1,
      overdueCards: 0,
      completionRate: 50,
    });
    const retryResolvers: Array<(val: []) => void> = [];
    let callCount = 0;
    vi.spyOn(cardApi, "getCardDependencies").mockImplementation(() => {
      callCount += 1;
      if (callCount === 1) return Promise.resolve([]);
      if (callCount === 2) return Promise.reject(new Error("429"));
      return new Promise((resolve) => {
        retryResolvers.push(resolve);
      });
    });

    render(
      <BoardPlanningView
        boardId="board-1"
        lists={mockLists}
        allLists={mockLists}
        onCardClick={vi.fn()}
      />
    );

    await waitFor(() => {
      expect(screen.getByText(/Dependency status could not be verified/i)).toBeDefined();
    });

    // Click Retry while GET stays pending
    fireEvent.click(screen.getByRole("button", { name: /Retry/i }));

    await waitFor(() => {
      expect(screen.getByText(/Syncing links/i)).toBeDefined();
    });
    // MUST NOT flash green "All scheduled cards are on track" while Retry is still in flight!
    expect(screen.queryByText("All scheduled cards are on track")).toBeNull();
    expect(screen.getByText(/Dependency status could not be verified/i)).toBeDefined();

    // Now finish all Retry calls with 0 failures -> transitions cleanly to on-track
    for (const resolve of retryResolvers) resolve([]);
    await waitFor(() => {
      expect(screen.getByText("All scheduled cards are on track")).toBeDefined();
      expect(screen.queryByText(/Dependency status could not be verified/i)).toBeNull();
    });
  });
});
