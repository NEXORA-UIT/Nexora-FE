import React, { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  Maximize2,
  MessageSquarePlus,
  Sparkles,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { formatDecisionResult } from "./proposal-utils";
import { ROUTES } from "@/constants/routes";
import { useWorkspaceOwnership } from "@/hooks/useWorkspaceOwnership";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { cn } from "@/lib/utils";
import type {
  AiCitation,
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
} from "@/types/ai";
import { AiDocumentPreviewDrawer, type AiDocumentPreviewTarget } from "./AiDocumentPreviewDrawer";
import { BoardProposalsPanel } from "./BoardProposalsPanel";
import { ChatInputBar } from "./ChatInputBar";
import { ChatMessageItem } from "./ChatMessageItem";
import { PromptSuggestionsBar, PromptSuggestionsGrid } from "./PromptSuggestionsBar";
import { ProposalResolvedChip } from "./ProposalResolvedChip";
import { ProposalReviewCard } from "./ProposalReviewCard";
import { partitionConversationProposals } from "./proposal-utils";
import { useAiProposalRealtime } from "./useAiProposalRealtime";

export interface AiCopilotDrawerProps {
  boardId: string;
  boardTitle?: string;
  onSelectCard?: (cardId: string) => void;
  className?: string;
}

export const AiCopilotDrawer: React.FC<AiCopilotDrawerProps> = ({
  boardId,
  boardTitle,
  onSelectCard,
  className,
}) => {
  const navigate = useNavigate();
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const [previewTarget, setPreviewTarget] = useState<AiDocumentPreviewTarget | null>(null);
  const [isProposalsPanelOpen, setIsProposalsPanelOpen] = useState(false);
  const [proposalFilter, setProposalFilter] = useState<AiProposalFilterStatus>("ALL");

  const {
    isOpen,
    activeBoardId: storeBoardId,
    activeConversationId,
    wikiContext,
    scopeMode,
    setScopeMode,
    clearWikiContext,
    closeDrawer,
    messages,
    isThinking,
    thinkingStep,
    chatError,
    aiDisabledMessage,
    proposalsByBoard,
    allProposalsByBoard,
    proposalsByConversation,
    pendingProposalCount,
    isLoadingProposals,
    decidingProposalIds,
    proposalErrors,
    proposalReplays,
    boardMetaByBoard,
    sendMessage,
    cancelStream,
    startNewConversation,
    setActiveBoardId,
    loadPendingProposals,
    loadBoardProposals,
    loadBoardProposalMeta,
    decideProposal,
    selectConversation,
    clearAiDisabledMessage,
  } = useAiCopilotStore();

  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const { isWorkspaceOwner } = useWorkspaceOwnership(activeWorkspaceId ?? undefined, currentUserId);
  const boardMeta = boardId ? boardMetaByBoard[boardId] : undefined;

  useAiProposalRealtime(isOpen || isProposalsPanelOpen ? boardId : null);

  // Close the board proposals panel if the user navigates to a different board
  useEffect(() => {
    setIsProposalsPanelOpen(false);
    setProposalFilter("ALL");
  }, [boardId]);

  // Never stack the copilot drawer and proposals panel at the same time
  useEffect(() => {
    if (isOpen && isProposalsPanelOpen) {
      setIsProposalsPanelOpen(false);
    }
  }, [isOpen, isProposalsPanelOpen]);

  // Sync activeBoardId when drawer or proposals panel is open for a different board
  useEffect(() => {
    if ((isOpen || isProposalsPanelOpen) && boardId && storeBoardId !== boardId) {
      setActiveBoardId(boardId);
    }
  }, [isOpen, isProposalsPanelOpen, boardId, storeBoardId, setActiveBoardId]);

  useEffect(() => {
    if ((isOpen || isProposalsPanelOpen) && boardId) {
      void loadBoardProposalMeta(boardId, { isWorkspaceOwner });
    }
  }, [isOpen, isProposalsPanelOpen, boardId, isWorkspaceOwner, loadBoardProposalMeta]);

  // Auto-scroll to bottom on new messages or thinking change
  useEffect(() => {
    if (isOpen && typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isThinking, isOpen]);

  // Close drawer on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && !previewTarget && !isProposalsPanelOpen && !document.querySelector('[role="dialog"],[role="alertdialog"],dialog[open],[role="menu"]')) {
        useAiCopilotStore.getState().closeDrawer();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, previewTarget, isProposalsPanelOpen]);

  const conversationProposals = useMemo(
    () =>
      activeConversationId
        ? (proposalsByConversation[activeConversationId] ?? [])
        : [],
    [activeConversationId, proposalsByConversation]
  );

  const proposalsById = useMemo(() => {
    const map = new Map<string, AiProposalSummary>();
    for (const p of allProposalsByBoard[boardId] ?? []) map.set(p.id, p);
    for (const p of proposalsByBoard[boardId] ?? []) map.set(p.id, p);
    for (const p of conversationProposals) map.set(p.id, p);
    return map;
  }, [allProposalsByBoard, boardId, conversationProposals, proposalsByBoard]);

  const partitionedProposals = useMemo(
    () =>
      partitionConversationProposals(
        messages,
        conversationProposals,
        proposalsById
      ),
    [conversationProposals, messages, proposalsById]
  );

  if (!isOpen && !isProposalsPanelOpen) return null;

  const handleSend = (text: string,options?:{githubEnabled:boolean}) => {
    void sendMessage(text, boardId, options);
  };

  const handleExpandToFullPage = () => {
    closeDrawer();
    const qs = boardId ? `?boardId=${encodeURIComponent(boardId)}` : "";
    navigate(`${ROUTES.AI_ASSISTANT}${qs}`);
  };

  const handleSelectDoc = (citation: AiCitation) => {
    const isWikiCitation =
      citation.type === "WIKI_PAGE" ||
      citation.sourceType === "wiki_page" ||
      Boolean(citation.pageId);
    if (isWikiCitation) {
      if (!citation.pageId) {
        toast.error("Source wiki page is no longer available.");
        return;
      }
      // Never put raw snippet text in URL; pass highlight via router location.state
      const params = new URLSearchParams();
      if (citation.headingAnchor) params.set("anchor", citation.headingAnchor);
      const qs = params.toString();
      closeDrawer();
      navigate(`${ROUTES.WIKI_PAGES}/${encodeURIComponent(citation.pageId)}${qs ? `?${qs}` : ""}`, {
        state: citation.snippet ? { highlightSnippet: citation.snippet.slice(0, 160) } : undefined,
      });
      return;
    }
    if (!citation.documentId) {
      toast.error("Source document is no longer available.");
      return;
    }
    setPreviewTarget({
      documentId: citation.documentId,
      fileName: citation.fileName,
      pageNumber: citation.pageNumber ?? null,
    });
  };

  const panelSource =
    allProposalsByBoard[boardId] ?? proposalsByBoard[boardId] ?? [];
  const panelProposals =
    proposalFilter === "ALL"
      ? panelSource
      : panelSource.filter((p) => p.status === proposalFilter);

  const handleOpenProposalPanel = () => {
    setProposalFilter("ALL");
    closeDrawer();
    setIsProposalsPanelOpen(true);
    void loadBoardProposals(boardId, "ALL");
  };

  const handleDecideProposal = async (
    proposalId: string,
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ) => {
    const outcome = await decideProposal(boardId, proposalId, decision, editedPayload);
    if (outcome.ok && outcome.response && !outcome.response.idempotentReplay) {
      if (decision === "APPROVE") {
        const resultInfo = formatDecisionResult(
          outcome.response.proposal.actionType,
          outcome.response.result
        );
        const primaryCardId = resultInfo.primaryCardId;
        toast.success(
          resultInfo.summary || "Proposal approved and applied to board.",
          primaryCardId && onSelectCard
            ? {
                action: {
                  label: "Jump to card",
                  onClick: () => onSelectCard(primaryCardId),
                },
              }
            : undefined
        );
      } else {
        toast.success("Proposal rejected.");
      }
    }
  };

  const handleRefreshProposals = () => {
    void loadPendingProposals(boardId);
    void loadBoardProposals(boardId, "ALL");
    void loadBoardProposalMeta(boardId, { force: true, isWorkspaceOwner });
    if (activeConversationId) {
      void selectConversation(activeConversationId, boardId);
    }
  };

  const renderProposalCards = (items: AiProposalSummary[]) => (
    <div className="mt-2 space-y-2 border-t border-neutral-100 pt-2">
      {items.map((proposal) => (
        <ProposalReviewCard
          key={proposal.id}
          proposal={proposal}
          lists={boardMeta?.lists ?? []}
          members={boardMeta?.members ?? []}
          cards={boardMeta?.cards ?? []}
          canDecide={boardMeta?.canDecide ?? false}
          roleResolved={boardMeta?.roleResolved ?? false}
          aiDisabledMessage={aiDisabledMessage}
          isSubmitting={decidingProposalIds.includes(proposal.id)}
          isReplay={Boolean(proposalReplays[proposal.id])}
          error={proposalErrors[proposal.id] ?? null}
          compact={true}
          onDecide={(decision, editedPayload) =>
            handleDecideProposal(proposal.id, decision, editedPayload)
          }
          onRefresh={handleRefreshProposals}
          onOpenCard={onSelectCard}
        />
      ))}
    </div>
  );

  return (
    <>
      {isOpen && (
        <>
          {/* Mobile Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm sm:hidden"
            onClick={closeDrawer}
            aria-hidden="true"
          />

          {/* Slide-over Drawer Panel */}
          <aside
            className={cn(
              "fixed right-0 top-0 z-50 !mt-0 flex h-[100dvh] w-full flex-col border-l border-neutral-200/90 bg-white shadow-2xl transition-[transform,opacity] duration-300 ease-in-out sm:top-14 sm:h-[calc(100dvh-3.5rem)] sm:w-[460px]",
              className
            )}
            aria-label="AI Copilot Drawer"
          >
        {/* Header */}
        <header className="flex shrink-0 items-center justify-between border-b border-neutral-100 bg-neutral-50/50 px-4 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white shadow-xs">
              <Sparkles className="h-4 w-4" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h2 className="truncate text-sm font-bold text-neutral-900">AI Copilot</h2>
                <span className="rounded-md bg-primary-100 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">
                  LIVE
                </span>
              </div>
              <p className="truncate text-xs text-neutral-500">
                {boardTitle ? `Board: ${boardTitle}` : "Smart Board Analysis Assistant"}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={startNewConversation}
                title="New conversation"
                aria-label="New conversation"
                className="cursor-pointer rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              >
                <MessageSquarePlus className="h-4 w-4" />
              </button>
            )}

            <button
              type="button"
              onClick={handleExpandToFullPage}
              title="Open full page"
              aria-label="Open full page"
              className="cursor-pointer rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <Maximize2 className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={closeDrawer}
              title="Close"
              aria-label="Close"
              className="cursor-pointer rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </header>

        {wikiContext && (
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-primary-100 bg-primary-50/70 px-4 py-2">
            <div className="min-w-0">
              <span className="block truncate text-xs font-medium text-primary-800">
                Context: Wiki · {wikiContext.title}
              </span>
              {wikiContext.snippet && (
                <span className="block truncate text-[11px] text-primary-700/80">
                  “{wikiContext.snippet}”
                </span>
              )}
            </div>
            <button
              type="button"
              aria-label="Remove wiki context"
              onClick={clearWikiContext}
              className="shrink-0 rounded p-0.5 text-primary-600 hover:bg-primary-100 hover:text-primary-900"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {/* Explicit Scope Selector */}
        <div className="flex shrink-0 items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-1.5 text-xs">
          <label htmlFor="copilot-scope-select" className="text-slate-500">
            Search in
          </label>
          <select
            id="copilot-scope-select"
            aria-label="Search scope"
            value={scopeMode}
            onChange={(e) =>
              setScopeMode(e.target.value as "selected_text" | "page" | "board" | "workspace")
            }
            className="h-7 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            {wikiContext?.snippet && <option value="selected_text">Selected text</option>}
            {wikiContext?.pageId && <option value="page">This page</option>}
            {boardId && <option value="board">Current board</option>}
            <option value="workspace">Entire workspace</option>
          </select>
        </div>

        {/* Message Viewport */}
        <div className="flex-1 space-y-2 overflow-y-auto px-4 py-4">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center p-4 text-center">
              <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 shadow-xs">
                <Bot className="h-6 w-6" />
              </div>
              <h3 className="text-base font-semibold text-neutral-800">
                Hello! How can I help you today?
              </h3>
              <p className="mt-1 max-w-[320px] text-xs text-neutral-500">
                I can analyze cards, track progress, identify overdue risks, and cite board
                documents live.
              </p>

              {!aiDisabledMessage && <PromptSuggestionsGrid onSelectPrompt={handleSend} />}
            </div>
          ) : (
            <>
              {messages.map((msg) => (
                <ChatMessageItem
                  key={msg.id}
                  message={msg}
                  proposals={partitionedProposals.byMessageId.get(msg.id) ?? []}
                  renderProposals={renderProposalCards}
                  onOpenProposalPanel={handleOpenProposalPanel}
                  onSelectCard={onSelectCard}
                  onSelectDoc={handleSelectDoc}
                />
              ))}

              {partitionedProposals.unassignedPending.length > 0 && (
                <div className="rounded-xl border border-neutral-200/80 bg-white px-3 pb-3 pt-1 shadow-xs">
                  {renderProposalCards(partitionedProposals.unassignedPending)}
                </div>
              )}

              {partitionedProposals.unassignedResolved.length > 0 && (
                <div className="space-y-1.5">
                  {partitionedProposals.unassignedResolved.map((proposal) => (
                    <ProposalResolvedChip
                      key={proposal.id}
                      proposal={proposal}
                      onOpenProposalPanel={handleOpenProposalPanel}
                    />
                  ))}
                </div>
              )}

              {isThinking && thinkingStep && (
                <div className="flex items-center gap-2 px-1 text-xs font-medium text-primary-700">
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-400 opacity-75" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-600" />
                  </span>
                  <span>{thinkingStep}</span>
                </div>
              )}

              <div ref={messagesEndRef} />
            </>
          )}
        </div>

        {/* Footer Area */}
        <div className="shrink-0 bg-white">
          {aiDisabledMessage && (
            <div
              role="alert"
              className="mx-3 mb-2 flex items-start justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-800"
            >
              <div className="flex items-start gap-2">
                <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-amber-600" />
                <span>{aiDisabledMessage}</span>
              </div>
              <button
                type="button"
                onClick={clearAiDisabledMessage}
                className="shrink-0 font-semibold underline"
              >
                Try again
              </button>
            </div>
          )}

          {chatError && !aiDisabledMessage && (
            <div
              role="alert"
              className="mx-3 mb-2 flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
            >
              <AlertCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-600" />
              <span>{chatError}</span>
            </div>
          )}

          {messages.length > 0 && !aiDisabledMessage && (
            <PromptSuggestionsBar onSelectPrompt={handleSend} />
          )}
          <ChatInputBar
            onSendMessage={handleSend}
            onCancel={cancelStream}
            isThinking={isThinking}
            disabled={Boolean(aiDisabledMessage)}
          />
        </div>
      </aside>
        </>
      )}

      <BoardProposalsPanel
        isOpen={isProposalsPanelOpen}
        onClose={() => setIsProposalsPanelOpen(false)}
        boardId={boardId}
        proposals={panelProposals}
        filterStatus={proposalFilter}
        isLoading={isLoadingProposals}
        pendingCount={pendingProposalCount}
        lists={boardMeta?.lists ?? []}
        members={boardMeta?.members ?? []}
        cards={boardMeta?.cards ?? []}
        canDecide={boardMeta?.canDecide ?? false}
        roleResolved={boardMeta?.roleResolved ?? false}
        aiDisabledMessage={aiDisabledMessage}
        decidingProposalIds={decidingProposalIds}
        proposalReplays={proposalReplays}
        proposalErrors={proposalErrors}
        onFilterChange={setProposalFilter}
        onRefresh={handleRefreshProposals}
        onDecide={handleDecideProposal}
        onOpenCard={onSelectCard}
      />

      <AiDocumentPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />
    </>
  );
};
