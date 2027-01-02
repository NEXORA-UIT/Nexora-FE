import * as React from "react";
import { Check, Columns2, Edit3, ExternalLink, List, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { WikiProposal } from "@/types/wiki";

export interface WikiAiDiffModalProps {
  isOpen: boolean;
  proposal: WikiProposal | null;
  onClose: () => void;
  onApprove: (proposalId: string, editedMarkdown?: string) => Promise<void>;
  onReject: (proposalId: string) => Promise<void>;
}

type DiffLine = {
  kind: "same" | "added" | "removed";
  oldNum: number | null;
  newNum: number | null;
  text: string;
};

function buildDiff(prev: string, next: string): DiffLine[] {
  const a = prev.split("\n");
  const b = next.split("\n");
  const n = a.length;
  const m = b.length;

  // Fallback for very large diffs to keep UI responsive
  if (n * m > 100_000) {
    const maxLen = Math.max(n, m);
    const out: DiffLine[] = [];
    for (let i = 0; i < maxLen; i += 1) {
      if (a[i] === b[i]) {
        if (b[i] !== undefined) out.push({ kind: "same", oldNum: i + 1, newNum: i + 1, text: b[i] });
      } else {
        if (a[i] !== undefined) out.push({ kind: "removed", oldNum: i + 1, newNum: null, text: a[i] });
        if (b[i] !== undefined) out.push({ kind: "added", oldNum: null, newNum: i + 1, text: b[i] });
      }
    }
    return out;
  }

  // LCS line diff
  const dp: Uint32Array[] = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      if (a[i] === b[j]) {
        dp[i][j] = dp[i + 1][j + 1] + 1;
      } else {
        dp[i][j] = Math.max(dp[i + 1][j], dp[i][j + 1]);
      }
    }
  }

  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      out.push({ kind: "same", oldNum: i + 1, newNum: j + 1, text: b[j] });
      i += 1;
      j += 1;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      out.push({ kind: "removed", oldNum: i + 1, newNum: null, text: a[i] });
      i += 1;
    } else {
      out.push({ kind: "added", oldNum: null, newNum: j + 1, text: b[j] });
      j += 1;
    }
  }
  while (i < n) {
    out.push({ kind: "removed", oldNum: i + 1, newNum: null, text: a[i] });
    i += 1;
  }
  while (j < m) {
    out.push({ kind: "added", oldNum: null, newNum: j + 1, text: b[j] });
    j += 1;
  }
  return out;
}

function parseSafePrUrl(url?: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === "http:" || parsed.protocol === "https:"
      ? parsed.toString()
      : null;
  } catch {
    return null;
  }
}

export const WikiAiDiffModal: React.FC<WikiAiDiffModalProps> = ({
  isOpen,
  proposal,
  onClose,
  onApprove,
  onReject,
}) => {
  const [busy, setBusy] = React.useState<"approve" | "reject" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [viewMode, setViewMode] = React.useState<"unified" | "split">("unified");
  const [isEditing, setIsEditing] = React.useState(false);
  const [editedMarkdown, setEditedMarkdown] = React.useState("");
  const inFlightRef = React.useRef(false);

  const proposalId = proposal?.id ?? null;
  React.useEffect(() => {
    if (isOpen && proposal) {
      setError(null);
      setBusy(null);
      inFlightRef.current = false;
      setIsEditing(false);
      setEditedMarkdown(proposal.payloadJson.proposedContentMarkdown ?? "");
    }
    // Reset only when modal opens or switches to a different proposal
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, proposalId]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && busy === null) {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, busy, onClose]);

  const previousMarkdown = proposal?.payloadJson.previousContentMarkdown ?? "";
  const originalProposedMarkdown = proposal?.payloadJson.proposedContentMarkdown ?? "";
  const isModifiedFromAi = editedMarkdown !== originalProposedMarkdown;
  const activeProposedMarkdown = editedMarkdown;
  const hasNoChanges = previousMarkdown === activeProposedMarkdown;

  const lines = React.useMemo(
    () => (isOpen && proposal && !isEditing ? buildDiff(previousMarkdown, activeProposedMarkdown) : []),
    [isOpen, proposal, isEditing, previousMarkdown, activeProposedMarkdown]
  );

  if (!isOpen || !proposal) return null;

  const rawSourceRefs = (proposal.payloadJson.sourceRefs ?? []) as Array<
    string | { ref: string; title?: string; url?: string | null }
  >;
  const sourceRefs = rawSourceRefs.map((src) =>
    typeof src === "string" ? { ref: src, title: src, url: null } : src
  );
  const fallbackCardKeys = proposal.payloadJson.linkedCardKeys ?? [];

  const handleAction = async (kind: "approve" | "reject") => {
    if (inFlightRef.current) return;
    inFlightRef.current = true;
    setBusy(kind);
    setError(null);
    try {
      if (kind === "approve") {
        await onApprove(proposal.id, isModifiedFromAi ? editedMarkdown : undefined);
      } else {
        await onReject(proposal.id);
      }
      onClose();
    } catch (err) {
      setError(
        getUserFacingApiError(
          err,
          kind === "approve"
            ? "Could not apply proposal."
            : "Could not reject proposal."
        )
      );
    } finally {
      inFlightRef.current = false;
      setBusy(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review AI wiki update"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      onClick={() => {
        if (busy === null) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[88vh] w-full max-w-4xl flex-col rounded-xl border border-slate-200 bg-white shadow-2xl"
      >
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-200/80 px-5 py-4">
          <div className="flex min-w-0 items-start gap-2.5">
            <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-[#2563EB]" aria-hidden="true" />
            <div className="min-w-0">
              <h3 className="flex items-center gap-2 truncate text-sm font-medium text-slate-900">
                <span className="truncate">{proposal.summary}</span>
                {isModifiedFromAi && (
                  <span className="shrink-0 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
                    Edited
                  </span>
                )}
              </h3>
              <p className="mt-0.5 text-xs text-slate-500">
                Base version <span className="tabular-nums">v{proposal.payloadJson.baseVersion}</span>
                {proposal.payloadJson.diffSummary ? ` · ${proposal.payloadJson.diffSummary}` : ""}
              </p>

              {(sourceRefs.length > 0 || fallbackCardKeys.length > 0) && (
                <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px] text-slate-500">
                  <span>Based on</span>
                  {sourceRefs.length > 0
                    ? sourceRefs.map((src, idx) => {
                        const safeUrl = parseSafePrUrl(src.url);
                        if (safeUrl) {
                          return (
                            <a
                              key={`${src.ref}-${idx}`}
                              href={safeUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700 hover:border-[#2563EB] hover:text-[#2563EB]"
                            >
                              {src.ref}
                              <ExternalLink className="h-2.5 w-2.5" aria-hidden="true" />
                            </a>
                          );
                        }
                        return (
                          <span
                            key={`${src.ref}-${idx}`}
                            title={src.title}
                            className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                          >
                            {src.ref}
                          </span>
                        );
                      })
                    : fallbackCardKeys.map((key) => (
                        <span
                          key={key}
                          className="rounded border border-slate-200 bg-slate-50 px-1.5 py-0.5 font-mono text-[11px] text-slate-700"
                        >
                          #{key}
                        </span>
                      ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2">
            {!isEditing && (
              <div
                role="group"
                aria-label="Diff view mode"
                className="inline-flex items-center rounded-md border border-slate-200 bg-slate-100/80 p-0.5"
              >
                <button
                  type="button"
                  aria-pressed={viewMode === "unified"}
                  onClick={() => setViewMode("unified")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors ${
                    viewMode === "unified"
                      ? "bg-white font-medium text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <List className="h-3 w-3" aria-hidden="true" />
                  Unified
                </button>
                <button
                  type="button"
                  aria-pressed={viewMode === "split"}
                  onClick={() => setViewMode("split")}
                  className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors ${
                    viewMode === "split"
                      ? "bg-white font-medium text-slate-900 shadow-2xs"
                      : "text-slate-500 hover:text-slate-800"
                  }`}
                >
                  <Columns2 className="h-3 w-3" aria-hidden="true" />
                  Split
                </button>
              </div>
            )}

            <button
              type="button"
              aria-label="Close AI diff modal"
              disabled={busy !== null}
              onClick={() => {
                if (busy === null) onClose();
              }}
              className="rounded-md p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="min-h-0 flex-1 overflow-auto p-5">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              {error}
            </div>
          )}

          {isEditing ? (
            <div className="space-y-2">
              <label
                htmlFor="ai-diff-edit-textarea"
                className="block text-xs font-medium text-slate-700"
              >
                Edit suggested Markdown before approving
              </label>
              {editedMarkdown.trim() === "" && (
                <p role="alert" className="text-xs text-amber-700">
                  Warning: Approving empty content will clear this page body.
                </p>
              )}
              <textarea
                id="ai-diff-edit-textarea"
                aria-label="Edit suggestion markdown"
                value={editedMarkdown}
                onChange={(e) => setEditedMarkdown(e.target.value)}
                rows={14}
                className="w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs leading-relaxed text-slate-900 focus:border-[#2563EB] focus:bg-white focus:outline-none"
              />
            </div>
          ) : hasNoChanges ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-xs text-slate-500">
              No changes detected between the current version and this suggestion.
            </div>
          ) : viewMode === "unified" ? (
            <div className="overflow-hidden rounded-lg border border-slate-200 bg-white font-mono text-xs leading-relaxed">
              {lines.map((line, idx) => (
                <div
                  key={`${idx}-${line.kind}`}
                  className={`flex items-start px-2 py-0.5 ${
                    line.kind === "added"
                      ? "bg-emerald-50 text-emerald-900"
                      : line.kind === "removed"
                        ? "bg-rose-50 text-rose-900"
                        : "text-slate-700"
                  }`}
                >
                  <span className="w-8 shrink-0 select-none pr-2 text-right text-[11px] tabular-nums text-slate-400">
                    {line.oldNum ?? ""}
                  </span>
                  <span className="w-8 shrink-0 select-none pr-2 text-right text-[11px] tabular-nums text-slate-400">
                    {line.newNum ?? ""}
                  </span>
                  <span className="w-4 shrink-0 select-none opacity-70">
                    {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
                  </span>
                  <span className="min-w-0 flex-1 whitespace-pre-wrap break-words">
                    {line.text || " "}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-600">
                  Current (v{proposal.payloadJson.baseVersion})
                </div>
                <pre className="max-h-[50vh] overflow-auto p-3 font-mono text-xs leading-relaxed text-slate-700">
                  {previousMarkdown}
                </pre>
              </div>
              <div className="overflow-hidden rounded-lg border border-slate-200 bg-white">
                <div className="border-b border-slate-100 bg-emerald-50/70 px-3 py-1.5 text-[11px] font-medium text-emerald-800">
                  Suggested update
                </div>
                <pre className="max-h-[50vh] overflow-auto p-3 font-mono text-xs leading-relaxed text-slate-800">
                  {activeProposedMarkdown}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => setIsEditing((prev) => !prev)}
            className="h-8 gap-1.5 rounded-md border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            {isEditing ? "Preview diff" : "Edit suggestion"}
          </Button>

          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleAction("reject")}
              className="h-8 gap-1.5 rounded-md border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              {busy === "reject" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Reject
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={busy !== null}
              onClick={() => void handleAction("approve")}
              className="h-8 gap-1.5 rounded-md bg-[#2563EB] text-xs font-medium text-white shadow-none hover:bg-blue-700"
            >
              {busy === "approve" ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Check className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              Approve & create version
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
};
