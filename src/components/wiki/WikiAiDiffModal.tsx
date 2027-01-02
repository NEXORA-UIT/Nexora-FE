import * as React from "react";
import { Check, Loader2, Sparkles, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { WikiProposal } from "@/types/wiki";

export interface WikiAiDiffModalProps {
  isOpen: boolean;
  proposal: WikiProposal | null;
  onClose: () => void;
  onApprove: (proposalId: string) => Promise<void>;
  onReject: (proposalId: string) => Promise<void>;
}

type DiffLine = { kind: "same" | "added" | "removed"; text: string };

function buildDiff(prev: string, next: string): DiffLine[] {
  const a = prev.split("\n");
  const b = next.split("\n");
  const maxLen = Math.max(a.length, b.length);
  const out: DiffLine[] = [];
  for (let i = 0; i < maxLen; i += 1) {
    if (a[i] === b[i]) {
      if (b[i] !== undefined) out.push({ kind: "same", text: b[i] });
    } else {
      if (a[i] !== undefined) out.push({ kind: "removed", text: a[i] });
      if (b[i] !== undefined) out.push({ kind: "added", text: b[i] });
    }
  }
  return out;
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

  React.useEffect(() => {
    if (isOpen) {
      setError(null);
      setBusy(null);
    }
  }, [isOpen, proposal?.id]);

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

  if (!isOpen || !proposal) return null;

  const lines = buildDiff(
    proposal.payloadJson.previousContentMarkdown ?? "",
    proposal.payloadJson.proposedContentMarkdown ?? ""
  );

  const handleAction = async (kind: "approve" | "reject") => {
    setBusy(kind);
    setError(null);
    try {
      if (kind === "approve") {
        await onApprove(proposal.id);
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
      setBusy(null);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Review AI wiki update"
      className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4 backdrop-blur-xs"
      onClick={() => {
        if (busy === null) onClose();
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-[85vh] w-full max-w-3xl flex-col rounded-2xl border border-neutral-200 bg-white shadow-xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-primary-600" aria-hidden="true" />
            <div>
              <h3 className="text-sm font-bold text-neutral-900">{proposal.summary}</h3>
              <p className="text-[11px] text-neutral-500">
                Base version v{proposal.payloadJson.baseVersion} ·{" "}
                {proposal.payloadJson.diffSummary || "Proposed markdown update"}
              </p>
            </div>
          </div>
          <button
            type="button"
            aria-label="Close AI diff modal"
            disabled={busy !== null}
            onClick={() => {
              if (busy === null) onClose();
            }}
            className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 disabled:opacity-50"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-5">
          {error && (
            <div
              role="alert"
              className="mb-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-700"
            >
              {error}
            </div>
          )}

          <div className="rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs leading-relaxed">
            {lines.map((line, idx) => (
              <div
                key={`${idx}-${line.kind}`}
                className={`whitespace-pre-wrap break-words px-2 py-0.5 ${
                  line.kind === "added"
                    ? "bg-emerald-50 text-emerald-800"
                    : line.kind === "removed"
                      ? "bg-rose-50 text-rose-800"
                      : "text-neutral-600"
                }`}
              >
                <span className="mr-2 inline-block w-3 select-none opacity-60">
                  {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
                </span>
                {line.text || " "}
              </div>
            ))}
          </div>
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-neutral-100 px-5 py-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={busy !== null}
            onClick={() => void handleAction("reject")}
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            {busy === "reject" && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
            Reject
          </Button>
          <Button
            type="button"
            size="sm"
            disabled={busy !== null}
            onClick={() => void handleAction("approve")}
            className="h-8 gap-1.5 rounded-lg bg-primary-600 text-xs text-white hover:bg-primary-700"
          >
            {busy === "approve" ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            Approve & apply
          </Button>
        </div>
      </div>
    </div>
  );
};
