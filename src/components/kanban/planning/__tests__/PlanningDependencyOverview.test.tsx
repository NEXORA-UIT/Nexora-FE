import { describe, it, expect, vi } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { PlanningDependencyOverview } from "../PlanningDependencyOverview";
import type { KanbanCard } from "@/types";

describe("PlanningDependencyOverview Component", () => {
  const mockCardsWithDeps: KanbanCard[] = [
    {
      id: "card-1",
      code: "NEX-101",
      title: "Dependent Card 1",
      listId: "list-todo",
      boardId: "board-1",
      position: 1000,
      priority: "HIGH",
      status: "ACTIVE",
      statusGroup: "TODO",
      dueDate: "2026-10-20T00:00:00.000Z",
      assignees: [],
      labels: [],
      tasksCount: 0,
      completedTasksCount: 0,
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-01T10:00:00.000Z",
      isBlocked: true,
      dependencies: [
        {
          id: "dep-1",
          cardId: "card-1",
          prerequisiteCardId: "card-2",
          prerequisiteCode: "NEX-102",
          prerequisiteTitle: "Prereq Card 2",
          prerequisiteStatus: "TODO",
          isCompleted: false,
        },
      ],
    },
    {
      id: "card-2",
      code: "NEX-102",
      title: "Prereq Card 2",
      listId: "list-todo",
      boardId: "board-1",
      position: 2000,
      priority: "MEDIUM",
      status: "ACTIVE",
      statusGroup: "TODO",
      dueDate: "2026-10-01T00:00:00.000Z", // overdue
      assignees: [],
      labels: [],
      tasksCount: 0,
      completedTasksCount: 0,
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-01T10:00:00.000Z",
      dependencies: [],
    },
    {
      id: "card-3",
      code: "NEX-103",
      title: "Standalone Card",
      listId: "list-todo",
      boardId: "board-1",
      position: 3000,
      priority: "LOW",
      status: "ACTIVE",
      statusGroup: "TODO",
      assignees: [],
      labels: [],
      tasksCount: 0,
      completedTasksCount: 0,
      createdAt: "2026-10-01T10:00:00.000Z",
      updatedAt: "2026-10-01T10:00:00.000Z",
      dependencies: [],
    },
  ];

  const categories = new Map([
    ["card-1", "TODO"],
    ["card-2", "TODO"],
    ["card-3", "TODO"],
  ]);

  it("renders two-way Blocked by and Blocking groups with accurate To Do and Overdue badges", () => {
    render(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.getByText("Blocked by (1)")).toBeDefined();
    expect(screen.getByText("Blocking (1)")).toBeDefined();
    expect(screen.getAllByText("To Do").length).toBeGreaterThanOrEqual(2);
    expect(screen.getAllByText("Overdue").length).toBeGreaterThanOrEqual(1);
    expect(screen.queryByText("In Progress")).toBeNull();
    // Standalone card with zero links is hidden from grouped overview
    expect(screen.queryByText("Standalone Card")).toBeNull();
  });

  it("hides link/unlink controls when canManage is false", () => {
    render(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={false}
        onAddDependency={vi.fn()}
        onDeleteDependency={vi.fn()}
      />
    );

    expect(screen.queryByRole("button", { name: /Link dependency/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /^Unlink/i })).toBeNull();
  });

  it("supports inline 2-step Unlink confirmation and retains confirmation on failure", async () => {
    const onDelete = vi
      .fn()
      .mockRejectedValueOnce(new Error("403"))
      .mockResolvedValueOnce(undefined);

    render(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        onDeleteDependency={onDelete}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Unlink prerequisite NEX-102 from NEX-101/i })
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(onDelete).toHaveBeenCalledWith("card-1", "dep-1");
    });
    // Still confirming after failure
    expect(screen.getByRole("button", { name: "Remove" })).toBeDefined();

    // Retry succeeds
    fireEvent.click(screen.getByRole("button", { name: "Remove" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
    });
  });

  it("lets manager link a standalone card via header Link dependency source picker", async () => {
    const onAdd = vi.fn().mockResolvedValue(undefined);
    render(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        onAddDependency={onAdd}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Link dependency/i }));
    fireEvent.click(screen.getByRole("button", { name: /Standalone Card/i }));
    // Opens AddDependencyDialog for NEX-103 -> choose NEX-102
    fireEvent.click(screen.getByRole("button", { name: /Prereq Card 2/i }));
    fireEvent.click(screen.getByRole("button", { name: /^Add dependency$/i }));

    await waitFor(() => {
      expect(onAdd).toHaveBeenCalledWith("card-3", "card-2");
    });
  });

  it("renders filtered empty state when hasActiveFilter hides all linked cards", () => {
    render(
      <PlanningDependencyOverview
        cards={[mockCardsWithDeps[2]]}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        hasActiveFilter={true}
      />
    );

    expect(screen.getByText("No dependencies match the current filter.")).toBeDefined();
  });

  it("renders empty state when no cards have dependencies", () => {
    render(
      <PlanningDependencyOverview
        cards={[mockCardsWithDeps[2]]}
        onCardClick={vi.fn()}
      />
    );

    expect(
      screen.getByText(/No dependencies defined across board cards yet/i)
    ).toBeDefined();
  });

  it("renders missing prerequisite as non-interactive Unavailable label and ignores archived dependent cards", () => {
    const withArchivedAndMissing: KanbanCard[] = [
      {
        ...mockCardsWithDeps[0],
        dependencies: [
          {
            id: "dep-missing",
            cardId: "card-1",
            prerequisiteCardId: "missing-prereq",
            prerequisiteCode: "NEX-999",
            prerequisiteTitle: "Deleted Prereq",
            prerequisiteStatus: "TODO",
            isCompleted: false,
          },
        ],
      },
      {
        ...mockCardsWithDeps[1],
        id: "card-archived",
        code: "NEX-888",
        status: "ARCHIVED",
        dependencies: [
          {
            id: "dep-archived",
            cardId: "card-archived",
            prerequisiteCardId: "card-2",
            prerequisiteCode: "NEX-102",
            prerequisiteTitle: "Prereq Card 2",
            prerequisiteStatus: "TODO",
            isCompleted: false,
          },
        ],
      },
      mockCardsWithDeps[1],
    ];

    render(
      <PlanningDependencyOverview
        cards={withArchivedAndMissing}
        allCards={withArchivedAndMissing}
        cardCategories={categories}
        onCardClick={vi.fn()}
      />
    );

    expect(screen.getByText("Dependency Relations (1)")).toBeDefined();
    expect(screen.getByText("Unavailable")).toBeDefined();
    expect(screen.queryByRole("button", { name: /Deleted Prereq/i })).toBeNull();
    expect(screen.queryByText("NEX-888")).toBeNull();
  });

  it("resets unlink confirmation when canManage flips to false", () => {
    const { rerender } = render(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        onDeleteDependency={vi.fn()}
      />
    );

    fireEvent.click(
      screen.getByRole("button", { name: /Unlink prerequisite NEX-102 from NEX-101/i })
    );
    expect(screen.getByRole("button", { name: "Remove" })).toBeDefined();

    rerender(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={false}
        onDeleteDependency={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();

    rerender(
      <PlanningDependencyOverview
        cards={mockCardsWithDeps}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        onDeleteDependency={vi.fn()}
      />
    );
    expect(screen.queryByRole("button", { name: "Remove" })).toBeNull();
  });

  it("derives live linkTargetCard while AddDependencyDialog is open and shows filtered edge counts", () => {
    const { rerender } = render(
      <PlanningDependencyOverview
        cards={[mockCardsWithDeps[2]]}
        allCards={mockCardsWithDeps}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        hasActiveFilter={true}
        onAddDependency={vi.fn().mockResolvedValue(undefined)}
      />
    );

    expect(screen.getByText("Dependency Relations (0 of 1)")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Link dependency/i }));
    fireEvent.click(screen.getByRole("button", { name: /Standalone Card/i }));
    expect(screen.getByRole("button", { name: /Prereq Card 2/i })).toBeDefined();

    const updatedCards = mockCardsWithDeps.map((c) =>
      c.id === "card-3"
        ? {
            ...c,
            dependencies: [
              {
                id: "dep-live",
                cardId: "card-3",
                prerequisiteCardId: "card-2",
                prerequisiteCode: "NEX-102",
                prerequisiteTitle: "Prereq Card 2",
                prerequisiteStatus: "TODO" as const,
                isCompleted: false,
              },
            ],
          }
        : c
    );
    rerender(
      <PlanningDependencyOverview
        cards={[updatedCards[2]]}
        allCards={updatedCards}
        cardCategories={categories}
        onCardClick={vi.fn()}
        canManage={true}
        hasActiveFilter={true}
        onAddDependency={vi.fn().mockResolvedValue(undefined)}
      />
    );

    // Newly linked prerequisite is excluded live inside the open dialog
    expect(screen.queryByRole("button", { name: /Prereq Card 2/i })).toBeNull();
  });
});
