import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { toast } from "sonner";
import { ApiError } from "@/apis/client";
import { BoardPlaybookModal } from "../BoardPlaybookModal";
import { boardPlaybookApi } from "@/apis/board-playbook.api";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
  },
}));

vi.mock("@/apis/board-playbook.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/apis/board-playbook.api")>();
  return {
    ...actual,
    boardPlaybookApi: {
      ...actual.boardPlaybookApi,
      getPlaybook: vi.fn(),
      updatePlaybook: vi.fn(),
      generateSrsPlan: vi.fn(),
    },
  };
});

const mockPlaybookResponse = {
  boardId: "board-1",
  playbookTemplate: "SOFTWARE_SCRUM" as const,
  playbookMarkdown: "# Scrum Playbook",
  presets: {
    SOFTWARE_SCRUM: {
      label: "Software Scrum",
      description: "Scrum rules",
      markdown: "# Scrum Playbook",
    },
    BACKEND_API: {
      label: "Backend API",
      description: "API rules",
      markdown: "# Backend API Playbook",
    },
    PRODUCT_LAUNCH: {
      label: "Product Launch",
      description: "Launch rules",
      markdown: "# Product Launch Playbook",
    },
  },
};

const mockProposal = {
  id: "prop-srs-1",
  actionType: "CREATE_CARD",
  status: "PENDING" as const,
  summary: "Build Auth API",
  suggestedRole: "BE_DEV" as const,
  suggestedAssigneeName: "Alice",
  payloadJson: {
    title: "Build Auth API",
    priority: "HIGH" as const,
  },
};

async function openSrsTab() {
  await screen.findByDisplayValue("# Scrum Playbook");
  const tab = screen.getByRole("tab", { name: /SRS-to-Board HITL/i });
  fireEvent.mouseDown(tab);
  fireEvent.click(tab);
}

describe("BoardPlaybookModal", () => {
  const decideProposalMock = vi.fn();
  const loadPendingProposalsMock = vi.fn().mockResolvedValue(undefined);
  const setActiveBoardIdMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    useAiCopilotStore.setState({
      activeBoardId: "board-1",
      decidingProposalIds: [],
      loadPendingProposals: loadPendingProposalsMock,
      setActiveBoardId: setActiveBoardIdMock,
      decideProposal: decideProposalMock.mockResolvedValue({
        ok: true,
        response: {
          proposal: { ...mockProposal, status: "APPROVED" },
          idempotentReplay: false,
        },
      }),
    });
    vi.mocked(boardPlaybookApi.getPlaybook).mockResolvedValue(mockPlaybookResponse);
    vi.mocked(boardPlaybookApi.generateSrsPlan).mockResolvedValue({
      conversationId: "conv-srs-1",
      playbookTemplate: "SOFTWARE_SCRUM",
      targetList: { id: "list-1", name: "To Do" },
      proposals: [mockProposal],
    });
  });

  it("loads playbook presets and saves updated playbook markdown", async () => {
    vi.mocked(boardPlaybookApi.updatePlaybook).mockResolvedValue(mockPlaybookResponse);

    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Core Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );

    expect(await screen.findByDisplayValue("# Scrum Playbook")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Backend API" }));
    expect(screen.getByDisplayValue("# Backend API Playbook")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: /Save Playbook/i }));
    await waitFor(() => {
      expect(boardPlaybookApi.updatePlaybook).toHaveBeenCalledWith("board-1", {
        playbookTemplate: "BACKEND_API",
        playbookMarkdown: "# Backend API Playbook",
      });
    });
  });

  it("hides Approve and Reject buttons when canManageBoard is false", async () => {
    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Roadmap"
        isOpen
        canManageBoard={false}
        onClose={vi.fn()}
      />
    );

    await openSrsTab();
    fireEvent.change(await screen.findByPlaceholderText(/Paste SRS requirements/i), {
      target: { value: "- Build Auth API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reject/i })).toBeNull();
  });

  it("delegates proposal decisions to useAiCopilotStore.decideProposal for board managers", async () => {
    const onBoardUpdated = vi.fn();

    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Roadmap"
        isOpen
        canManageBoard
        onClose={vi.fn()}
        onBoardUpdated={onBoardUpdated}
      />
    );

    await openSrsTab();
    fireEvent.change(await screen.findByPlaceholderText(/Paste SRS requirements/i), {
      target: { value: "- Build Auth API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(loadPendingProposalsMock).toHaveBeenCalledWith("board-1");

    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    await waitFor(() => {
      expect(decideProposalMock).toHaveBeenCalledWith("board-1", "prop-srs-1", "APPROVE");
      expect(onBoardUpdated).toHaveBeenCalled();
      expect(toast.success).toHaveBeenCalledWith("Proposal approved — card created on board.");
    });
  });

  it("marks proposal EXPIRED and shows error toast when store returns PROPOSAL_EXPIRED", async () => {
    decideProposalMock.mockResolvedValueOnce({
      ok: false,
      error: {
        kind: "PROPOSAL_EXPIRED",
        message: "This proposal has expired.",
        shouldRefresh: true,
        lockActions: true,
        preserveIdempotencyKey: false,
        disableAi: false,
      },
    });

    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Roadmap"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );

    await openSrsTab();
    fireEvent.change(await screen.findByPlaceholderText(/Paste SRS requirements/i), {
      target: { value: "- Build Auth API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    await waitFor(() => {
      expect(toast.error).toHaveBeenCalledWith("This proposal has expired.");
      expect(screen.getByText("EXPIRED")).toBeTruthy();
    });
  });

  it("shows AI_PLANNER_FAILED error message with Retry and renders assignmentWarning", async () => {
    vi.mocked(boardPlaybookApi.generateSrsPlan)
      .mockRejectedValueOnce(new ApiError("Upstream LLM timed out", "AI_PLANNER_FAILED", 502))
      .mockResolvedValueOnce({
        conversationId: "conv-srs-1",
        playbookTemplate: "SOFTWARE_SCRUM",
        targetList: { id: "list-1", name: "To Do" },
        proposals: [
          {
            ...mockProposal,
            assignmentWarning: "No active BE_DEV found; left unassigned.",
          },
        ],
      });

    const onBoardUpdated = vi.fn();
    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Core Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
        onBoardUpdated={onBoardUpdated}
      />
    );

    await openSrsTab();
    const srsInput = await screen.findByPlaceholderText(/Paste SRS requirements/i);
    fireEvent.change(srsInput, { target: { value: "- Build Auth API" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Upstream LLM timed out");

    fireEvent.click(within(alert).getByRole("button", { name: /^Retry$/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(screen.getByText("No active BE_DEV found; left unassigned.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));
    await waitFor(() => {
      expect(onBoardUpdated).toHaveBeenCalled();
    });
  });

  it("clears and blocks stale SRS A proposals while B is in flight, after B fails, and approves only B after Retry", async () => {
    const proposalB = {
      ...mockProposal,
      id: "prop-srs-2",
      summary: "Backup sample data",
      payloadJson: {
        title: "Backup sample data",
        priority: "MEDIUM" as const,
      },
    };
    let rejectB!: (reason: unknown) => void;

    vi.mocked(boardPlaybookApi.generateSrsPlan)
      .mockResolvedValueOnce({
        conversationId: "conv-srs-a",
        playbookTemplate: "SOFTWARE_SCRUM",
        targetList: { id: "list-1", name: "To Do" },
        proposals: [mockProposal],
      })
      .mockImplementationOnce(
        () =>
          new Promise((_, reject) => {
            rejectB = reject;
          })
      )
      .mockResolvedValueOnce({
        conversationId: "conv-srs-b",
        playbookTemplate: "SOFTWARE_SCRUM",
        targetList: { id: "list-1", name: "To Do" },
        proposals: [proposalB],
      });

    decideProposalMock.mockResolvedValueOnce({
      ok: true,
      response: {
        proposal: { ...proposalB, status: "APPROVED" },
        idempotentReplay: false,
      },
    });

    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Core Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );

    await openSrsTab();
    const srsInput = await screen.findByPlaceholderText(/Paste SRS requirements/i);

    // Generate A -> prop-srs-1
    fireEvent.change(srsInput, { target: { value: "Build Auth API" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));
    expect(await screen.findByText("Build Auth API")).toBeTruthy();

    // Edit input to B -> Approve/Reject for A must be disabled before regenerating
    fireEvent.change(srsInput, { target: { value: "Delete sample data" } });
    expect(
      (screen.getByRole("button", { name: /Approve/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: /Reject/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(screen.getByText(/Inputs changed/i)).toBeTruthy();

    // Start generating B -> A is cleared while B is in flight
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));
    await waitFor(() => {
      expect(screen.queryByText("Build Auth API")).toBeNull();
      expect(screen.queryByRole("button", { name: /Approve/i })).toBeNull();
    });
    expect(decideProposalMock).not.toHaveBeenCalled();

    // Fail B with timeout -> alert + Retry appear, A remains absent and undecidable
    rejectB(new ApiError("Upstream LLM timed out", "AI_PLANNER_FAILED", 502));
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Upstream LLM timed out");
    expect(screen.queryByText("Build Auth API")).toBeNull();
    expect(screen.queryByRole("button", { name: /Approve/i })).toBeNull();
    expect(decideProposalMock).not.toHaveBeenCalled();

    // Retry B succeeds -> only prop-srs-2 is shown and approved
    fireEvent.click(within(alert).getByRole("button", { name: /^Retry$/i }));
    expect(await screen.findByText("Backup sample data")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    await waitFor(() => {
      expect(decideProposalMock).toHaveBeenCalledTimes(1);
      expect(decideProposalMock).toHaveBeenCalledWith("board-1", "prop-srs-2", "APPROVE");
    });
  });

  it("disables Approve when input changes during generation and drops stale responses after board switch", async () => {
    type PlanResult = Awaited<ReturnType<typeof boardPlaybookApi.generateSrsPlan>>;
    let resolveA: ((value: PlanResult) => void) | null = null;
    let resolveBoard1: ((value: PlanResult) => void) | null = null;

    vi.mocked(boardPlaybookApi.generateSrsPlan)
      .mockReset()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveA = resolve;
          })
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveBoard1 = resolve;
          })
      );

    const { rerender } = render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Core Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );

    await openSrsTab();
    const srsInput = await screen.findByPlaceholderText(/Paste SRS requirements/i);

    // Edit input while request A is in flight -> resolved proposals remain locked as stale
    fireEvent.change(srsInput, { target: { value: "SRS A" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));
    await waitFor(() => {
      expect(resolveA).toBeTypeOf("function");
    });
    fireEvent.change(srsInput, { target: { value: "SRS B" } });
    resolveA!({
      conversationId: "conv-a",
      playbookTemplate: "SOFTWARE_SCRUM",
      targetList: { id: "list-1", name: "To Do" },
      proposals: [mockProposal],
    });

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(screen.getByText(/Inputs changed/i)).toBeTruthy();
    expect(
      (screen.getByRole("button", { name: /Approve/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    expect(decideProposalMock).not.toHaveBeenCalled();

    // Start another request on board-1, then switch to board-2 before it resolves
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));
    await waitFor(() => {
      expect(resolveBoard1).toBeTypeOf("function");
    });
    rerender(
      <BoardPlaybookModal
        boardId="board-2"
        boardName="Second Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );
    resolveBoard1!({
      conversationId: "conv-board-1-stale",
      playbookTemplate: "SOFTWARE_SCRUM",
      targetList: { id: "list-1", name: "To Do" },
      proposals: [mockProposal],
    });

    await waitFor(() => {
      expect(screen.queryByText("Build Auth API")).toBeNull();
    });
    expect(decideProposalMock).not.toHaveBeenCalled();
  });

  it("refreshes pending proposals and warns against duplicate retries on REQUEST_TIMEOUT", async () => {
    vi.mocked(boardPlaybookApi.generateSrsPlan)
      .mockReset()
      .mockRejectedValueOnce(new ApiError("Timed out", "REQUEST_TIMEOUT", 408));

    render(
      <BoardPlaybookModal
        boardId="board-1"
        boardName="Core Board"
        isOpen
        canManageBoard
        onClose={vi.fn()}
      />
    );

    await openSrsTab();
    const srsInput = await screen.findByPlaceholderText(/Paste SRS requirements/i);
    fireEvent.change(srsInput, { target: { value: "Build Auth API" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/check Board Proposals before retrying/i);
    expect(loadPendingProposalsMock).toHaveBeenCalledWith("board-1");
  });
});
