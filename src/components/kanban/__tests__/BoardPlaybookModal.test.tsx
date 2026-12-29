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
});
