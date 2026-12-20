import * as React from "react";
import { Sparkles } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiProposalStatus, AiProposalSummary } from "@/types/ai";

export interface ProposalSummarySlotProps {
  proposals: AiProposalSummary[];
  className?: string;
}

const STATUS_STYLES: Record<AiProposalStatus, string> = {
  PENDING: "bg-amber-100 text-amber-800 border-amber-200",
  APPROVED: "bg-emerald-100 text-emerald-800 border-emerald-200",
  REJECTED: "bg-rose-100 text-rose-800 border-rose-200",
  EXPIRED: "bg-neutral-100 text-neutral-600 border-neutral-200",
};

export const ProposalSummarySlot: React.FC<ProposalSummarySlotProps> = ({
  proposals,
  className,
}) => {
  if (!proposals || proposals.length === 0) return null;

  return (
    <div
      data-testid="proposal-summary-slot"
      className={cn("mt-3 space-y-2 border-t border-neutral-100 pt-2.5", className)}
    >
      <div className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        <Sparkles className="h-3.5 w-3.5 text-amber-500" />
        <span>Proposed Actions ({proposals.length})</span>
      </div>

      <div className="space-y-1.5">
        {proposals.map((proposal) => (
          <div
            key={proposal.id}
            className="flex items-start justify-between gap-2 rounded-xl border border-neutral-200/80 bg-neutral-50/70 p-2.5 text-xs"
          >
            <div className="min-w-0 flex-1 space-y-0.5">
              <p className="font-mono text-[10px] font-semibold text-neutral-500">
                {proposal.actionType}
              </p>
              <p className="text-neutral-800">{proposal.summary}</p>
            </div>
            <span
              className={cn(
                "shrink-0 rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                STATUS_STYLES[proposal.status] ?? STATUS_STYLES.PENDING
              )}
            >
              {proposal.status}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};
