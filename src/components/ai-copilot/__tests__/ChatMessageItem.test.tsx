import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AiProposalSummary, ChatMessage } from "@/types/ai";
import { ChatMessageItem } from "../ChatMessageItem";

const sampleProposal: AiProposalSummary = {
  id: "prop-1",
  boardId: "b-1",
  conversationId: "conv-1",
  requestedBy: "u-1",
  actionType: "CREATE_CARD",
  status: "PENDING",
  summary: "Create login task",
  createdAt: "2026-12-20T00:00:00.000Z",
};

describe("ChatMessageItem", () => {
  it("renders Markdown GFM safely without executing raw HTML or javascript links", () => {
    const msg: ChatMessage = {
      id: "m-1",
      sender: "assistant",
      text: "Hello **team**\n\n<script>alert(1)</script>\n\n[bad](javascript:alert(2))\n\n[docs](https://nexora.dev)",
      timestamp: "10:00",
      isPersisted: true,
    };

    const { container } = render(<ChatMessageItem message={msg} />);
    expect(container.querySelector("script")).toBeNull();
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    const safeLink = container.querySelector('a[href="https://nexora.dev"]');
    expect(safeLink).not.toBeNull();
    expect(safeLink?.getAttribute("rel")).toBe("noopener noreferrer");
    expect(screen.getByText(/Saved/i)).toBeDefined();
  });

  it("renders clickable [C1] and [S1] inline badges and disables missing references", () => {
    const onSelectCard = vi.fn();
    const onSelectDoc = vi.fn();
    const msg: ChatMessage = {
      id: "m-2",
      sender: "assistant",
      text: "Check [C1], [C9], [S1], and [S9].",
      timestamp: "10:05",
      referencedCards: [{ label: "[C1]", card_id: "card-1", title: "Auth API" }],
      citations: [
        {
          chunkId: "ck-1",
          documentId: "doc-1",
          fileName: "Spec.pdf",
          pageNumber: 4,
          snippet: "Token rules",
          label: "[S1]",
        },
      ],
    };

    render(
      <ChatMessageItem
        message={msg}
        onSelectCard={onSelectCard}
        onSelectDoc={onSelectDoc}
      />
    );

    fireEvent.click(screen.getAllByRole("button", { name: /\[C1\] Auth API/i })[0]);
    expect(onSelectCard).toHaveBeenCalledWith("card-1");

    fireEvent.click(screen.getAllByRole("button", { name: /\[S1\] Spec\.pdf page 4/i })[0]);
    expect(onSelectDoc).toHaveBeenCalledWith(expect.objectContaining({ documentId: "doc-1" }));

    expect(screen.getByTitle("Source card unavailable")).toBeDefined();
    expect(screen.getByTitle("Source document unavailable")).toBeDefined();
  });

  it("shows streaming and stopped badges and supports default and custom proposal slots", () => {
    const stoppedMsg: ChatMessage = {
      id: "stream-1",
      sender: "assistant",
      text: "Partial text",
      timestamp: "10:06",
      stopped: true,
      isPersisted: false,
    };

    const { rerender } = render(
      <ChatMessageItem message={stoppedMsg} proposals={[sampleProposal]} />
    );
    expect(screen.getByText("Stopped")).toBeDefined();
    expect(screen.getByTestId("proposal-summary-slot")).toBeDefined();
    expect(screen.getByText("Create login task")).toBeDefined();

    rerender(
      <ChatMessageItem
        message={{ ...stoppedMsg, stopped: false, isStreaming: true }}
        proposals={[sampleProposal]}
        renderProposals={(items) => <div data-testid="custom-proposals">{items.length}</div>}
      />
    );
    expect(screen.getByText("Streaming...")).toBeDefined();
    expect(screen.getByTestId("custom-proposals").textContent).toBe("1");
  });

  it("renders inline citation badges inside bold/italic markdown and blocks external images", () => {
    const msg: ChatMessage = {
      id: "m-3",
      sender: "assistant",
      text: "Check **[C1]** and *[S1]* ![tracker](https://evil.example/pixel.png)",
      timestamp: "10:07",
      referencedCards: [{ label: "[C1]", card_id: "card-1", title: "Auth API" }],
      citations: [
        {
          chunkId: "ck-1",
          documentId: "doc-1",
          fileName: "Spec.pdf",
          pageNumber: 2,
          snippet: "Details",
          label: "[S1]",
        },
      ],
    };

    const { container } = render(<ChatMessageItem message={msg} />);
    expect(container.querySelector("img")).toBeNull();
    expect(screen.getByText("[Image: tracker]")).toBeDefined();
    expect(screen.getAllByRole("button", { name: /\[C1\] Auth API/i }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("button", { name: /\[S1\] Spec\.pdf page 2/i }).length).toBeGreaterThan(0);
  });

  it("renders clickable [G1] GitHub links only for https://github.com/ and disables unsafe/missing refs", () => {
    const msg: ChatMessage = {
      id: "m-gh",
      sender: "assistant",
      text: "Check [G1], [G2], and [G9].",
      timestamp: "10:10",
      githubReferences: [
        {
          label: "[G1]",
          repo: "NEXORA-UIT/ai",
          kind: "file",
          path: "src/agent/runner.py",
          url: "https://github.com/NEXORA-UIT/ai/blob/main/src/agent/runner.py",
          title: "runner.py",
        },
        {
          label: "[G2]",
          repo: "NEXORA-UIT/ai",
          kind: "repo",
          url: "javascript:alert(1)",
          title: "bad link",
        },
      ],
    };

    const { container } = render(<ChatMessageItem message={msg} />);
    const ghLinks = container.querySelectorAll(
      'a[href="https://github.com/NEXORA-UIT/ai/blob/main/src/agent/runner.py"]'
    );
    expect(ghLinks.length).toBeGreaterThanOrEqual(1);
    expect(ghLinks[0].getAttribute("target")).toBe("_blank");
    expect(ghLinks[0].getAttribute("rel")).toBe("noopener noreferrer");
    expect(container.querySelector('a[href^="javascript:"]')).toBeNull();
    expect(screen.getByText(/GitHub References \(2\)/i)).toBeDefined();
    expect(screen.getByTitle("GitHub reference unavailable")).toBeDefined();
  });

  it("renders 1-line ProposalResolvedChip for resolved proposals and full slot only for PENDING", () => {
    const onOpenProposalPanel = vi.fn();
    const approved: AiProposalSummary = {
      ...sampleProposal,
      id: "prop-ok",
      status: "APPROVED",
      summary: "Create 4 backlog cards",
      decisionResultJson: { createdCount: 4 },
    };
    const rejected: AiProposalSummary = {
      ...sampleProposal,
      id: "prop-no",
      status: "REJECTED",
      summary: "Archive old task",
    };
    const expired: AiProposalSummary = {
      ...sampleProposal,
      id: "prop-exp",
      status: "EXPIRED",
      summary: "Old move card",
    };

    render(
      <ChatMessageItem
        message={{ id: "m-p", sender: "assistant", text: "Done", timestamp: "10:15" }}
        proposals={[sampleProposal, approved, rejected, expired]}
        renderProposals={(items) => (
          <div data-testid="pending-only">{items.map((p) => p.id).join(",")}</div>
        )}
        onOpenProposalPanel={onOpenProposalPanel}
      />
    );

    expect(screen.getByTestId("pending-only").textContent).toBe("prop-1");
    expect(screen.getAllByTestId("proposal-resolved-chip")).toHaveLength(3);
    expect(screen.getByText(/Approved/i)).toBeDefined();
    expect(screen.getByText(/Rejected/i)).toBeDefined();
    expect(screen.getByText(/Expired/i)).toBeDefined();

    fireEvent.click(screen.getAllByRole("button", { name: /View/i })[0]);
    expect(onOpenProposalPanel).toHaveBeenCalledWith(approved);
  });
});
