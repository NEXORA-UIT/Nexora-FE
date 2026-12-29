import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

describe("BoardPlaybookModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAiCopilotStore.setState({
      activeBoardId: "board-1",
      decidingProposalIds: [],
      loadPendingProposals: vi.fn().mockResolvedValue(undefined),
      decideProposal: vi.fn().mockResolvedValue({
        ok: true,
        response: {
          proposal: { ...mockProposal, status: "APPROVED" },
          idempotentReplay: false,
        },
      }),
    });
    vi.mocked(boardPlaybookApi.getPlaybook).mockResolvedValue(mockPlaybookResponse);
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

  it("shows inline SRS Planner v2 LLM error alert with Retry and recovers on retry", async () => {
    vi.mocked(boardPlaybookApi.generateSrsPlan)
      .mockRejectedValueOnce(new Error("LLM upstream timeout"))
      .mockResolvedValueOnce({
        conversationId: "conv-srs-1",
        playbookTemplate: "SOFTWARE_SCRUM",
        targetList: { id: "list-1", name: "To Do" },
        proposals: [mockProposal],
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

    await screen.findByDisplayValue("# Scrum Playbook");
    fireEvent.mouseDown(screen.getByRole("tab", { name: /SRS-to-Board HITL/i }));
    fireEvent.click(screen.getByRole("tab", { name: /SRS-to-Board HITL/i }));

    const srsInput = await screen.findByPlaceholderText(/Paste SRS requirements/i);
    fireEvent.change(srsInput, { target: { value: "- Build Auth API" } });
    fireEvent.click(screen.getByRole("button", { name: /Generate Sprint Plan/i }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Failed to generate SRS sprint plan|LLM upstream timeout/i);

    fireEvent.click(within(alert).getByRole("button", { name: /^Retry$/i }));

    expect(await screen.findByText("Build Auth API")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: /Approve/i }));
    await waitFor(() => {
      expect(onBoardUpdated).toHaveBeenCalled();
    });
  });
});
