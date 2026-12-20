import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { AiProposalSummary } from "@/types/ai";
import { BoardProposalsPanel } from "../BoardProposalsPanel";

const sampleProposal: AiProposalSummary = {
  id: "prop-1",
  boardId: "b-1",
  conversationId: "conv-1",
  requestedBy: "u-1",
  actionType: "CREATE_CARD",
  status: "PENDING",
  summary: "Create dashboard card",
  payloadJson: { title: "Dashboard card", priority: "MEDIUM" },
  expiresAt: "2099-01-01T00:00:00.000Z",
  createdAt: "2026-12-20T00:00:00.000Z",
};

describe("BoardProposalsPanel", () => {
  it("renders filter pills, pending badge, refresh button, and proposal cards", () => {
    const onFilterChange = vi.fn();
    const onRefresh = vi.fn();
    const onClose = vi.fn();

    render(
      <BoardProposalsPanel
        isOpen={true}
        onClose={onClose}
        boardId="b-1"
        proposals={[sampleProposal]}
        filterStatus="PENDING"
        isLoading={false}
        pendingCount={1}
        lists={[]}
        members={[]}
        cards={[]}
        canDecide={true}
        roleResolved={true}
        decidingProposalIds={[]}
        proposalReplays={{}}
        proposalErrors={{}}
        onFilterChange={onFilterChange}
        onRefresh={onRefresh}
        onDecide={vi.fn()}
      />
    );

    expect(screen.getByText("Board Proposals")).toBeDefined();
    expect(screen.getByText("Create dashboard card")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^ALL$/i }));
    expect(onFilterChange).toHaveBeenCalledWith("ALL");

    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    expect(onRefresh).toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Close proposals panel/i }));
    expect(onClose).toHaveBeenCalled();
  });

  it("shows empty, loading, and Kill-Switch read-only states while preserving proposals", () => {
    const { rerender } = render(
      <BoardProposalsPanel
        isOpen={true}
        onClose={vi.fn()}
        boardId="b-1"
        proposals={[]}
        filterStatus="APPROVED"
        isLoading={true}
        pendingCount={0}
        lists={[]}
        members={[]}
        cards={[]}
        canDecide={false}
        roleResolved={true}
        decidingProposalIds={[]}
        proposalReplays={{}}
        proposalErrors={{}}
        onFilterChange={vi.fn()}
        onRefresh={vi.fn()}
        onDecide={vi.fn()}
      />
    );
    expect(screen.getByText(/Loading proposals/i)).toBeDefined();

    rerender(
      <BoardProposalsPanel
        isOpen={true}
        onClose={vi.fn()}
        boardId="b-1"
        proposals={[]}
        filterStatus="APPROVED"
        isLoading={false}
        pendingCount={0}
        lists={[]}
        members={[]}
        cards={[]}
        canDecide={false}
        roleResolved={true}
        decidingProposalIds={[]}
        proposalReplays={{}}
        proposalErrors={{}}
        onFilterChange={vi.fn()}
        onRefresh={vi.fn()}
        onDecide={vi.fn()}
      />
    );
    expect(screen.getByText(/No proposals match/i)).toBeDefined();

    rerender(
      <BoardProposalsPanel
        isOpen={true}
        onClose={vi.fn()}
        boardId="b-1"
        proposals={[sampleProposal]}
        filterStatus="PENDING"
        isLoading={false}
        pendingCount={1}
        lists={[]}
        members={[]}
        cards={[]}
        canDecide={true}
        roleResolved={true}
        aiDisabledMessage="Kill-Switch active"
        decidingProposalIds={[]}
        proposalReplays={{}}
        proposalErrors={{}}
        onFilterChange={vi.fn()}
        onRefresh={vi.fn()}
        onDecide={vi.fn()}
      />
    );
    expect(screen.getAllByText(/Kill-Switch active/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/Read-only while AI is disabled/i)).toBeDefined();
    expect(screen.getByText("Create dashboard card")).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();
  });
});
