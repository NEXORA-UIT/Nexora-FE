import React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { Loader2, RefreshCw, ShieldAlert, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardMember, KanbanCard, KanbanList } from "@/types";
import type {
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
  ProposalActionError,
} from "@/types/ai";
import { ProposalReviewCard } from "./ProposalReviewCard";

export interface BoardProposalsPanelProps {
  isOpen: boolean;
  onClose: () => void;
  boardId: string;
  proposals: AiProposalSummary[];
  filterStatus: AiProposalFilterStatus;
  isLoading: boolean;
  pendingCount: number;
  lists: KanbanList[];
  members: BoardMember[];
  cards: KanbanCard[];
  canDecide: boolean;
  roleResolved: boolean;
  aiDisabledMessage?: string | null;
  decidingProposalIds: string[];
  proposalReplays: Record<string, boolean>;
  proposalErrors: Record<string, ProposalActionError>;
  onFilterChange: (status: AiProposalFilterStatus) => void;
  onRefresh: () => void;
  onDecide: (
    proposalId: string,
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ) => void | Promise<unknown>;
  onOpenCard?: (cardId: string) => void;
}

const FILTERS: AiProposalFilterStatus[] = [
  "PENDING",
  "ALL",
  "APPROVED",
  "REJECTED",
  "EXPIRED",
];

export const BoardProposalsPanel: React.FC<BoardProposalsPanelProps> = ({
  isOpen,
  onClose,
  proposals,
  filterStatus,
  isLoading,
  pendingCount,
  lists,
  members,
  cards,
  canDecide,
  roleResolved,
  aiDisabledMessage = null,
  decidingProposalIds,
  proposalReplays,
  proposalErrors,
  onFilterChange,
  onRefresh,
  onDecide,
  onOpenCard,
}) => {
  return (
    <DialogPrimitive.Root open={isOpen} onOpenChange={(open) => !open && onClose()}>
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay className="fixed inset-0 z-40 bg-neutral-900/30 backdrop-blur-[1px]" />
        <DialogPrimitive.Content
          aria-describedby="board-proposals-desc"
          className="fixed inset-y-0 right-0 z-50 flex w-full flex-col bg-white shadow-2xl sm:max-w-xl"
        >
          {/* Header */}
          <div className="flex items-center justify-between border-b border-neutral-200 px-4 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary-50 text-primary-700">
                <Sparkles className="h-4 w-4" />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <DialogPrimitive.Title className="text-sm font-bold text-neutral-900">
                    Board Proposals
                  </DialogPrimitive.Title>
                  {pendingCount > 0 && (
                    <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                      {pendingCount} pending
                    </span>
                  )}
                </div>
                <DialogPrimitive.Description
                  id="board-proposals-desc"
                  className="text-[11px] text-neutral-500"
                >
                  Review, edit, and approve or reject AI-proposed board changes.
                </DialogPrimitive.Description>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isLoading}
                onClick={onRefresh}
                className="h-7 gap-1 px-2.5 text-[11px]"
              >
                <RefreshCw className={cn("h-3 w-3", isLoading && "animate-spin")} />
                Refresh
              </Button>
              <button
                type="button"
                aria-label="Close proposals panel"
                onClick={onClose}
                className="cursor-pointer rounded-lg p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Filter pills */}
          <div className="flex flex-wrap items-center gap-1.5 border-b border-neutral-200 bg-neutral-50/70 px-4 py-2">
            {FILTERS.map((status) => {
              const active = filterStatus === status;
              return (
                <button
                  key={status}
                  type="button"
                  onClick={() => onFilterChange(status)}
                  className={cn(
                    "cursor-pointer rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition-colors",
                    active
                      ? "border-primary-600 bg-primary-600 text-white"
                      : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-100"
                  )}
                >
                  {status}
                </button>
              );
            })}
          </div>

          {/* Kill-Switch notice (reading stays available) */}
          {aiDisabledMessage && (
            <div className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
              <div>
                <p className="font-semibold">Read-only while AI is disabled</p>
                <p className="text-[11px] text-amber-800">{aiDisabledMessage}</p>
              </div>
            </div>
          )}

          {/* Body */}
          <div className="flex-1 space-y-3 overflow-y-auto px-4 py-3">
            {isLoading && proposals.length === 0 ? (
              <div className="flex flex-col items-center justify-center gap-2 py-16 text-xs text-neutral-500">
                <Loader2 className="h-5 w-5 animate-spin text-primary-600" />
                <span>Loading proposals...</span>
              </div>
            ) : proposals.length === 0 ? (
              <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/50 px-4 py-12 text-center">
                <p className="text-sm font-medium text-neutral-700">
                  No proposals match {filterStatus.toLowerCase()}
                </p>
                <p className="mt-1 text-xs text-neutral-500">
                  Ask the AI Assistant to propose cards, breakdowns, schedules, or dependencies.
                </p>
              </div>
            ) : (
              proposals.map((proposal) => (
                <ProposalReviewCard
                  key={proposal.id}
                  proposal={proposal}
                  lists={lists}
                  members={members}
                  cards={cards}
                  canDecide={canDecide}
                  roleResolved={roleResolved}
                  aiDisabledMessage={aiDisabledMessage}
                  isSubmitting={decidingProposalIds.includes(proposal.id)}
                  isReplay={Boolean(proposalReplays[proposal.id])}
                  error={proposalErrors[proposal.id] ?? null}
                  onDecide={(decision, editedPayload) =>
                    onDecide(proposal.id, decision, editedPayload)
                  }
                  onRefresh={onRefresh}
                  onOpenCard={onOpenCard}
                />
              ))
            )}
          </div>
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
};
