import { describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { WikiAiDiffModal } from "../WikiAiDiffModal";
import type { WikiProposal } from "@/types/wiki";

const proposal: WikiProposal = {
  id: "prop-1",
  workspaceId: "ws-1",
  boardId: null,
  actionType: "UPDATE_WIKI_PAGE",
  status: "PENDING",
  summary: "Sync API auth section with PR #42",
  payloadJson: {
    pageId: "p-1",
    workspaceId: "ws-1",
    baseVersion: 3,
    previousContentMarkdown: "# Auth\nOld token header",
    proposedContentMarkdown: "# Auth\nNew Bearer token header",
    diffSummary: "Updated auth header docs",
  },
  createdAt: "2026-12-20T00:00:00.000Z",
};

describe("WikiAiDiffModal", () => {
  it("renders line-by-line diff and triggers approve/reject handlers", async () => {
    const onApprove = vi.fn().mockResolvedValueOnce(undefined);
    const onReject = vi.fn().mockResolvedValueOnce(undefined);
    const onClose = vi.fn();

    const { rerender } = render(
      <WikiAiDiffModal
        isOpen={true}
        proposal={proposal}
        onClose={onClose}
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    expect(screen.getByText("Sync API auth section with PR #42")).toBeDefined();
    expect(screen.getByText(/Old token header/i)).toBeDefined();
    expect(screen.getByText(/New Bearer token header/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Approve & apply/i }));
    await waitFor(() => expect(onApprove).toHaveBeenCalledWith("prop-1"));

    rerender(
      <WikiAiDiffModal
        isOpen={true}
        proposal={proposal}
        onClose={onClose}
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /^Reject$/i }));
    await waitFor(() => expect(onReject).toHaveBeenCalledWith("prop-1"));
  });

  it("displays conflict error when approving returns 409", async () => {
    const onApprove = vi.fn().mockRejectedValueOnce({
      code: "CONFLICT",
      status: 409,
      message: "Page was modified since this proposal was generated.",
    });

    render(
      <WikiAiDiffModal
        isOpen={true}
        proposal={proposal}
        onClose={vi.fn()}
        onApprove={onApprove}
        onReject={vi.fn()}
      />
    );

    fireEvent.click(screen.getByRole("button", { name: /Approve & apply/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("conflicts");
    });
  });
});
