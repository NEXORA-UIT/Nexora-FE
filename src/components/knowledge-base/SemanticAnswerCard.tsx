import * as React from "react";
import {
  AlertCircle,
  Check,
  Copy,
  Loader2,
  MessageSquareShare,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import type { RAGAnswer, RAGCitation } from "@/types/knowledge-base";
import { CitationsList } from "./CitationsList";

export interface SemanticAnswerCardProps {
  answer: RAGAnswer | null;
  streamingText?: string;
  streamingCitations?: RAGCitation[];
  isStreaming?: boolean;
  onClear: () => void;
  onSelectCitation?: (citation: RAGCitation) => void;
  onContinueInChat?: (context: { question: string; citations: RAGCitation[] }) => void;
}

export const SemanticAnswerCard: React.FC<SemanticAnswerCardProps> = ({
  answer,
  streamingText = "",
  streamingCitations = [],
  isStreaming = false,
  onClear,
  onSelectCitation,
  onContinueInChat,
}) => {
  const [copied, setCopied] = React.useState(false);

  if (!answer && !isStreaming && !streamingText) {
    return null;
  }

  const displayText = answer ? answer.answer : streamingText;
  const displayCitations = answer ? answer.citations : streamingCitations;

  const handleCopy = async () => {
    if (!displayText) return;
    try {
      await navigator.clipboard.writeText(displayText);
      setCopied(true);
      toast.success("Answer copied to clipboard.");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Failed to copy answer.");
    }
  };

  return (
    <div className="relative space-y-3.5 overflow-hidden rounded-2xl border border-blue-200/80 bg-gradient-to-b from-blue-50/40 via-white to-white p-5 shadow-sm">
      {/* Header with question and controls */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-blue-600 text-white shadow-xs">
            {isStreaming ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Sparkles className="h-4 w-4" />
            )}
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-blue-700">
                {isStreaming ? "Generating Answer..." : "Grounded AI Answer"}
              </span>
              {answer?.refused && (
                <span className="rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                  Not grounded in documents
                </span>
              )}
            </div>
            {answer?.question && (
              <p className="line-clamp-1 text-xs font-semibold text-neutral-800">
                Q: “{answer.question}”
              </p>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1">
          {displayText && (
            <button
              type="button"
              onClick={() => void handleCopy()}
              title="Copy answer"
              aria-label="Copy answer"
              className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              {copied ? (
                <Check className="h-4 w-4 text-emerald-600" />
              ) : (
                <Copy className="h-4 w-4" />
              )}
            </button>
          )}
          <button
            type="button"
            onClick={onClear}
            title="Dismiss"
            aria-label="Dismiss answer"
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Answer Body */}
      {answer?.refused ? (
        <div className="flex items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50/70 p-3 text-xs text-amber-800">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <span>
            {answer.answer ||
              "Insufficient evidence found in the current documents to reliably answer this question."}
          </span>
        </div>
      ) : displayText ? (
        <SafeMarkdown content={displayText} className="text-xs sm:text-sm" />
      ) : (
        <p className="text-xs italic text-neutral-500">
          {isStreaming ? "Searching indexed documents..." : ""}
        </p>
      )}

      {/* Source Citations */}
      <CitationsList citations={displayCitations} onSelectCitation={onSelectCitation} />

      {/* Footer Actions */}
      {onContinueInChat && answer && !isStreaming && (
        <div className="flex justify-end pt-2">
          <button
            type="button"
            onClick={() =>
              onContinueInChat({
                question: answer.question,
                citations: answer.citations,
              })
            }
            className="inline-flex items-center gap-1.5 rounded-xl border border-blue-200 bg-white px-3 py-1.5 text-xs font-semibold text-blue-700 shadow-2xs transition-colors hover:bg-blue-50"
          >
            <MessageSquareShare className="h-3.5 w-3.5" />
            <span>Continue in AI Assistant</span>
          </button>
        </div>
      )}
    </div>
  );
};
