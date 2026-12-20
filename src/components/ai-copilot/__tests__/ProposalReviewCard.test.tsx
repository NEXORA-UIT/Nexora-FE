import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AiProposalSummary, BoardMember, KanbanCard, KanbanList } from "@/types";
import { ProposalReviewCard } from "../ProposalReviewCard";

const lists: KanbanList[] = [
  {
    id: "list-todo",
    boardId: "b-1",
    name: "To Do",
    category: "TODO",
    position: 1,
    status: "ACTIVE",
    cards: [],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "list-done",
    boardId: "b-1",
    name: "Done",
    category: "DONE",
    position: 2,
    status: "ACTIVE",
    cards: [],
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  },
];

const members: BoardMember[] = [
  { id: "u-1", name: "Alice PM", initials: "AP", role: "PM" },
  { id: "u-2", name: "Bob Dev", initials: "BD", role: "MEMBER" },
];

const cards: KanbanCard[] = [
  {
    id: "c-1",
    boardId: "b-1",
    listId: "list-todo",
    title: "Implement Login",
    code: "CARD-001",
    position: 1,
    priority: "HIGH",
    status: "ACTIVE",
    labels: [],
    assignees: [],
    tasksCount: 0,
    completedTasksCount: 0,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  },
  {
    id: "c-2",
    boardId: "b-1",
    listId: "list-todo",
    title: "Setup DB",
    code: "CARD-002",
    position: 2,
    priority: "MEDIUM",
    status: "ACTIVE",
    labels: [],
    assignees: [],
    tasksCount: 0,
    completedTasksCount: 0,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
  },
];

function makeProposal(overrides: Partial<AiProposalSummary> = {}): AiProposalSummary {
  return {
    id: "prop-1",
    boardId: "b-1",
    conversationId: "conv-1",
    requestedBy: "u-1",
    actionType: "CREATE_CARD",
    status: "PENDING",
    summary: "Create login task",
    reason: "Sprint 12 auth goal",
    assignmentWarning: "Bob has 6 active tasks",
    payloadJson: {
      title: "Build Auth",
      description: "JWT login",
      priority: "HIGH",
      listId: "list-todo",
      assigneeIds: ["u-2"],
    },
    expiresAt: "2099-01-01T00:00:00.000Z",
    createdAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("ProposalReviewCard", () => {
  it("renders reason, assignmentWarning, and omits editedPayload on unchanged 1-click Approve", () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={vi.fn()}
      />
    );

    expect(screen.getByText("Create Card")).toBeDefined();
    expect(screen.getByText("Sprint 12 auth goal")).toBeDefined();
    expect(screen.getByText("Bob has 6 active tasks")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));
    expect(onDecide).toHaveBeenCalledWith("APPROVE", undefined);
  });

  it("expands editor on Edit click and submits editedPayload; supports inline Reject confirmation", () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    render(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Edit$/i }));
    const titleInput = screen.getByLabelText(/Title/i) as HTMLInputElement;
    fireEvent.change(titleInput, { target: { value: "Build OAuth Auth" } });

    fireEvent.click(screen.getByRole("button", { name: /^Approve$/i }));
    expect(onDecide).toHaveBeenCalledWith(
      "APPROVE",
      expect.objectContaining({ title: "Build OAuth Auth", listId: "list-todo", priority: "HIGH" })
    );

    // Inline Reject confirmation
    fireEvent.click(screen.getByRole("button", { name: /^Reject$/i }));
    expect(screen.getByRole("button", { name: /Confirm Reject/i })).toBeDefined();
    expect(onDecide).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: /Confirm Reject/i }));
    expect(onDecide).toHaveBeenCalledWith("REJECT", undefined);
  });

  it("supports partial batch approval across CREATE_CARDS_BATCH, BREAKDOWN_CARD_TASKS, and LINK_DEPENDENCIES", () => {
    const onDecide = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(
      <ProposalReviewCard
        proposal={makeProposal({
          actionType: "CREATE_CARDS_BATCH",
          payloadJson: {
            items: [
              { title: "Batch A", priority: "LOW" },
              { title: "Batch B", priority: "HIGH" },
            ],
          },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={vi.fn()}
      />
    );

    const checkboxes = screen.getAllByRole("checkbox");
    fireEvent.click(checkboxes[0]); // uncheck Batch A
    fireEvent.click(screen.getByRole("button", { name: /Approve Selected \(1\/2\)/i }));
    expect(onDecide).toHaveBeenCalledWith("APPROVE", {
      items: [{ title: "Batch B", priority: "HIGH" }],
    });

    // Unchecking all disables Approve
    fireEvent.click(checkboxes[1]);
    expect(
      (screen.getByRole("button", { name: /Approve Selected \(0\/2\)/i }) as HTMLButtonElement)
        .disabled
    ).toBe(true);

    // BREAKDOWN_CARD_TASKS
    rerender(
      <ProposalReviewCard
        proposal={makeProposal({
          id: "prop-bd",
          actionType: "BREAKDOWN_CARD_TASKS",
          payloadJson: { cardId: "c-1", tasks: ["Task A", "Task B"] },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText(/CARD-001/)).toBeDefined();

    // LINK_DEPENDENCIES
    rerender(
      <ProposalReviewCard
        proposal={makeProposal({
          id: "prop-link",
          actionType: "LINK_DEPENDENCIES",
          payloadJson: { cardId: "c-1", dependsOnCardIds: ["c-2"] },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText(/CARD-002/)).toBeDefined();
  });

  it("renders remaining action types (RESCHEDULE_CARD, REASSIGN_CARD, MOVE_CARD) with DONE hint", () => {
    const { rerender } = render(
      <ProposalReviewCard
        proposal={makeProposal({
          actionType: "RESCHEDULE_CARD",
          payloadJson: { cardId: "c-1", startDate: "2026-12-20", dueDate: "2026-12-30" },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText("Reschedule Card")).toBeDefined();

    rerender(
      <ProposalReviewCard
        proposal={makeProposal({
          actionType: "REASSIGN_CARD",
          payloadJson: { cardId: "c-1", assigneeIds: ["u-2"] },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText("Reassign Card")).toBeDefined();
    expect(screen.getByText(/Bob Dev/)).toBeDefined();

    rerender(
      <ProposalReviewCard
        proposal={makeProposal({
          actionType: "MOVE_CARD",
          payloadJson: { cardId: "c-1", targetListId: "list-done" },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText("Move Card")).toBeDefined();
    expect(screen.getByText(/upstream dependencies/i)).toBeDefined();
  });

  it("fails closed while role is resolving and renders Member read-only notice", () => {
    const { rerender } = render(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={false}
        roleResolved={false}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText(/Checking permissions/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();

    rerender(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={false}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText(/Only board Owners or PMs/i)).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();
  });

  it("shows replay, decisionResultJson link, OCC conflict refresh, expired lock, retry, and kill-switch banners", () => {
    const onRefresh = vi.fn();
    const onOpenCard = vi.fn();
    const onDecide = vi.fn().mockResolvedValue(undefined);

    const { rerender } = render(
      <ProposalReviewCard
        proposal={makeProposal({
          status: "APPROVED",
          decisionResultJson: { card: { id: "c-1", cardKey: "CARD-001", title: "Login" } },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        isReplay={true}
        onDecide={onDecide}
        onRefresh={onRefresh}
        onOpenCard={onOpenCard}
      />
    );
    expect(screen.getByText(/idempotent replay/i)).toBeDefined();
    expect(screen.getByText(/Created CARD-001: Login/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Open card/i }));
    expect(onOpenCard).toHaveBeenCalledWith("c-1");

    // OCC_CONFLICT banner with Refresh Proposals button
    rerender(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        error={{
          kind: "OCC_CONFLICT",
          message: "Card changed on board",
          status: 409,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: false,
        }}
        onDecide={onDecide}
        onRefresh={onRefresh}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /Refresh Proposals/i }));
    expect(onRefresh).toHaveBeenCalled();

    // Retryable network error shows Retry button
    rerender(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        error={{
          kind: "NETWORK_ERROR",
          message: "Connection lost",
          status: 0,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: true,
        }}
        onDecide={onDecide}
        onRefresh={onRefresh}
      />
    );
    fireEvent.click(screen.getByRole("button", { name: /^Retry$/i }));
    expect(onDecide).toHaveBeenCalledWith("APPROVE", undefined);

    // Expired TTL locks actions
    rerender(
      <ProposalReviewCard
        proposal={makeProposal({ expiresAt: "2020-01-01T00:00:00.000Z" })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={onDecide}
        onRefresh={onRefresh}
      />
    );
    expect(screen.getByText("EXPIRED")).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();

    // Kill-Switch hides/locks actions
    rerender(
      <ProposalReviewCard
        proposal={makeProposal()}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        aiDisabledMessage="AI maintenance active"
        onDecide={onDecide}
        onRefresh={onRefresh}
      />
    );
    expect(screen.getByText(/AI maintenance active/)).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();
  });

  it("uses editedPayload for APPROVED cards and hides empty (Untitled card) fallback rows", () => {
    const { rerender } = render(
      <ProposalReviewCard
        proposal={makeProposal({
          status: "APPROVED",
          payloadJson: { title: "Original Title", priority: "LOW" },
          editedPayload: { title: "Edited Approved Title", priority: "URGENT" },
          decisionResultJson: { card: { id: "c-1", cardKey: "CARD-001", title: "Edited Approved Title" } },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.getByText("Edited Approved Title")).toBeDefined();
    expect(screen.queryByText("Original Title")).toBeNull();

    rerender(
      <ProposalReviewCard
        proposal={makeProposal({
          status: "APPROVED",
          payloadJson: {},
          decisionResultJson: { card: { id: "c-9", cardKey: "CARD-009", title: "Test card" } },
        })}
        lists={lists}
        members={members}
        cards={cards}
        canDecide={true}
        roleResolved={true}
        onDecide={vi.fn()}
        onRefresh={vi.fn()}
      />
    );
    expect(screen.queryByText("(Untitled card)")).toBeNull();
    expect(screen.getByText(/Created CARD-009: Test card/)).toBeDefined();
  });
});
