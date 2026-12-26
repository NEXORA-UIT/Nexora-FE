import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { toast } from "sonner";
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

vi.mock("@/apis/board-playbook.api", () => ({
  boardPlaybookApi: {
    getPlaybook: vi.fn(),
    updatePlaybook: vi.fn(),
    generateSrsPlan: vi.fn(),
  },
}));

const samplePlaybook = {
  boardId: "board-1",
  playbookTemplate: "SOFTWARE_SCRUM" as const,
  playbookMarkdown: "# Playbook",
  presets: {
    SOFTWARE_SCRUM: { label: "Scrum", description: "Scrum preset", markdown: "# Scrum" },
    BACKEND_API: { label: "Backend", description: "API preset", markdown: "# API" },
    PRODUCT_LAUNCH: { label: "Launch", description: "Launch preset", markdown: "# Launch" },
  },
};

const sampleSrsResponse = {
  conversationId: "conv-1",
  playbookTemplate: "SOFTWARE_SCRUM" as const,
  targetList: { id: "list-1", name: "To Do" },
  proposals: [
    {
      id: "prop-1",
      actionType: "CREATE_CARD",
      status: "PENDING" as const,
      summary: "Create auth API card",
      suggestedRole: "BE_DEV" as const,
      suggestedAssigneeName: "Dev User",
      payloadJson: {
        title: "Build Auth API",
        priority: "HIGH" as const,
      },
    },
  ],
};

describe("BoardPlaybookModal", () => {
  const decideProposalMock = vi.fn();
  const loadPendingProposalsMock = vi.fn();
  const setActiveBoardIdMock = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(boardPlaybookApi.getPlaybook).mockResolvedValue(samplePlaybook);
    vi.mocked(boardPlaybookApi.generateSrsPlan).mockResolvedValue(sampleSrsResponse);
    useAiCopilotStore.setState({
      activeBoardId: "board-1",
      decidingProposalIds: [],
      decideProposal: decideProposalMock,
      loadPendingProposals: loadPendingProposalsMock,
      setActiveBoardId: setActiveBoardIdMock,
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

    await waitFor(() => expect(boardPlaybookApi.getPlaybook).toHaveBeenCalled());

    fireEvent.focus(screen.getByRole("tab", { name: /SRS-to-Board HITL/i }));
    fireEvent.change(screen.getByPlaceholderText(/Paste SRS requirements/i), {
      target: { value: "- Build Auth API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Approve/i })).toBeNull();
    expect(screen.queryByRole("button", { name: /Reject/i })).toBeNull();
  });

  it("delegates proposal decisions to useAiCopilotStore.decideProposal for board managers", async () => {
    const onBoardUpdated = vi.fn();
    decideProposalMock.mockResolvedValueOnce({
      ok: true,
      response: {
        proposal: { id: "prop-1", status: "APPROVED" },
        idempotentReplay: false,
      },
    });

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

    await waitFor(() => expect(boardPlaybookApi.getPlaybook).toHaveBeenCalled());

    fireEvent.focus(screen.getByRole("tab", { name: /SRS-to-Board HITL/i }));
    fireEvent.change(screen.getByPlaceholderText(/Paste SRS requirements/i), {
      target: { value: "- Build Auth API" },
    });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(loadPendingProposalsMock).toHaveBeenCalledWith("board-1");

    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));

    await waitFor(() => {
      expect(decideProposalMock).toHaveBeenCalledWith("board-1", "prop-1", "APPROVE");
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

    await waitFor(() => expect(boardPlaybookApi.getPlaybook).toHaveBeenCalled());

    fireEvent.focus(screen.getByRole("tab", { name: /SRS-to-Board HITL/i }));
    fireEvent.change(screen.getByPlaceholderText(/Paste SRS requirements/i), {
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
});
