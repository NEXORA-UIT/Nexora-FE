import React, { useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  Pencil,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  XCircle,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { BoardMember, KanbanCard, KanbanList } from "@/types";
import type {
  AiProposalDecision,
  AiProposalSummary,
  ProposalActionError,
} from "@/types/ai";
import { ProposalCardEditRow } from "./ProposalCardEditRow";
import {
  buildEditedPayload,
  buildInitialDraft,
  extractProposalMeta,
  formatActionTypeLabel,
  formatDecisionResult,
  type ProposalDraft,
  type ProposalDraftItem,
} from "./proposal-utils";

export interface ProposalReviewCardProps {
  proposal: AiProposalSummary;
  lists: KanbanList[];
  members: BoardMember[];
  cards: KanbanCard[];
  canDecide: boolean;
  roleResolved: boolean;
  aiDisabledMessage?: string | null;
  isSubmitting?: boolean;
  isReplay?: boolean;
  error?: ProposalActionError | null;
  compact?: boolean;
  onDecide: (
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ) => void | Promise<unknown>;
  onRefresh: () => void;
  onOpenCard?: (cardId: string) => void;
}

const STATUS_BADGE_STYLES: Record<string, string> = {
  PENDING: "bg-amber-50 text-amber-700 border-amber-200",
  APPROVED: "bg-emerald-50 text-emerald-700 border-emerald-200",
  REJECTED: "bg-rose-50 text-rose-700 border-rose-200",
  EXPIRED: "bg-neutral-100 text-neutral-600 border-neutral-200",
};

function formatExpiresLabel(expiresAt?: string): string | null {
  if (!expiresAt) return null;
  const ms = Date.parse(expiresAt) - Date.now();
  if (!Number.isFinite(ms)) return null;
  if (ms <= 0) return "Expired";
  const hours = Math.floor(ms / 3_600_000);
  if (hours >= 1) return `Expires in ${hours}h`;
  const mins = Math.max(1, Math.floor(ms / 60_000));
  return `Expires in ${mins}m`;
}

export const ProposalReviewCard: React.FC<ProposalReviewCardProps> = ({
  proposal,
  lists,
  members,
  cards,
  canDecide,
  roleResolved,
  aiDisabledMessage = null,
  isSubmitting = false,
  isReplay = false,
  error = null,
  compact = false,
  onDecide,
  onRefresh,
  onOpenCard,
}) => {
  const [draft, setDraft] = useState<ProposalDraft>(() =>
    buildInitialDraft(proposal.actionType, proposal.payloadJson)
  );
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [lastAttemptDecision, setLastAttemptDecision] = useState<AiProposalDecision>("APPROVE");

  useEffect(() => {
    setDraft(buildInitialDraft(proposal.actionType, proposal.payloadJson));
    setIsEditing(false);
    setConfirmingReject(false);
  }, [proposal.id, proposal.actionType, proposal.payloadJson, proposal.status]);

  const cardsById = useMemo(() => new Map(cards.map((c) => [c.id, c])), [cards]);
  const meta = extractProposalMeta(proposal);
  const displayStatus = meta.isExpired ? "EXPIRED" : proposal.status;
  const built = useMemo(() => buildEditedPayload(draft), [draft]);

  const isLockedByError = Boolean(error?.lockActions);
  const isActionable =
    displayStatus === "PENDING" &&
    roleResolved &&
    canDecide &&
    !aiDisabledMessage &&
    !isLockedByError;

  const canApprove = isActionable && !isSubmitting && built.payload !== null;
  const expiresLabel = displayStatus === "PENDING" ? formatExpiresLabel(proposal.expiresAt) : null;
  const resultSummary =
    proposal.status === "APPROVED" || proposal.status === "REJECTED"
      ? formatDecisionResult(proposal.actionType, proposal.decisionResultJson)
      : null;

  const updateItem = (idx: number, patch: Partial<ProposalDraftItem>) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, i) => (i === idx ? { ...item, ...patch } : item)),
    }));
  };

  const handleToggleItem = (idx: number) => {
    setDraft((prev) => ({
      ...prev,
      items: prev.items.map((item, i) =>
        i === idx ? { ...item, selected: !item.selected } : item
      ),
    }));
  };

  const handleApprove = () => {
    if (!canApprove) return;
    setLastAttemptDecision("APPROVE");
    const payloadToSend = built.isDirty && built.payload ? built.payload : undefined;
    void onDecide("APPROVE", payloadToSend);
  };

  const handleRejectConfirmed = () => {
    if (!isActionable || isSubmitting) return;
    setLastAttemptDecision("REJECT");
    setConfirmingReject(false);
    void onDecide("REJECT", undefined);
  };

  const handleRetry = () => {
    if (isSubmitting || !isActionable) return;
    if (lastAttemptDecision === "REJECT") {
      void onDecide("REJECT", undefined);
      return;
    }
    const payloadToSend = built.isDirty && built.payload ? built.payload : undefined;
    void onDecide("APPROVE", payloadToSend);
  };

  const handleResetEdits = () => {
    setDraft(buildInitialDraft(proposal.actionType, proposal.payloadJson));
    setIsEditing(false);
  };

  const approveLabel = draft.isBatch
    ? `Approve Selected (${built.selectedCount}/${built.totalCount})`
    : "Approve";

  const rootCard = draft.rootCardId ? cardsById.get(draft.rootCardId) : undefined;

  return (
    <div
      data-testid={`proposal-card-${proposal.id}`}
      className={cn(
        "rounded-xl border border-neutral-200/90 bg-neutral-50/60 p-3 text-xs",
        compact ? "space-y-2" : "space-y-2.5"
      )}
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="rounded-md border border-primary-200 bg-primary-50 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wide text-primary-700">
            {formatActionTypeLabel(proposal.actionType)}
          </span>
          <span
            className={cn(
              "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
              STATUS_BADGE_STYLES[displayStatus] ?? STATUS_BADGE_STYLES.PENDING
            )}
          >
            {displayStatus}
          </span>
          {expiresLabel && (
            <span className="inline-flex items-center gap-1 text-[10px] text-neutral-500">
              <Clock className="h-3 w-3" />
              {expiresLabel}
            </span>
          )}
        </div>

        {isActionable && draft.items.length > 0 && proposal.actionType !== "LINK_DEPENDENCIES" && (
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setIsEditing((prev) => !prev)}
              className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[10px] font-medium text-neutral-700 hover:bg-neutral-50"
            >
              <Pencil className="h-3 w-3" />
              {isEditing ? "Done" : "Edit"}
            </button>
            {built.isDirty && (
              <button
                type="button"
                onClick={handleResetEdits}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-neutral-500 hover:bg-neutral-100 hover:text-neutral-700"
                title="Reset edits"
              >
                <RotateCcw className="h-3 w-3" />
                Reset
              </button>
            )}
          </div>
        )}
      </div>

      {/* Summary & AI metadata */}
      <div className="space-y-1">
        <p className="font-medium text-neutral-900">{proposal.summary}</p>
        {meta.reason && (
          <p className="flex items-start gap-1 text-[11px] text-neutral-600">
            <Info className="mt-0.5 h-3 w-3 shrink-0 text-neutral-400" />
            <span>{meta.reason}</span>
          </p>
        )}
        {meta.assignmentWarning && (
          <p className="flex items-start gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-1 text-[11px] text-amber-800">
            <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
            <span>{meta.assignmentWarning}</span>
          </p>
        )}
        {proposal.actionType === "BREAKDOWN_CARD_TASKS" && rootCard && (
          <p className="text-[11px] text-neutral-600">
            Target card:{" "}
            <span className="font-medium text-neutral-800">
              {rootCard.cardKey ? `${rootCard.cardKey}: ${rootCard.title}` : rootCard.title}
            </span>
          </p>
        )}
      </div>

      {/* Action item rows */}
      {draft.items.length > 0 && (
        <div className="space-y-1.5">
          {draft.items.map((item, idx) => (
            <ProposalCardEditRow
              key={item.key}
              actionType={proposal.actionType}
              draftItem={item}
              lists={lists}
              members={members}
              cardsById={cardsById}
              isBatch={draft.isBatch && displayStatus === "PENDING"}
              isEditing={isEditing && isActionable}
              canInteract={isActionable && !isSubmitting}
              onToggleSelected={() => handleToggleItem(idx)}
              onChange={(patch) => updateItem(idx, patch)}
            />
          ))}
        </div>
      )}

      {draft.isBatch && displayStatus === "PENDING" && built.selectedCount === 0 && (
        <p className="text-[11px] text-amber-700">
          Select at least 1 item to approve, or reject this proposal instead.
        </p>
      )}

      {/* Replay & decision result banners */}
      {isReplay && (
        <div className="flex items-center gap-1.5 rounded-md border border-blue-200 bg-blue-50 px-2 py-1.5 text-[11px] text-blue-800">
          <Info className="h-3.5 w-3.5 shrink-0" />
          <span>Already executed (idempotent replay).</span>
        </div>
      )}

      {resultSummary && (
        <div
          className={cn(
            "flex flex-wrap items-center justify-between gap-2 rounded-md border px-2 py-1.5 text-[11px]",
            proposal.status === "APPROVED"
              ? "border-emerald-200 bg-emerald-50 text-emerald-800"
              : "border-neutral-200 bg-white text-neutral-600"
          )}
        >
          <span className="inline-flex items-center gap-1.5">
            {proposal.status === "APPROVED" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : (
              <XCircle className="h-3.5 w-3.5 shrink-0" />
            )}
            {resultSummary.summary}
          </span>
          {resultSummary.primaryCardId && onOpenCard && (
            <button
              type="button"
              onClick={() => onOpenCard(resultSummary.primaryCardId!)}
              className="inline-flex cursor-pointer items-center gap-1 font-semibold text-emerald-700 underline hover:text-emerald-900"
            >
              Open card
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Kill-Switch notice */}
      {aiDisabledMessage && displayStatus === "PENDING" && (
        <div className="flex items-start gap-1.5 rounded-md border border-amber-200 bg-amber-50 px-2 py-1.5 text-[11px] text-amber-900">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{aiDisabledMessage}</span>
        </div>
      )}

      {/* Action error banner */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-rose-200 bg-rose-50 px-2 py-1.5 text-[11px] text-rose-800"
        >
          <span>{error.message}</span>
          <div className="flex items-center gap-1.5">
            {(error.kind === "OCC_CONFLICT" || error.kind === "NOT_FOUND") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRefresh}
                className="h-6 border-rose-300 bg-white px-2 text-[10px] text-rose-800 hover:bg-rose-100"
              >
                <RefreshCw className="mr-1 h-3 w-3" />
                Refresh Proposals
              </Button>
            )}
            {error.preserveIdempotencyKey && isActionable && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={handleRetry}
                disabled={isSubmitting}
                className="h-6 border-rose-300 bg-white px-2 text-[10px] text-rose-800 hover:bg-rose-100"
              >
                Retry
              </Button>
            )}
          </div>
        </div>
      )}

      {/* Permission notice */}
      {displayStatus === "PENDING" && !roleResolved && (
        <p className="text-[11px] text-neutral-500">Checking permissions...</p>
      )}
      {displayStatus === "PENDING" && roleResolved && !canDecide && (
        <p className="text-[11px] text-neutral-500">
          Only board Owners or PMs can approve or reject proposals.
        </p>
      )}

      {/* Footer actions */}
      {isActionable && (
        <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
          {confirmingReject ? (
            <>
              <span className="mr-auto text-[11px] font-medium text-rose-700">
                Reject this proposal?
              </span>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setConfirmingReject(false)}
                className="h-7 px-2.5 text-[11px]"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={isSubmitting}
                onClick={handleRejectConfirmed}
                className="h-7 bg-rose-600 px-2.5 text-[11px] text-white hover:bg-rose-700"
              >
                {isSubmitting ? <Loader2 className="mr-1 h-3 w-3 animate-spin" /> : null}
                Confirm Reject
              </Button>
            </>
          ) : (
            <>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isSubmitting}
                onClick={() => setConfirmingReject(true)}
                className="h-7 border-neutral-300 bg-white px-2.5 text-[11px] text-neutral-700 hover:bg-rose-50 hover:text-rose-700"
              >
                Reject
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canApprove}
                onClick={handleApprove}
                className="h-7 bg-primary-600 px-2.5 text-[11px] text-white hover:bg-primary-700 disabled:opacity-50"
              >
                {isSubmitting && <Loader2 className="mr-1 h-3 w-3 animate-spin" />}
                {approveLabel}
              </Button>
            </>
          )}
        </div>
      )}
    </div>
  );
};
