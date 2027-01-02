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
    sourceRefs: [
      { type: "card", ref: "#NEX-12", title: "Rotate tokens" },
      {
        type: "pr",
        ref: "PR #42",
        title: "Bearer auth",
        url: "https://github.com/NEXORA-UIT/be/pull/42",
      },
    ],
  },
  createdAt: "2026-12-20T00:00:00.000Z",
};

describe("WikiAiDiffModal", () => {
  it("supports Unified/Split toggle, sourceRefs, Edit suggestion, and Approve & create version", async () => {
    const onApprove = vi.fn().mockResolvedValueOnce(undefined);
    const onReject = vi.fn().mockResolvedValueOnce(undefined);

    render(
      <WikiAiDiffModal
        isOpen={true}
        proposal={proposal}
        onClose={vi.fn()}
        onApprove={onApprove}
        onReject={onReject}
      />
    );

    expect(screen.getByText("#NEX-12")).toBeDefined();
    expect(screen.getByRole("link", { name: /PR #42/i }).getAttribute("href")).toBe(
      "https://github.com/NEXORA-UIT/be/pull/42"
    );

    // Toggle Split view
    fireEvent.click(screen.getByRole("button", { name: /^Split$/i }));
    expect(screen.getByText("Suggested update")).toBeDefined();

    // Edit suggestion inline
    fireEvent.click(screen.getByRole("button", { name: /Edit suggestion/i }));
    const editor = screen.getByRole("textbox", { name: /Edit suggestion markdown/i });
    fireEvent.change(editor, { target: { value: "# Auth\nCustom reviewed header" } });

    fireEvent.click(screen.getByRole("button", { name: /Approve & create version/i }));
    await waitFor(() =>
      expect(onApprove).toHaveBeenCalledWith("prop-1", "# Auth\nCustom reviewed header")
    );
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

    fireEvent.click(screen.getByRole("button", { name: /Approve & create version/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert").textContent).toContain("conflicts");
    });
  });
});
