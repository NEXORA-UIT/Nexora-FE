import { useCreateIntent } from "@/hooks/useCreateIntent";
import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  Bot,
  ExternalLink,
  Kanban,
  Link2,
  Loader2,
  Menu,
  Share2,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { ROUTES } from "@/constants/routes";
import {
  AiDocumentPreviewDrawer,
  type AiDocumentPreviewTarget,
  BoardProposalsPanel,
  ChatInputBar,
  ChatMessageItem,
  ConversationSidebar,
  PromptSuggestionsBar,
  PromptSuggestionsGrid,
  ProposalReviewCard,
} from "@/components/ai-copilot";
import { ProposalResolvedChip } from "@/components/ai-copilot/ProposalResolvedChip";
import { partitionConversationProposals } from "@/components/ai-copilot/proposal-utils";
import { useAiProposalRealtime } from "@/components/ai-copilot/useAiProposalRealtime";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { ApiError } from "@/apis/client";
import { useWorkspaceOwnership } from "@/hooks/useWorkspaceOwnership";
import { formatAiErrorMessage, useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { buildAssistantShareUrl, copyTextToClipboard } from "@/utils/clipboard";
import type { Board } from "@/types";
import type {
  AiAssistantSeedContext,
  AiCitation,
  AiProposalDecision,
  AiProposalFilterStatus,
  AiProposalSummary,
} from "@/types/ai";

interface LocationStateWithSeed {
  seedContext?: AiAssistantSeedContext;
}

export const AiAssistantPage: React.FC = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const messagesEndRef = useRef<HTMLDivElement>(null);

  const activeWorkspace = useWorkspaceStore((state) => state.getActiveWorkspace());
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const currentUserId = useAuthStore((state) => state.user?.id);
  const { isWorkspaceOwner } = useWorkspaceOwnership(activeWorkspaceId ?? undefined, currentUserId);

  const [boards, setBoards] = useState<Board[]>([]);
  const [loadedWorkspaceId, setLoadedWorkspaceId] = useState<string | null>(null);
  const [isLoadingBoards, setIsLoadingBoards] = useState(false);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);
  const [isProposalsPanelOpen, setIsProposalsPanelOpen] = useState(false);
  const [proposalFilter, setProposalFilter] = useState<AiProposalFilterStatus>("PENDING");
  const [confirmDeleteConvId, setConfirmDeleteConvId] = useState<string | null>(null);
  const [seedContext, setSeedContext] = useState<AiAssistantSeedContext | null>(null);
  const [prefillText, setPrefillText] = useState("");
  const [previewTarget, setPreviewTarget] = useState<AiDocumentPreviewTarget | null>(null);
  const [ttftMs, setTtftMs] = useState<number | null>(null);
  const streamStartRef = useRef<number | null>(null);
  const streamRequestSeqRef = useRef(0);
  const recordedTtftSeqRef = useRef<number | null>(null);

  const urlBoardId = searchParams.get("boardId");
  const urlConversationId = searchParams.get("conversationId");
  const consumedDeepLinkConvRef = useRef<string | null>(null);

  const {
    activeBoardId: storeBoardId,
    activeConversationId,
    conversations,
    isLoadingConversations,
    conversationsError,
    deletingConversationIds,
    messages,
    isLoadingMessages,
    messagesError,
    isThinking,
    thinkingStep,
    chatError,
    lastFailedPrompt,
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
    setActiveBoardId,
    clearActiveBoard,
    loadConversations,
    loadPendingProposals,
    loadBoardProposals,
    loadBoardProposalMeta,
    decideProposal,
    selectConversation,
    startNewConversation,
    deleteConversation,
    sendMessage,
    cancelStream,
    clearAiDisabledMessage,
  } = useAiCopilotStore();

  const activeBoards = useMemo(
    () => boards.filter((b) => b.status !== "archived"),
    [boards]
  );

  // Consume seedContext from Knowledge Base (FE#13) once, align URL boardId, and clear location.state
  useEffect(() => {
    const state = location.state as LocationStateWithSeed | null;
    if (!state?.seedContext) return;

    const incoming = state.seedContext;
    setSeedContext(incoming);
    setPrefillText(incoming.question || "");
    const nextSearch = incoming.boardId
      ? `?boardId=${encodeURIComponent(incoming.boardId)}`
      : location.search;
    if (incoming.boardId) {
      setActiveBoardId(incoming.boardId);
    }
    navigate(`${location.pathname}${nextSearch}`, { replace: true, state: null });
  }, [location.pathname, location.search, location.state, navigate, setActiveBoardId]);

  useCreateIntent("ask",!isLoadingBoards && activeBoards.length > 0,()=>document.querySelector<HTMLTextAreaElement>('textarea[aria-label="Message AI Assistant"]')?.focus());
  // Abort active SSE stream on unmount
  useEffect(() => {
    return () => {
      cancelStream();
    };
  }, [cancelStream]);

  // Escape closes mobile sidebar drawer
  useEffect(() => {
    if (!isMobileSidebarOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMobileSidebarOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isMobileSidebarOpen]);

  // Fetch boards of current workspace
  useEffect(() => {
    let isMounted = true;
    if (!activeWorkspaceId) {
      setBoards([]);
      setLoadedWorkspaceId(null);
      clearActiveBoard();
      return;
    }

    setIsLoadingBoards(true);
    setBoards([]);
    setLoadedWorkspaceId(null);
    boardApi
      .getBoards(activeWorkspaceId)
      .then((data) => {
        if (!isMounted) return;
        setBoards(data);
        setLoadedWorkspaceId(activeWorkspaceId);
        const usable = data.filter((b) => b.status !== "archived");
        if (usable.length === 0) {
          clearActiveBoard();
          setSearchParams({}, { replace: true });
        }
      })
      .catch(() => {
        if (!isMounted) return;
        setLoadedWorkspaceId(activeWorkspaceId);
        toast.error("Failed to load boards.");
      })
      .finally(() => {
        if (isMounted) setIsLoadingBoards(false);
      });

    return () => {
      isMounted = false;
    };
  }, [activeWorkspaceId, clearActiveBoard, setSearchParams]);

  const boardsLoadedForWorkspace =
    Boolean(activeWorkspaceId) && loadedWorkspaceId === activeWorkspaceId;

  // Resolve current board ID strictly from active boards once loaded
  const currentBoardId = useMemo(() => {
    if (boardsLoadedForWorkspace) {
      if (activeBoards.length === 0) return "";
      if (urlBoardId && activeBoards.some((b) => b.id === urlBoardId)) return urlBoardId;
      if (storeBoardId && activeBoards.some((b) => b.id === storeBoardId)) return storeBoardId;
      return activeBoards[0].id;
    }
    return urlBoardId || storeBoardId || "";
  }, [boardsLoadedForWorkspace, urlBoardId, storeBoardId, activeBoards]);

  // Sync resolved boardId to store and URL (preserving conversationId for the same board)
  useEffect(() => {
    if (!currentBoardId) return;
    if (storeBoardId !== currentBoardId) {
      setActiveBoardId(currentBoardId);
    }
    if (urlBoardId !== currentBoardId) {
      setSearchParams({ boardId: currentBoardId }, { replace: true });
    }
  }, [currentBoardId, storeBoardId, urlBoardId, setActiveBoardId, setSearchParams]);

  // Auto-select conversation referenced by ?conversationId= once conversations load
  useEffect(() => {
    if (!currentBoardId || !urlConversationId || isLoadingConversations) return;
    const key = `${currentBoardId}:${urlConversationId}`;
    if (consumedDeepLinkConvRef.current === key) return;
    if (urlBoardId && urlBoardId !== currentBoardId) return;
    if (!conversations.some((conv) => conv.id === urlConversationId)) return;
    consumedDeepLinkConvRef.current = key;
    if (activeConversationId !== urlConversationId) {
      void selectConversation(urlConversationId, currentBoardId);
    }
  }, [
    activeConversationId,
    conversations,
    currentBoardId,
    isLoadingConversations,
    selectConversation,
    urlBoardId,
    urlConversationId,
  ]);

  const currentBoard = activeBoards.find((b) => b.id === currentBoardId);
  const currentBoardMeta = currentBoardId ? boardMetaByBoard[currentBoardId] : undefined;

  useAiProposalRealtime(currentBoardId);

  // Load board lists/members/cards & role for HITL editing (fail-closed until resolved)
  useEffect(() => {
    if (!currentBoardId) return;
    void loadBoardProposalMeta(currentBoardId, { isWorkspaceOwner });
  }, [currentBoardId, isWorkspaceOwner, loadBoardProposalMeta]);

  // Refresh filtered proposals list when panel opens or filter changes
  useEffect(() => {
    if (!isProposalsPanelOpen || !currentBoardId) return;
    void loadBoardProposals(currentBoardId, proposalFilter);
  }, [isProposalsPanelOpen, currentBoardId, proposalFilter, loadBoardProposals]);

  const panelProposals = useMemo(() => {
    if (!currentBoardId) return [];
    const source = allProposalsByBoard[currentBoardId] ?? proposalsByBoard[currentBoardId] ?? [];
    if (proposalFilter === "ALL") return source;
    return source.filter((p) => p.status === proposalFilter);
  }, [currentBoardId, allProposalsByBoard, proposalsByBoard, proposalFilter]);

  const handleDecideProposal = async (
    proposalId: string,
    decision: AiProposalDecision,
    editedPayload?: Record<string, unknown>
  ) => {
    if (!currentBoardId) return;
    const outcome = await decideProposal(currentBoardId, proposalId, decision, editedPayload);
    if (outcome.ok && outcome.response && !outcome.response.idempotentReplay) {
      toast.success(
        decision === "APPROVE"
          ? "Proposal approved and applied to board."
          : "Proposal rejected."
      );
    }
  };

  const handleRefreshProposals = () => {
    if (!currentBoardId) return;
    void loadPendingProposals(currentBoardId);
    void loadBoardProposals(currentBoardId, proposalFilter);
    void loadBoardProposalMeta(currentBoardId, { force: true, isWorkspaceOwner });
    if (activeConversationId) {
      void selectConversation(activeConversationId, currentBoardId);
    }
  };

  const renderProposalCards = (items: AiProposalSummary[]) => (
    <div className="mt-2.5 space-y-2 border-t border-neutral-100 pt-2">
      {items.map((proposal) => (
        <ProposalReviewCard
          key={proposal.id}
          proposal={proposal}
          lists={currentBoardMeta?.lists ?? []}
          members={currentBoardMeta?.members ?? []}
          cards={currentBoardMeta?.cards ?? []}
          canDecide={currentBoardMeta?.canDecide ?? false}
          roleResolved={currentBoardMeta?.roleResolved ?? false}
          aiDisabledMessage={aiDisabledMessage}
          isSubmitting={decidingProposalIds.includes(proposal.id)}
          isReplay={Boolean(proposalReplays[proposal.id])}
          error={proposalErrors[proposal.id] ?? null}
          onDecide={(decision, editedPayload) =>
            handleDecideProposal(proposal.id, decision, editedPayload)
          }
          onRefresh={handleRefreshProposals}
          onOpenCard={handleSelectCard}
        />
      ))}
    </div>
  );

  // Build lookup maps for proposals per conversation and by ID
  const pendingCountByConversation = useMemo(() => {
    const counts: Record<string, number> = {};
    const boardProposals = currentBoardId ? (proposalsByBoard[currentBoardId] ?? []) : [];
    for (const p of boardProposals) {
      if (p.status === "PENDING" && p.conversationId) {
        counts[p.conversationId] = (counts[p.conversationId] ?? 0) + 1;
      }
    }
    return counts;
  }, [currentBoardId, proposalsByBoard]);

  const proposalsById = useMemo(() => {
    const map = new Map<string, AiProposalSummary>();
    const boardProposals = currentBoardId ? (proposalsByBoard[currentBoardId] ?? []) : [];
    for (const p of boardProposals) map.set(p.id, p);
    const convProposals = activeConversationId
      ? (proposalsByConversation[activeConversationId] ?? [])
      : [];
    for (const p of convProposals) map.set(p.id, p);
    return map;
  }, [currentBoardId, activeConversationId, proposalsByBoard, proposalsByConversation]);

  const activeStreamingMsg = useMemo(
    () => messages.find((m) => m.sender === "assistant" && m.isStreaming),
    [messages]
  );

  // Track live TTFT (Time-To-First-Token) per stream request
  useEffect(() => {
    if (!isThinking) {
      streamStartRef.current = null;
      recordedTtftSeqRef.current = null;
      setTtftMs(null);
      return;
    }
    if (streamStartRef.current === null) {
      streamStartRef.current = performance.now();
      recordedTtftSeqRef.current = null;
      setTtftMs(null);
    }
    if (
      recordedTtftSeqRef.current !== streamRequestSeqRef.current &&
      activeStreamingMsg?.text &&
      activeStreamingMsg.text.length > 0
    ) {
      recordedTtftSeqRef.current = streamRequestSeqRef.current;
      setTtftMs(Math.max(1, Math.round(performance.now() - streamStartRef.current)));
    }
  }, [isThinking, activeStreamingMsg?.text]);

  // Auto-scroll on new messages or thinking change
  useEffect(() => {
    if (typeof messagesEndRef.current?.scrollIntoView === "function") {
      messagesEndRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [messages.length, isThinking]);

  const handleBoardChange = (newBoardId: string) => {
    setPreviewTarget(null);
    setSeedContext(null);
    setIsMobileSidebarOpen(false);
    setActiveBoardId(newBoardId);
    setSearchParams({ boardId: newBoardId });
  };

  const handleSend = (text: string, options?: { githubEnabled: boolean }) => {
    if (!currentBoardId) {
      toast.warning("Please select a board first.");
      return;
    }
    streamRequestSeqRef.current += 1;
    streamStartRef.current = performance.now();
    recordedTtftSeqRef.current = null;
    setTtftMs(null);
    setSeedContext(null);
    setPrefillText("");
    void sendMessage(
      text,
      currentBoardId,
      options ? { githubEnabled: options.githubEnabled } : undefined
    );
  };

  const handleCreateNew = () => {
    startNewConversation();
    setIsMobileSidebarOpen(false);
  };

  const handleSelectConversation = (conversationId: string) => {
    setIsMobileSidebarOpen(false);
    void selectConversation(conversationId, currentBoardId);
  };

  const handleDeleteConversation = async (conversationId: string) => {
    try {
      await deleteConversation(conversationId, currentBoardId);
      toast.success("Conversation deleted.");
    } catch (err) {
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        useAiCopilotStore.setState({ aiDisabledMessage: err.message });
        return;
      }
      toast.error(formatAiErrorMessage(err, "Failed to delete conversation."));
    }
  };

  const handleRetryAfterDisabled = () => {
    clearAiDisabledMessage();
    if (currentBoardId) {
      void loadConversations(currentBoardId);
      void loadPendingProposals(currentBoardId);
    }
  };

  const conversationProposals = activeConversationId
    ? (proposalsByConversation[activeConversationId] ?? [])
    : [];

  const handleExport = async () => {
    if (messages.length === 0) {
      toast.info("No messages to export.");
      return;
    }

    const markdownText = messages
      .map((m) => `**${m.sender === "user" ? "User" : "AI Assistant"}** (${m.timestamp}):\n${m.text}\n`)
      .join("\n---\n\n");

    try {
      await navigator.clipboard.writeText(markdownText);
      toast.success("Conversation copied to clipboard!");
    } catch {
      toast.info("Failed to copy automatically.");
    }
  };

  const handleSelectCard = (cardId: string) => {
    if (currentBoardId) {
      navigate(
        `/boards/${encodeURIComponent(currentBoardId)}?cardId=${encodeURIComponent(cardId)}`
      );
    }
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
      const params = new URLSearchParams();
      if (citation.headingAnchor) params.set("anchor", citation.headingAnchor);
      const qs = params.toString();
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

  const isLocked = Boolean(aiDisabledMessage) || !currentBoardId;

  return (
    <div className="mx-auto flex h-[calc(100dvh-4rem-4.25rem-env(safe-area-inset-bottom))] max-w-7xl flex-col px-2 py-2 sm:px-4 sm:py-3 md:h-[calc(100dvh-4rem)]">
      {/* Header Bar */}
      <header className="flex shrink-0 flex-col justify-between gap-2 rounded-xl border border-neutral-200/80 bg-white p-2.5 shadow-xs sm:flex-row sm:items-center sm:gap-3 sm:rounded-2xl sm:p-4">
        <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={() => setIsMobileSidebarOpen(true)}
            aria-label="Open conversations menu"
            className="rounded-xl border border-neutral-200 p-2 text-neutral-600 hover:bg-neutral-50 lg:hidden"
          >
            <Menu className="h-4 w-4" />
          </button>
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary-600 text-white shadow-xs sm:h-10 sm:w-10">
            <Sparkles className="h-4 w-4 sm:h-5 sm:w-5" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="truncate text-sm font-bold text-neutral-900 sm:text-base">
                AI Assistant
              </h1>
              {pendingProposalCount > 0 && (
                <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-800">
                  {pendingProposalCount} pending
                </span>
              )}
            </div>
            <p className="hidden truncate text-xs text-neutral-500 sm:block">
              {activeWorkspace
                ? `Workspace: ${activeWorkspace.name}`
                : "Intelligent Project Assistant"}
            </p>
          </div>
        </div>

        {/* Board Context Selector & Actions */}
        <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:gap-2">
          <div className="flex min-w-0 max-w-full items-center gap-1.5 rounded-xl border border-neutral-200/90 bg-neutral-50 px-2.5 py-1 sm:gap-2 sm:px-3 sm:py-1.5">
            <Kanban className="h-3.5 w-3.5 shrink-0 text-neutral-500 sm:h-4 sm:w-4" />
            <span className="hidden shrink-0 text-xs font-medium text-neutral-500 sm:inline">
              Board:
            </span>
            <select
              value={currentBoardId}
              onChange={(e) => handleBoardChange(e.target.value)}
              disabled={isLoadingBoards || activeBoards.length === 0}
              className="min-w-0 max-w-[140px] flex-1 cursor-pointer truncate bg-transparent pr-1 text-xs font-semibold text-neutral-800 outline-none sm:max-w-none sm:pr-2"
              aria-label="Select board"
            >
              {activeBoards.length === 0 ? (
                <option value="">
                  {isLoadingBoards ? "Loading boards..." : "No active boards"}
                </option>
              ) : (
                activeBoards.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))
              )}
            </select>
          </div>

          {currentBoardId && (
            <button
              type="button"
              onClick={() => setIsProposalsPanelOpen(true)}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl border border-amber-200 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 transition-colors hover:bg-amber-100"
              title="Open board proposals"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>Proposals</span>
              {pendingProposalCount > 0 && (
                <span className="rounded-full bg-amber-200 px-1.5 py-0.5 text-[10px] font-bold text-amber-900">
                  {pendingProposalCount}
                </span>
              )}
            </button>
          )}

          {currentBoardId && (
            <Link
              to={`/boards/${encodeURIComponent(currentBoardId)}`}
              className="inline-flex items-center gap-1.5 rounded-xl bg-neutral-100 px-3 py-1.5 text-xs font-semibold text-neutral-700 transition-colors hover:bg-neutral-200"
              title="Go to Kanban Board"
            >
              <span>View Board</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </Link>
          )}

          {currentBoardId && (
            <button
              type="button"
              onClick={async () => {
                const copied = await copyTextToClipboard(
                  buildAssistantShareUrl(currentBoardId, activeConversationId)
                );
                if (copied) {
                  toast.success("Link copied to clipboard");
                } else {
                  toast.error("Failed to copy link");
                }
              }}
              className="cursor-pointer rounded-xl p-2 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              title="Copy link"
              aria-label="Copy link"
            >
              <Link2 className="h-4 w-4" />
            </button>
          )}

          {messages.length > 0 && (
            <button
              type="button"
              onClick={() => void handleExport()}
              className="cursor-pointer rounded-xl p-2 text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
              title="Copy conversation"
              aria-label="Copy conversation"
            >
              <Share2 className="h-4 w-4" />
            </button>
          )}

          {activeConversationId && (
            <button
              type="button"
              onClick={() => setConfirmDeleteConvId(activeConversationId)}
              disabled={deletingConversationIds.includes(activeConversationId)}
              className="cursor-pointer rounded-xl p-2 text-neutral-600 transition-colors hover:bg-red-50 hover:text-red-600 disabled:opacity-50"
              title="Delete active conversation"
              aria-label="Delete active conversation"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </header>

      {/* Main Two-Column Body */}
      <div className="mt-2 flex min-h-0 flex-1 gap-3 sm:mt-3">
        {/* Desktop Sidebar */}
        <div className="hidden w-72 shrink-0 lg:block">
          <ConversationSidebar
            conversations={conversations}
            activeConversationId={activeConversationId}
            isLoading={isLoadingConversations}
            error={conversationsError}
            deletingIds={deletingConversationIds}
            pendingCountByConversation={pendingCountByConversation}
            disabled={isLocked}
            onSelect={handleSelectConversation}
            onCreateNew={handleCreateNew}
            onDelete={(id) => void handleDeleteConversation(id)}
            onRetryLoad={currentBoardId ? () => void loadConversations(currentBoardId) : undefined}
          />
        </div>

        {/* Mobile Sidebar Overlay */}
        {isMobileSidebarOpen && (
          <div className="fixed inset-0 z-50 flex lg:hidden">
            <div
              className="fixed inset-0 bg-neutral-900/40 backdrop-blur-[1px]"
              onClick={() => setIsMobileSidebarOpen(false)}
              aria-hidden="true"
            />
            <div className="relative z-10 flex h-full w-72 max-w-[85vw] flex-col bg-white p-2 shadow-2xl">
              <div className="mb-1 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsMobileSidebarOpen(false)}
                  aria-label="Close conversations menu"
                  className="rounded-lg p-1 text-neutral-500 hover:bg-neutral-100"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
              <div className="min-h-0 flex-1">
                <ConversationSidebar
                  conversations={conversations}
                  activeConversationId={activeConversationId}
                  isLoading={isLoadingConversations}
                  error={conversationsError}
                  deletingIds={deletingConversationIds}
                  pendingCountByConversation={pendingCountByConversation}
                  disabled={isLocked}
                  onSelect={handleSelectConversation}
                  onCreateNew={handleCreateNew}
                  onDelete={(id) => void handleDeleteConversation(id)}
                  onRetryLoad={
                    currentBoardId ? () => void loadConversations(currentBoardId) : undefined
                  }
                  className="border-0 shadow-none"
                />
              </div>
            </div>
          </div>
        )}

        {/* Chat Panel */}
        <div className="flex min-w-0 flex-1 flex-col overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-xs sm:rounded-2xl">
          {/* Messages Viewport */}
          <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-3 sm:p-6">
            {isLoadingMessages ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 text-xs text-neutral-500">
                <Loader2 className="h-6 w-6 animate-spin text-primary-600" />
                <span>Loading conversation...</span>
              </div>
            ) : messagesError ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
                <AlertCircle className="h-8 w-8 text-rose-500" />
                <p className="text-sm font-medium text-rose-700">{messagesError}</p>
                {activeConversationId && currentBoardId && (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void selectConversation(activeConversationId, currentBoardId)}
                  >
                    Retry
                  </Button>
                )}
              </div>
            ) : messages.length === 0 ? (
              <div className="mx-auto flex min-h-full max-w-xl flex-col items-center justify-center p-3 text-center sm:p-6">
                <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-primary-50 text-primary-600 shadow-xs sm:mb-4 sm:h-14 sm:w-14 sm:rounded-3xl">
                  <Bot className="h-5 w-5 sm:h-7 sm:w-7" />
                </div>
                <h2 className="text-base font-bold text-neutral-800 sm:text-lg">
                  {currentBoard ? `AI Assistant for ${currentBoard.name}` : "AI Assistant"}
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-neutral-500">
                  Ask questions about progress, tasks, assignees, or board documents. Responses
                  stream live with verified card and document citations.
                </p>

                {!isLocked && <PromptSuggestionsGrid onSelectPrompt={handleSend} className="mt-6" />}
              </div>
            ) : (
              (() => {
                const partitioned = partitionConversationProposals(
                  messages,
                  conversationProposals,
                  proposalsById
                );
                const handleOpenProposalPanelFromChip = () => {
                  setProposalFilter("ALL");
                  setIsProposalsPanelOpen(true);
                  if (currentBoardId) {
                    void loadBoardProposals(currentBoardId, "ALL");
                  }
                };
                return (
                  <>
                    {messages.map((msg) => (
                      <ChatMessageItem
                        key={msg.id}
                        message={msg}
                        proposals={partitioned.byMessageId.get(msg.id) ?? []}
                        renderProposals={renderProposalCards}
                        onOpenProposalPanel={handleOpenProposalPanelFromChip}
                        onSelectCard={handleSelectCard}
                        onSelectDoc={handleSelectDoc}
                      />
                    ))}

                    {partitioned.unassignedPending.length > 0 && (
                      <div className="rounded-xl border border-neutral-200/80 bg-white px-4 pb-3 pt-1 shadow-xs">
                        {renderProposalCards(partitioned.unassignedPending)}
                      </div>
                    )}

                    {partitioned.unassignedResolved.length > 0 && (
                      <div className="space-y-1.5">
                        {partitioned.unassignedResolved.map((proposal) => (
                          <ProposalResolvedChip
                            key={proposal.id}
                            proposal={proposal}
                            onOpenProposalPanel={handleOpenProposalPanelFromChip}
                          />
                        ))}
                      </div>
                    )}

                    {isThinking && (thinkingStep || activeStreamingMsg) && (
                  <div
                    role="status"
                    aria-live="polite"
                    data-testid="ai-streaming-progress"
                    className="flex items-center gap-2 px-1 text-xs font-medium text-primary-700"
                  >
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-primary-400 opacity-75" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-primary-600" />
                    </span>
                    <span>
                      {activeStreamingMsg?.text
                        ? ttftMs !== null
                          ? `Streaming live response… (TTFT: ${(ttftMs / 1000).toFixed(1)}s)`
                          : "Streaming live response…"
                        : thinkingStep || "Waiting for first token…"}
                    </span>
                  </div>
                )}

                    <div ref={messagesEndRef} />
                  </>
                );
              })()
            )}
          </div>

          {/* Footer: Banners + Seed Context + Input */}
          <div className="shrink-0 border-t border-neutral-100 bg-white">
            {aiDisabledMessage && (
              <div
                role="alert"
                className="mx-3 mt-3 flex items-start justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
              >
                <div className="flex items-start gap-2">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                  <div>
                    <p className="font-semibold text-amber-900">AI service unavailable</p>
                    <p>{aiDisabledMessage}</p>
                  </div>
                </div>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={handleRetryAfterDisabled}
                  className="h-7 shrink-0 border-amber-300 bg-white px-2.5 text-[11px] text-amber-900 hover:bg-amber-100"
                >
                  Try again
                </Button>
              </div>
            )}

            {chatError && !aiDisabledMessage && (
              <div
                role="alert"
                className="mx-3 mt-3 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{chatError}</span>
                </div>
                {lastFailedPrompt &&
                  lastFailedPrompt.boardId === currentBoardId &&
                  lastFailedPrompt.conversationId === activeConversationId && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isThinking || isLocked}
                      onClick={() => handleSend(lastFailedPrompt.prompt)}
                      className="h-7 shrink-0 border-rose-300 bg-white px-2.5 text-[11px] text-rose-800 hover:bg-rose-100"
                    >
                      Retry
                    </Button>
                  )}
              </div>
            )}

            {seedContext && (
              <div
                data-testid="seed-context-banner"
                className="mx-3 mt-3 flex items-start justify-between gap-3 rounded-xl border border-blue-200 bg-blue-50/70 px-3 py-2.5 text-xs text-blue-900"
              >
                <div className="min-w-0 space-y-1">
                  <p className="font-semibold">Context from Knowledge Base</p>
                  <p className="truncate text-blue-800">“{seedContext.question}”</p>
                  {seedContext.citations.length > 0 && (
                    <p className="text-[11px] text-blue-700">
                      Sources: {seedContext.citations.map((c) => c.fileName).join(", ")}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => setSeedContext(null)}
                  aria-label="Dismiss context"
                  className="shrink-0 rounded-md p-1 text-blue-600 hover:bg-blue-100"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            )}

            {messages.length > 0 && !isLocked && (
              <PromptSuggestionsBar onSelectPrompt={handleSend} />
            )}

            <ChatInputBar
              onSendMessage={handleSend}
              onCancel={cancelStream}
              isThinking={isThinking}
              initialValue={prefillText}
              disabled={isLocked}
              placeholder={
                !currentBoardId
                  ? "Please select an active board to start chatting..."
                  : aiDisabledMessage
                    ? "AI service is currently unavailable..."
                    : currentBoard
                      ? `Ask AI Assistant about "${currentBoard.name}"...`
                      : "Ask AI Assistant..."
              }
            />
          </div>
        </div>
      </div>

      {/* Cited Document Preview Drawer */}
      <AiDocumentPreviewDrawer
        target={previewTarget}
        onClose={() => setPreviewTarget(null)}
      />

      {/* Board Proposals Slide-Over Panel */}
      <BoardProposalsPanel
        isOpen={isProposalsPanelOpen}
        onClose={() => setIsProposalsPanelOpen(false)}
        boardId={currentBoardId}
        proposals={panelProposals}
        filterStatus={proposalFilter}
        isLoading={isLoadingProposals}
        pendingCount={pendingProposalCount}
        lists={currentBoardMeta?.lists ?? []}
        members={currentBoardMeta?.members ?? []}
        cards={currentBoardMeta?.cards ?? []}
        canDecide={currentBoardMeta?.canDecide ?? false}
        roleResolved={currentBoardMeta?.roleResolved ?? false}
        aiDisabledMessage={aiDisabledMessage}
        decidingProposalIds={decidingProposalIds}
        proposalReplays={proposalReplays}
        proposalErrors={proposalErrors}
        onFilterChange={setProposalFilter}
        onRefresh={handleRefreshProposals}
        onDecide={handleDecideProposal}
        onOpenCard={handleSelectCard}
      />

      {/* Delete Active Conversation Confirmation */}
      <DialogRoot
        open={Boolean(confirmDeleteConvId)}
        onOpenChange={(open) => {
          const busy = confirmDeleteConvId
            ? deletingConversationIds.includes(confirmDeleteConvId)
            : false;
          if (!open && !busy) setConfirmDeleteConvId(null);
        }}
      >
        <DialogContent size="sm" aria-labelledby="delete-conv-title">
          <DialogHeader>
            <div>
              <DialogTitle id="delete-conv-title" className="text-base font-bold text-neutral-900">
                Delete Conversation
              </DialogTitle>
              <DialogDescription className="text-xs text-neutral-500">
                This action cannot be undone.
              </DialogDescription>
            </div>
          </DialogHeader>
          <DialogBody>
            <p className="text-sm text-neutral-600">
              Are you sure you want to permanently delete this conversation and all its messages?
            </p>
          </DialogBody>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={
                confirmDeleteConvId ? deletingConversationIds.includes(confirmDeleteConvId) : false
              }
              onClick={() => setConfirmDeleteConvId(null)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              className="bg-rose-600 text-white hover:bg-rose-700"
              disabled={
                confirmDeleteConvId ? deletingConversationIds.includes(confirmDeleteConvId) : false
              }
              onClick={async () => {
                if (!confirmDeleteConvId) return;
                const targetId = confirmDeleteConvId;
                await handleDeleteConversation(targetId);
                setConfirmDeleteConvId(null);
              }}
            >
              {confirmDeleteConvId && deletingConversationIds.includes(confirmDeleteConvId)
                ? "Deleting..."
                : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </div>
  );
};
