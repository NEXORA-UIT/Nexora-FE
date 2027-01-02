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
  hideAiDisabledBanner?: boolean;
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

const STATUS_TEXT_STYLES: Record<string, string> = {
  PENDING: "text-amber-700",
  APPROVED: "text-emerald-700",
  REJECTED: "text-rose-700",
  EXPIRED: "text-neutral-500",
};

const STATUS_DOT_STYLES: Record<string, string> = {
  PENDING: "bg-amber-500",
  APPROVED: "bg-emerald-500",
  REJECTED: "bg-rose-500",
  EXPIRED: "bg-neutral-400",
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
  hideAiDisabledBanner = false,
  isSubmitting = false,
  isReplay = false,
  error = null,
  compact = false,
  onDecide,
  onRefresh,
  onOpenCard,
}) => {
  const effectivePayload =
    proposal.status === "APPROVED" && proposal.editedPayload
      ? proposal.editedPayload
      : proposal.payloadJson;

  const [draft, setDraft] = useState<ProposalDraft>(() =>
    buildInitialDraft(proposal.actionType, effectivePayload)
  );
  const [isEditing, setIsEditing] = useState(false);
  const [confirmingReject, setConfirmingReject] = useState(false);
  const [lastAttemptDecision, setLastAttemptDecision] = useState<AiProposalDecision>("APPROVE");

  useEffect(() => {
    setDraft(buildInitialDraft(proposal.actionType, effectivePayload));
    setIsEditing(false);
    setConfirmingReject(false);
  }, [proposal.id, proposal.actionType, effectivePayload, proposal.status]);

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
  const hasVisibleRows =
    draft.items.length > 0 &&
    !(
      proposal.actionType === "CREATE_CARD" &&
      displayStatus !== "PENDING" &&
      !draft.items[0].title.trim()
    );

  return (
    <div
      data-testid={`proposal-card-${proposal.id}`}
      className={cn(
        "rounded-xl border border-neutral-200 bg-white text-xs",
        compact ? "p-3 space-y-2" : "p-3.5 space-y-2.5"
      )}
    >
      {/* Header: clean metadata line (no rainbow pills) */}
      <div className="flex items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px]">
          <span className="font-semibold text-neutral-700">
            {formatActionTypeLabel(proposal.actionType)}
          </span>
          <span className="text-neutral-300">·</span>
          <span
            className={cn(
              "inline-flex items-center gap-1 font-medium",
              STATUS_TEXT_STYLES[displayStatus] ?? STATUS_TEXT_STYLES.PENDING
            )}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                STATUS_DOT_STYLES[displayStatus] ?? STATUS_DOT_STYLES.PENDING
              )}
            />
            {displayStatus}
          </span>
          {expiresLabel && (
            <>
              <span className="text-neutral-300">·</span>
              <span className="inline-flex items-center gap-1 tabular-nums text-neutral-400">
                <Clock className="h-3 w-3" />
                {expiresLabel}
              </span>
            </>
          )}
        </div>

        {isActionable &&
          draft.items.length > 0 &&
          proposal.actionType !== "LINK_DEPENDENCIES" &&
          proposal.actionType !== "ARCHIVE_CARD" && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => setIsEditing((prev) => !prev)}
                className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-medium text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800"
              >
                <Pencil className="h-3 w-3" />
                {isEditing ? "Done" : "Edit"}
              </button>
              {built.isDirty && (
                <button
                  type="button"
                  onClick={handleResetEdits}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
                  title="Reset edits"
                >
                  <RotateCcw className="h-3 w-3" />
                  Reset
                </button>
              )}
            </div>
          )}
        {isActionable && proposal.actionType === "LINK_DEPENDENCIES" && (
          <span className="text-[10px] text-neutral-400">Select links to include</span>
        )}
      </div>

      {/* Summary & quiet metadata */}
      <div className="space-y-1">
        <p className="text-[13px] font-semibold leading-snug text-neutral-900">
          {proposal.summary}
        </p>
        {meta.reason && (
          <p className="text-[11px] leading-relaxed text-neutral-500">{meta.reason}</p>
        )}
        {meta.assignmentWarning && (
          <p className="flex items-center gap-1.5 text-[11px] text-amber-700">
            <AlertTriangle className="h-3 w-3 shrink-0" />
            <span>{meta.assignmentWarning}</span>
          </p>
        )}
        {proposal.actionType === "BREAKDOWN_CARD_TASKS" && rootCard && (
          <p className="text-[11px] text-neutral-500">
            Target:{" "}
            <span className="font-medium text-neutral-700">
              {rootCard.code ? `${rootCard.code}: ${rootCard.title}` : rootCard.title}
            </span>
          </p>
        )}
      </div>

      {/* Action item rows divided by hairlines (no nested boxes) */}
      {hasVisibleRows && (
        <div className="divide-y divide-neutral-100 border-t border-neutral-100">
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

      {/* Unified execution result / replay footer line (single quiet row) */}
      {(isReplay || resultSummary) && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-neutral-100 pt-2 text-[11px]">
          <span
            className={cn(
              "inline-flex flex-wrap items-center gap-1.5",
              proposal.status === "APPROVED" ? "text-emerald-700" : "text-neutral-600"
            )}
          >
            {proposal.status === "APPROVED" ? (
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
            ) : proposal.status === "REJECTED" ? (
              <XCircle className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
            ) : (
              <Info className="h-3.5 w-3.5 shrink-0 text-neutral-400" />
            )}
            {resultSummary && <span>{resultSummary.summary}</span>}
            {isReplay && (
              <span className="text-neutral-500">
                {resultSummary ? "· " : ""}Already executed (idempotent replay)
              </span>
            )}
          </span>
          {resultSummary?.primaryCardId && onOpenCard && (
            <button
              type="button"
              onClick={() => onOpenCard(resultSummary.primaryCardId!)}
              className="inline-flex cursor-pointer items-center gap-1 font-medium text-neutral-700 underline decoration-neutral-300 underline-offset-2 hover:text-neutral-900"
            >
              Open card
              <ExternalLink className="h-3 w-3" />
            </button>
          )}
        </div>
      )}

      {/* Kill-Switch notice (suppressed inside panel when parent shows one banner) */}
      {aiDisabledMessage && !hideAiDisabledBanner && displayStatus === "PENDING" && (
        <div className="flex items-start gap-1.5 border-t border-neutral-100 pt-2 text-[11px] text-amber-800">
          <ShieldAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>{aiDisabledMessage}</span>
        </div>
      )}

      {/* Action error: left accent border instead of noisy filled card */}
      {error && (
        <div
          role="alert"
          className="flex flex-wrap items-center justify-between gap-2 border-l-2 border-rose-500 bg-rose-50/50 py-1.5 pl-2.5 pr-2 text-[11px] text-rose-800"
        >
          <span>{error.message}</span>
          <div className="flex items-center gap-1.5">
            {(error.kind === "OCC_CONFLICT" || error.kind === "NOT_FOUND") && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRefresh}
                className="h-6 border-neutral-300 bg-white px-2 text-[11px] text-neutral-700 hover:bg-neutral-50"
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
                className="h-6 border-neutral-300 bg-white px-2 text-[11px] text-neutral-700 hover:bg-neutral-50"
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
