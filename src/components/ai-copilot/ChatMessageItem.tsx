import React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { AlertTriangle, CheckCircle2, Info, Loader2, Sparkles, User } from "lucide-react";
import type { AiCitation, AiProposalSummary, ChatMessage, GitHubReference } from "@/types/ai";
import { cn } from "@/lib/utils";
import { CitationBadge } from "./CitationBadge";
import { CitationsBlock } from "./CitationsBlock";
import { GitHubReferencesBlock } from "./GitHubReferencesBlock";
import { InlineCardBadge } from "./InlineCardBadge";
import { InlineDocBadge } from "./InlineDocBadge";
import { InlineGitHubBadge } from "./InlineGitHubBadge";
import { ProposalResolvedChip } from "./ProposalResolvedChip";
import { ProposalSummarySlot } from "./ProposalSummarySlot";
import { ReferencedCardsBlock } from "./ReferencedCardsBlock";
import { extractProposalMeta } from "./proposal-utils";

export interface ChatMessageItemProps {
  message: ChatMessage;
  proposals?: AiProposalSummary[];
  onSelectCard?: (cardId: string) => void;
  onSelectDoc?: (citation: AiCitation) => void;
  onOpenProposalPanel?: (proposal: AiProposalSummary) => void;
  renderProposals?: (proposals: AiProposalSummary[]) => React.ReactNode;
  className?: string;
}

const TOKEN_REGEX = /(\[(?:C|S|G)\d+\])/g;

function isSafeHref(href: string | undefined): boolean {
  if (!href) return false;
  try {
    const parsed = new URL(href, window.location.origin);
    return (
      parsed.protocol === "http:" ||
      parsed.protocol === "https:" ||
      parsed.protocol === "mailto:"
    );
  } catch {
    return false;
  }
}

export const ChatMessageItem: React.FC<ChatMessageItemProps> = ({
  message,
  proposals = [],
  onSelectCard,
  onSelectDoc,
  onOpenProposalPanel,
  renderProposals,
  className,
}) => {
  const isUser = message.sender === "user";

  const cardMap = React.useMemo(() => {
    const map = new Map<string, NonNullable<ChatMessage["referencedCards"]>[number]>();
    (message.referencedCards ?? []).forEach((card, idx) => {
      map.set(card.label || `[C${idx + 1}]`, card);
    });
    return map;
  }, [message.referencedCards]);

  const docMap = React.useMemo(() => {
    const map = new Map<string, AiCitation>();
    (message.citations ?? []).forEach((cit, idx) => {
      map.set(cit.label || `[S${idx + 1}]`, cit);
    });
    return map;
  }, [message.citations]);

  const githubMap = React.useMemo(() => {
    const map = new Map<string, GitHubReference>();
    (message.githubReferences ?? []).forEach((ref, idx) => {
      map.set(ref.label || `[G${idx + 1}]`, ref);
    });
    return map;
  }, [message.githubReferences]);

  const { pendingProposals, resolvedProposals } = React.useMemo(() => {
    const pending: AiProposalSummary[] = [];
    const resolved: AiProposalSummary[] = [];
    for (const prop of proposals) {
      const meta = extractProposalMeta(prop);
      if (prop.status === "PENDING" && !meta.isExpired) {
        pending.push(prop);
      } else {
        resolved.push(prop);
      }
    }
    return { pendingProposals: pending, resolvedProposals: resolved };
  }, [proposals]);

  const renderInlineTokens = React.useCallback(
    (children: React.ReactNode): React.ReactNode =>
      React.Children.map(children, (child) => {
        if (typeof child !== "string") return child;
        const parts = child.split(TOKEN_REGEX);
        if (parts.length === 1) return child;

        return parts.map((part, idx) => {
          if (/^\[C\d+\]$/.test(part)) {
            const card = cardMap.get(part);
            if (!card) {
              return (
                <span
                  key={`c-miss-${idx}`}
                  title="Source card unavailable"
                  className="mx-0.5 inline-flex items-center rounded-md border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-500"
                >
                  {part}
                </span>
              );
            }
            return (
              <InlineCardBadge
                key={`c-${idx}-${card.card_id}`}
                label={part}
                cardId={card.card_id}
                title={card.title}
                onSelectCard={onSelectCard}
              />
            );
          }

          if (/^\[S\d+\]$/.test(part)) {
            const cit = docMap.get(part);
            if (!cit) {
              return (
                <InlineDocBadge
                  key={`s-miss-${idx}`}
                  label={part}
                  fileName="Unavailable"
                  available={false}
                />
              );
            }
            const isWiki =
              cit.type === "WIKI_PAGE" ||
              cit.sourceType === "wiki_page" ||
              Boolean(cit.pageId);
            const hasTarget = isWiki ? Boolean(cit.pageId) : Boolean(cit.documentId);
            if (isWiki && hasTarget) {
              return (
                <CitationBadge
                  key={`s-${idx}-${cit.chunkId}`}
                  label={part}
                  title={cit.fileName}
                  snippet={cit.snippet}
                  pageNumber={cit.pageNumber}
                  headingAnchor={cit.headingAnchor}
                  versionMismatch={cit.versionMismatch}
                  onSelect={onSelectDoc ? () => onSelectDoc(cit) : undefined}
                />
              );
            }
            return (
              <InlineDocBadge
                key={`s-${idx}-${cit.chunkId}`}
                label={part}
                fileName={cit.fileName}
                pageNumber={cit.pageNumber}
                available={hasTarget}
                onSelect={hasTarget && onSelectDoc ? () => onSelectDoc(cit) : undefined}
              />
            );
          }

          if (/^\[G\d+\]$/.test(part)) {
            const ref = githubMap.get(part);
            return (
              <InlineGitHubBadge
                key={`g-${idx}-${ref?.repo ?? "miss"}`}
                label={part}
                reference={ref}
              />
            );
          }

          return <React.Fragment key={`t-${idx}`}>{part}</React.Fragment>;
        });
      }),
    [cardMap, docMap, githubMap, onSelectCard, onSelectDoc]
  );

  if (isUser) {
    return (
      <div
        data-message-id={message.id}
        data-persisted={message.isPersisted ? "true" : "false"}
        className={cn("mb-4 flex justify-end gap-2", className)}
      >
        <div className="max-w-[85%] sm:max-w-[78%]">
          <div className="rounded-2xl rounded-tr-xs bg-primary-600 px-4 py-2.5 text-sm text-white shadow-xs">
            <p className="whitespace-pre-wrap text-white">{message.text}</p>
          </div>
          <span className="mt-1 block px-1 text-right text-[10px] text-neutral-400">
            {message.timestamp}
          </span>
        </div>
        <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-100 text-primary-700 shadow-xs">
          <User className="h-4 w-4" />
        </div>
      </div>
    );
  }

  return (
    <div
      data-message-id={message.id}
      data-persisted={message.isPersisted ? "true" : "false"}
      className={cn("mb-4 flex items-start gap-2.5", className)}
    >
      <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary-600 text-white shadow-xs">
        {message.isStreaming ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <Sparkles className="h-4 w-4" />
        )}
      </div>

      <div className="max-w-[90%] flex-1 sm:max-w-[85%]">
        <div className="rounded-2xl rounded-tl-xs border border-neutral-200/90 bg-white p-3.5 shadow-xs">
          {/* Insufficient evidence banner */}
          {message.status === "insufficient_evidence" && (
            <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-amber-200/80 bg-amber-50 p-2.5 text-xs text-amber-800">
              <Info className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div>
                <span className="font-semibold">Insufficient evidence:</span> Data in the selected
                scope may not contain enough details to fully answer this question.
              </div>
            </div>
          )}

          {/* Error banner */}
          {message.status === "error" && (
            <div className="mb-2.5 flex items-start gap-2 rounded-lg border border-red-200/80 bg-red-50 p-2.5 text-xs text-red-700">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
              <div>
                <span className="font-semibold">Processing error:</span> Unable to complete
                analysis. Please try again.
              </div>
            </div>
          )}

          {/* Message content (safe Markdown without rehype-raw) */}
          <div className="space-y-2 text-sm leading-relaxed text-neutral-800">
            {message.text ? (
              <ReactMarkdown
                remarkPlugins={[remarkGfm]}
                components={{
                  p: ({ children }) => <p className="leading-relaxed">{renderInlineTokens(children)}</p>,
                  strong: ({ children }) => <strong>{renderInlineTokens(children)}</strong>,
                  em: ({ children }) => <em>{renderInlineTokens(children)}</em>,
                  li: ({ children }) => <li className="ml-4 list-disc">{renderInlineTokens(children)}</li>,
                  ul: ({ children }) => <ul className="space-y-1 py-1">{children}</ul>,
                  ol: ({ children }) => <ol className="space-y-1 py-1">{children}</ol>,
                  h1: ({ children }) => <h3 className="text-base font-bold text-neutral-900">{renderInlineTokens(children)}</h3>,
                  h2: ({ children }) => <h4 className="text-sm font-bold text-neutral-900">{renderInlineTokens(children)}</h4>,
                  h3: ({ children }) => <h5 className="text-sm font-semibold text-neutral-900">{renderInlineTokens(children)}</h5>,
                  blockquote: ({ children }) => (
                    <blockquote className="border-l-2 border-primary-300 pl-3 italic text-neutral-600">
                      {children}
                    </blockquote>
                  ),
                  table: ({ children }) => (
                    <div className="overflow-x-auto">
                      <table className="w-full border-collapse border border-neutral-200 text-xs">
                        {children}
                      </table>
                    </div>
                  ),
                  th: ({ children }) => (
                    <th className="border border-neutral-200 bg-neutral-50 px-2 py-1 text-left font-semibold">
                      {renderInlineTokens(children)}
                    </th>
                  ),
                  td: ({ children }) => (
                    <td className="border border-neutral-200 px-2 py-1">
                      {renderInlineTokens(children)}
                    </td>
                  ),
                  code: ({ className: codeClass, children }) => {
                    const isBlock = Boolean(codeClass);
                    return isBlock ? (
                      <code className={cn("block overflow-x-auto rounded-lg bg-neutral-900 p-3 font-mono text-xs text-neutral-100", codeClass)}>
                        {children}
                      </code>
                    ) : (
                      <code className="rounded bg-neutral-100 px-1 py-0.5 font-mono text-xs text-neutral-800">
                        {children}
                      </code>
                    );
                  },
                  pre: ({ children }) => <pre className="my-2 overflow-x-auto">{children}</pre>,
                  a: ({ href, children }) =>
                    isSafeHref(href) ? (
                      <a
                        href={href}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="font-medium text-primary-700 underline hover:text-primary-800"
                      >
                        {children}
                      </a>
                    ) : (
                      <span className="text-neutral-600">{children}</span>
                    ),
                  img: ({ alt }) => (
                    <span className="inline-block rounded bg-neutral-100 px-1.5 py-0.5 text-[11px] text-neutral-500">
                      {alt ? `[Image: ${alt}]` : "[External image blocked]"}
                    </span>
                  ),
                }}
              >
                {message.text}
              </ReactMarkdown>
            ) : message.isStreaming ? (
              <span className="text-xs text-neutral-400">Thinking...</span>
            ) : null}
          </div>

          {/* Referenced Cards Block */}
          {message.referencedCards && message.referencedCards.length > 0 && (
            <ReferencedCardsBlock cards={message.referencedCards} onSelectCard={onSelectCard} />
          )}

          {/* Citations Block */}
          {message.citations && message.citations.length > 0 && (
            <CitationsBlock citations={message.citations} onSelectDoc={onSelectDoc} />
          )}

          {/* GitHub References Block */}
          {message.githubReferences && message.githubReferences.length > 0 && (
            <GitHubReferencesBlock references={message.githubReferences} />
          )}

          {/* Pending proposals render full card; resolved proposals collapse to 1-line chip */}
          {pendingProposals.length > 0 &&
            (renderProposals ? (
              renderProposals(pendingProposals)
            ) : (
              <ProposalSummarySlot proposals={pendingProposals} />
            ))}
          {resolvedProposals.length > 0 && (
            <div className="mt-2.5 space-y-1.5 border-t border-neutral-100 pt-2">
              {resolvedProposals.map((proposal) => (
                <ProposalResolvedChip
                  key={proposal.id}
                  proposal={proposal}
                  onOpenProposalPanel={onOpenProposalPanel}
                />
              ))}
            </div>
          )}
        </div>

        <div className="mt-1 flex flex-wrap items-center gap-2 px-1 text-[10px] text-neutral-400">
          <span>{message.timestamp}</span>
          {message.isStreaming && <span className="font-semibold text-primary-600">Streaming...</span>}
          {message.stopped && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 font-semibold text-amber-800">
              Stopped
            </span>
          )}
          {message.isPersisted && (
            <span className="inline-flex items-center gap-0.5 text-emerald-600">
              <CheckCircle2 className="h-3 w-3" />
              Saved
            </span>
          )}
        </div>
      </div>
    </div>
  );
};
