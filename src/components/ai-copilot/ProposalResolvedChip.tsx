import React from "react";
import { ArrowRight, CheckCircle2, Clock, XCircle } from "lucide-react";
import { cn } from "@/lib/utils";
import type { AiProposalSummary } from "@/types/ai";
import { extractProposalMeta, formatDecisionResult } from "./proposal-utils";

export interface ProposalResolvedChipProps {
  proposal: AiProposalSummary;
  onOpenProposalPanel?: (proposal: AiProposalSummary) => void;
  className?: string;
}

export const ProposalResolvedChip: React.FC<ProposalResolvedChipProps> = ({
  proposal,
  onOpenProposalPanel,
  className,
}) => {
  const meta = extractProposalMeta(proposal);
  const displayStatus = meta.isExpired ? "EXPIRED" : proposal.status;

  const config =
    displayStatus === "APPROVED"
      ? {
          label: "Approved",
          icon: CheckCircle2,
          iconClass: "text-emerald-600",
          chipClass: "border-emerald-200/70 bg-emerald-50/40 text-emerald-900",
        }
      : displayStatus === "REJECTED"
        ? {
            label: "Rejected",
            icon: XCircle,
            iconClass: "text-rose-600",
            chipClass: "border-rose-200/70 bg-rose-50/40 text-rose-900",
          }
        : {
            label: "Expired",
            icon: Clock,
            iconClass: "text-neutral-500",
            chipClass: "border-neutral-200/80 bg-neutral-50/70 text-neutral-700",
          };

  const Icon = config.icon;
  const decisionSummary =
    displayStatus === "APPROVED" && proposal.decisionResultJson
      ? formatDecisionResult(proposal.actionType, proposal.decisionResultJson).summary
      : null;
  const detailText =
    decisionSummary && decisionSummary !== "Decision recorded."
      ? decisionSummary
      : proposal.summary;

  return (
    <div
      data-testid="proposal-resolved-chip"
      className={cn(
        "flex items-center justify-between gap-2 rounded-lg border px-2.5 py-1.5 text-xs tabular-nums",
        config.chipClass,
        className
      )}
    >
      <div className="flex min-w-0 items-center gap-1.5">
        <Icon className={cn("h-3.5 w-3.5 shrink-0", config.iconClass)} aria-hidden="true" />
        <span className="shrink-0 font-semibold">{config.label}</span>
        <span className="truncate text-neutral-600">· {detailText}</span>
      </div>

      {onOpenProposalPanel && (
        <button
          type="button"
          onClick={() => onOpenProposalPanel(proposal)}
          className="inline-flex shrink-0 cursor-pointer items-center gap-0.5 rounded px-1.5 py-0.5 text-[11px] font-medium text-neutral-700 transition-colors hover:bg-white/80 hover:text-neutral-900 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
        >
          <span>View</span>
          <ArrowRight className="h-3 w-3" aria-hidden="true" />
        </button>
      )}
    </div>
  );
};
