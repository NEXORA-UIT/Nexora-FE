import { useCreateIntent } from "@/hooks/useCreateIntent";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Clock3,
  Database,
  FileText,
  Search,
  Sparkles,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { workspaceApi } from "@/apis/workspace.api";
import {
  BoardSelectorHeader,
  DocumentDeleteDialog,
  DocumentPreviewDrawer,
  DocumentTable,
  DocumentUploadModal,
  RagHistoryList,
  SemanticAnswerCard,
  SemanticSearchBox,
} from "@/components/knowledge-base";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ROUTES } from "@/constants/routes";
import { useWorkspaceBoards } from "@/hooks";
import { KNOWLEDGE_BASE_ARTICLES } from "@/constants/knowledge-base-articles";
import { useAuthStore } from "@/stores/auth.store";
import { formatKbErrorMessage, useKnowledgeBaseStore } from "@/stores/knowledge-base.store";
import type {
  AiAssistantSeedContext,
  KnowledgeBaseArticle,
  KnowledgeDocument,
  RAGCitation,
  RagHistoryEntry,
} from "@/types/knowledge-base";

function formatDate(value: string): string {
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric", year: "numeric" }).format(
    new Date(`${value}T00:00:00`)
  );
}

interface PreviewTarget {
  document: KnowledgeDocument;
  initialPage: number | null;
}

export const KnowledgeBasePage: React.FC = () => {
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);

  const [activeTab, setActiveTab] = React.useState<"rag" | "playbook">("rag");
  const [isUploadOpen, setIsUploadOpen] = React.useState(false);
  const [previewTarget, setPreviewTarget] = React.useState<PreviewTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<KnowledgeDocument | null>(null);
  const [isDeletingDoc, setIsDeletingDoc] = React.useState(false);
  const [canManageDocuments, setCanManageDocuments] = React.useState(false);

  // Playbook states (static guides)
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [selectedArticle, setSelectedArticle] = React.useState<KnowledgeBaseArticle | null>(null);

  // Workspace and boards context
  const { workspace, boards, isLoading: isBoardsLoading } = useWorkspaceBoards();

  // Only show active boards in Knowledge Base (BE rejects archived boards with 403 RESOURCE_ARCHIVED)
  const activeBoards = React.useMemo(
    () => (Array.isArray(boards) ? boards.filter((b) => b.status !== "archived") : []),
    [boards]
  );

  // Knowledge Base RAG store
  const {
    documents,
    isLoading: isDocsLoading,
    isUploading,
    uploadProgress,
    retryingIds,
    ragAnswer,
    ragStreamingText,
    ragStreamingCitations,
    isQuerying,
    ragError,
    aiDisabledMessage,
    ragHistory,
    isHistoryLoading,
    historyError,
    deletingHistoryIds,
    isClearingHistory,
    activeBoardId,
    searchQuery,
    selectedFilterStatus,
    errorMessage,
    pollingError,
    accessDenied,
    setActiveBoard,
    clearActiveBoard,
    loadDocuments,
    uploadDocument,
    retryDocument,
    deleteDocument,
    queryRAG,
    cancelRAGQuery,
    selectHistoryEntry,
    loadHistory,
    deleteHistoryEntry,
    clearHistory,
    clearRAGAnswer,
    clearAiDisabledMessage,
    setSearchQuery,
    setStatusFilter,
    stopPolling,
  } = useKnowledgeBaseStore();

  // Cleanup active stream & polling on unmount
  React.useEffect(() => {
    return () => {
      stopPolling();
      cancelRAGQuery();
    };
  }, [stopPolling, cancelRAGQuery]);

  // Synchronize active board when activeBoards load or workspace switches to 0 active boards
  React.useEffect(() => {
    if (isBoardsLoading) return;
    if (activeBoards.length === 0) {
      if (activeBoardId !== null) {
        clearActiveBoard();
      }
      return;
    }
    if (!activeBoardId || !activeBoards.some((b) => b.id === activeBoardId)) {
      setActiveBoard(activeBoards[0].id);
    }
  }, [activeBoards, activeBoardId, isBoardsLoading, setActiveBoard, clearActiveBoard]);

  // Close preview drawer and delete dialog when board switches
  React.useEffect(() => {
    setPreviewTarget(null);
    setDeleteTarget(null);
  }, [activeBoardId]);

  const activeBoard = React.useMemo(
    () => activeBoards.find((b) => b.id === activeBoardId) ?? null,
    [activeBoards, activeBoardId]
  );
  const resolvedWorkspaceId = activeBoard?.workspaceId || workspace?.id || "";

  // Resolve RBAC: Workspace OWNER or Board PM (only when activeBoard matches activeBoardId)
  React.useEffect(() => {
    if (!activeBoard || !currentUserId) {
      setCanManageDocuments(false);
      return;
    }

    const boardIdForCheck = activeBoard.id;
    const workspaceIdForCheck = activeBoard.workspaceId || resolvedWorkspaceId;
    let cancelled = false;
    setCanManageDocuments(false);

    void (async () => {
      const [boardMembersResult, wsMembersResult] = await Promise.allSettled([
        boardApi.getBoardMembers(boardIdForCheck),
        workspaceIdForCheck
          ? workspaceApi.listWorkspaceMembers(workspaceIdForCheck, { bypassCache: true })
          : Promise.resolve({ items: [] }),
      ]);
      if (cancelled) return;

      const isOwner =
        wsMembersResult.status === "fulfilled" &&
        wsMembersResult.value.items.some(
          (m) =>
            (m.userId === currentUserId || m.user?.id === currentUserId) &&
            m.role === "OWNER" &&
            !m.endedAt
        );
      const isPm =
        boardMembersResult.status === "fulfilled" &&
        boardMembersResult.value.some((m) => m.id === currentUserId && m.role === "PM");
      setCanManageDocuments(isOwner || isPm);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeBoard, resolvedWorkspaceId, currentUserId]);

  useCreateIntent("upload",Boolean(activeBoardId && canManageDocuments),()=>{setActiveTab("rag");setIsUploadOpen(true);});
  // Keep previewTarget document synced with latest store updates (e.g. after Retry)
  const activePreviewDocument = React.useMemo(() => {
    if (!previewTarget) return null;
    return documents.find((d) => d.id === previewTarget.document.id) ?? previewTarget.document;
  }, [previewTarget, documents]);

  const categories = React.useMemo(
    () => [...new Set(KNOWLEDGE_BASE_ARTICLES.map((article) => article.category))].sort(),
    []
  );

  const filteredArticles = React.useMemo(() => {
    const normalizedQuery = query.trim().toLocaleLowerCase();
    return KNOWLEDGE_BASE_ARTICLES.filter((article) => {
      const matchesCategory = category === "all" || article.category === category;
      const searchableText =
        `${article.title} ${article.summary} ${article.content}`.toLocaleLowerCase();
      return matchesCategory && (!normalizedQuery || searchableText.includes(normalizedQuery));
    });
  }, [category, query]);

  const uploadController = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => uploadController.current?.abort(), [activeBoardId]);
  const openExisting = async (id: string) => {
    if (!activeBoardId) return;
    let document = documents.find(d => d.id === id);
    if (!document) {
      await loadDocuments(activeBoardId);
      const state = useKnowledgeBaseStore.getState();
      if (state.activeBoardId !== activeBoardId) return;
      document = state.documents.find(d => d.id === id);
    }
    if (document) setPreviewTarget({ document, initialPage: null });
    else toast.error("This document is no longer available.");
  };
  const handleUpload = async (file: File): Promise<KnowledgeDocument> => {
    if (!activeBoardId) {
      throw new Error("Please select a board before uploading documents.");
    }
    const controller = new AbortController();
    uploadController.current = controller;
    const created = await uploadDocument(activeBoardId, file, controller.signal);
    if (controller.signal.aborted) throw new DOMException("Canceled", "AbortError");
    if (created.status === "FAILED") {
      toast.error(created.errorMessage || "Document uploaded, but ingestion failed.");
    } else if (created.status === "READY") {
      toast.success(`"${created.fileName}" uploaded and indexed.`);
    } else {
      toast.success(`"${created.fileName}" uploaded and queued for ingestion.`);
    }
    return created;
  };

  const handleRetryDocument = async (doc: KnowledgeDocument): Promise<KnowledgeDocument> => {
    try {
      const updated = await retryDocument(doc.id);
      if (updated.status === "FAILED") {
        toast.error(updated.errorMessage || "Retry failed. Please check the file and try again.");
      } else if (updated.status === "READY") {
        toast.success(`"${doc.fileName}" re-indexed successfully.`);
      } else {
        toast.success(`Retry started for "${doc.fileName}".`);
      }
      return updated;
    } catch (err) {
      toast.error(formatKbErrorMessage(err, "Failed to retry document ingestion."));
      throw err;
    }
  };

  const handleDownloadDocument = async (doc: KnowledgeDocument) => {
    try {
      const result = await knowledgeBaseApi.downloadDocument(doc.id, doc.fileName);
      const url = URL.createObjectURL(result.blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = result.fileName || doc.fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (err) {
      toast.error(formatKbErrorMessage(err, "Failed to download document."));
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setIsDeletingDoc(true);
    try {
      await deleteDocument(deleteTarget.id);
      toast.success(`"${deleteTarget.fileName}" deleted and vector embeddings purged.`);
      if (previewTarget?.document.id === deleteTarget.id) {
        setPreviewTarget(null);
      }
      setDeleteTarget(null);
    } catch (err) {
      toast.error(formatKbErrorMessage(err, "Failed to delete document."));
    } finally {
      setIsDeletingDoc(false);
    }
  };

  const handleSearchQuestion = async (q: string) => {
    if (!activeBoardId) return;
    await queryRAG(activeBoardId, q);
  };

  const handleSelectCitation = (citation: RAGCitation) => {
    const matched = documents.find((d) => d.id === citation.documentId);
    if (!matched) {
      toast.error("Source document is no longer available.");
      return;
    }
    setPreviewTarget({
      document: matched,
      initialPage: citation.pageNumber ?? null,
    });
  };

  const handleContinueInChat = (context: { question: string; citations: RAGCitation[] }) => {
    const targetBoardId = activeBoardId || activeBoards[0]?.id || "";
    const seedContext: AiAssistantSeedContext = {
      boardId: targetBoardId,
      question: context.question,
      citations: context.citations,
    };
    navigate(`${ROUTES.AI_ASSISTANT}?boardId=${encodeURIComponent(targetBoardId)}`, {
      state: { seedContext },
    });
  };

  const handleDeleteHistoryEntry = async (entryId: string) => {
    try {
      await deleteHistoryEntry(entryId);
      toast.success("History entry removed.");
    } catch (err) {
      toast.error(formatKbErrorMessage(err, "Failed to delete history entry."));
    }
  };

  const handleClearHistory = async () => {
    try {
      await clearHistory();
      toast.success("Query history cleared.");
    } catch (err) {
      toast.error(formatKbErrorMessage(err, "Failed to clear query history."));
    }
  };

  const handleSelectHistory = (entry: RagHistoryEntry) => {
    selectHistoryEntry(entry);
  };

  // Article reading view inside Playbook tab
  if (selectedArticle && activeTab === "playbook") {
    return (
      <div className="mx-auto max-w-5xl space-y-6 pb-12">
        <Button
          type="button"
          variant="ghost"
          onClick={() => setSelectedArticle(null)}
          className="gap-2 px-0 text-slate-600 hover:text-blue-700"
        >
          <ArrowLeft aria-hidden="true" className="h-4 w-4" /> Back to knowledge base
        </Button>
        <article className="overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm">
          <div className="border-b border-neutral-200 bg-neutral-50/70 px-6 py-7 sm:px-10 sm:py-9">
            <div className="flex flex-wrap items-center gap-2 text-xs font-medium">
              <span className="rounded-md border border-neutral-200 bg-white px-2.5 py-0.5 text-neutral-700">{selectedArticle.category}</span>
              <span className="rounded-md border border-primary-200 bg-primary-50 px-2.5 py-0.5 text-primary-700">
                Static guide
              </span>
            </div>
            <h1 className="mt-4 max-w-3xl text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">
              {selectedArticle.title}
            </h1>
            <p className="mt-2.5 max-w-2xl text-sm leading-6 text-neutral-600">
              {selectedArticle.summary}
            </p>
            <p className="mt-4 flex items-center gap-2 text-xs text-neutral-500">
              <Clock3 aria-hidden="true" className="h-3.5 w-3.5" /> {selectedArticle.readMinutes} min
              read
              <span aria-hidden="true">·</span> Updated {formatDate(selectedArticle.updatedAt)}
            </p>
          </div>
          <div className="max-w-3xl px-6 py-8 sm:px-10 sm:py-10">
            <div className="space-y-5 text-sm leading-7 text-slate-700">
              {selectedArticle.content.split("\n\n").map((paragraph) => (
                <p key={paragraph}>{paragraph}</p>
              ))}
            </div>
          </div>
        </article>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-7xl space-y-6 pb-16">
      {/* Compact Header */}
      <section className="rounded-2xl border border-neutral-200 bg-white px-6 py-6 shadow-xs sm:px-8 sm:py-7">
        <div className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div className="max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-md border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-700">
              <Database aria-hidden="true" className="h-3.5 w-3.5 text-primary-600" /> AI Knowledge Center
            </span>
            <h1 className="mt-3 text-2xl font-semibold tracking-tight text-neutral-900 sm:text-3xl">Knowledge Base</h1>
            <p className="mt-1.5 text-sm leading-6 text-neutral-600">
              Manage board documents on the left and ask grounded RAG questions with live citations
              on the right.
            </p>

            {/* Tab Navigation Switcher */}
            <div
              role="tablist"
              aria-label="Knowledge Base sections"
              className="mt-5 flex w-fit flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-neutral-100/80 p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "rag"}
                onClick={() => setActiveTab("rag")}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "rag"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                <Database className="h-3.5 w-3.5" />
                <span>Project Documents & RAG</span>
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "playbook"}
                onClick={() => setActiveTab("playbook")}
                className={`flex items-center gap-2 rounded-lg px-3.5 py-1.5 text-xs font-medium transition-colors ${
                  activeTab === "playbook"
                    ? "bg-white text-neutral-900 shadow-xs"
                    : "text-neutral-600 hover:text-neutral-900"
                }`}
              >
                <BookOpen className="h-3.5 w-3.5" />
                <span>Playbook & Guides</span>
              </button>
            </div>
          </div>

          {activeTab === "rag" && canManageDocuments && activeBoardId && (
            <Button
              type="button"
              onClick={() => setIsUploadOpen(true)}
              className="w-fit shrink-0 gap-2 rounded-lg bg-primary-600 text-white shadow-xs hover:bg-primary-700"
            >
              <UploadCloud className="h-4 w-4" />
              <span>Upload Document</span>
            </Button>
          )}
        </div>
      </section>

      {/* TAB 1: Project Documents & RAG Engine (Two-column 7/5 layout) */}
      {activeTab === "rag" && (
        <section className="space-y-5">
          {/* Board Selector & Metrics Header */}
          <BoardSelectorHeader
            boards={activeBoards.map((b) => ({ id: b.id, title: b.name || b.title }))}
            activeBoardId={activeBoardId}
            onSelectBoard={setActiveBoard}
            documents={documents}
          />

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 lg:items-start">
            {/* Left Column (7/12, 8/12 on xl): Project Documents Table */}
            <div className="space-y-3 lg:col-span-7 xl:col-span-8">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <FileText className="h-4 w-4 text-neutral-500" />
                  <h2 className="text-sm font-bold text-neutral-900">Project Documents</h2>
                </div>
                <span className="text-xs text-neutral-500">{documents.length} document(s)</span>
              </div>
              <DocumentTable
                documents={documents}
                searchQuery={searchQuery}
                statusFilter={selectedFilterStatus}
                onSearchChange={setSearchQuery}
                onStatusFilterChange={setStatusFilter}
                canManage={canManageDocuments}
                retryingIds={retryingIds}
                onPreview={(doc) => setPreviewTarget({ document: doc, initialPage: null })}
                onDownload={(doc) => void handleDownloadDocument(doc)}
                onRetry={(doc) => void handleRetryDocument(doc)}
                onRequestDelete={(doc) => setDeleteTarget(doc)}
                isLoading={isDocsLoading}
                errorMessage={errorMessage}
                accessDenied={accessDenied}
              />
              {pollingError && activeBoardId && (
                <div
                  role="status"
                  className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800"
                >
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-600" aria-hidden="true" />
                    <span>{pollingError}</span>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void loadDocuments(activeBoardId)}
                    className="h-7 shrink-0 border-amber-300 bg-white px-2.5 text-[11px] text-amber-900 hover:bg-amber-100"
                  >
                    Refresh
                  </Button>
                </div>
              )}
            </div>

            {/* Right Column (5/12, 4/12 on xl): Ask RAG + Answer Card + History */}
            <div className="space-y-4 lg:col-span-5 xl:col-span-4">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-primary-600" />
                  <h2 className="text-sm font-bold text-neutral-900">Ask RAG</h2>
                </div>
                {isQuerying && (
                  <button
                    type="button"
                    onClick={cancelRAGQuery}
                    className="text-xs font-medium text-neutral-500 hover:text-rose-600"
                  >
                    Stop
                  </button>
                )}
              </div>

              {aiDisabledMessage && (
                <div
                  role="alert"
                  className="flex items-start justify-between gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800"
                >
                  <div className="flex items-start gap-2.5">
                    <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
                    <div className="space-y-0.5">
                      <p className="font-semibold text-amber-900">AI service unavailable</p>
                      <p>{aiDisabledMessage}</p>
                    </div>
                  </div>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={clearAiDisabledMessage}
                    className="h-7 shrink-0 border-amber-300 bg-white px-2.5 text-[11px] text-amber-900 hover:bg-amber-100"
                  >
                    Try again
                  </Button>
                </div>
              )}

              <SemanticSearchBox
                onSearch={handleSearchQuestion}
                isLoading={isQuerying}
                disabled={Boolean(aiDisabledMessage) || !activeBoardId}
              />

              {ragError && !aiDisabledMessage && (
                <div
                  role="alert"
                  className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
                >
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                  <span>{ragError}</span>
                </div>
              )}

              <SemanticAnswerCard
                answer={ragAnswer}
                streamingText={ragStreamingText}
                streamingCitations={ragStreamingCitations}
                isStreaming={isQuerying}
                onClear={() => {
                  if (isQuerying) cancelRAGQuery();
                  clearRAGAnswer();
                }}
                onSelectCitation={handleSelectCitation}
                onContinueInChat={handleContinueInChat}
              />

              <RagHistoryList
                entries={ragHistory}
                isLoading={isHistoryLoading}
                error={historyError}
                deletingIds={deletingHistoryIds}
                isClearing={isClearingHistory}
                onSelect={handleSelectHistory}
                onDelete={(id) => void handleDeleteHistoryEntry(id)}
                onClearAll={() => void handleClearHistory()}
                onRetryLoad={activeBoardId ? () => void loadHistory(activeBoardId) : undefined}
              />
            </div>
          </div>
        </section>
      )}

      {/* TAB 2: Playbook & Guides (Static guides) */}
      {activeTab === "playbook" && (
        <section aria-label="Knowledge articles" className="space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-slate-200 bg-slate-50/80 px-4 py-3 text-xs text-slate-600">
            <span className="inline-flex items-center gap-2 font-semibold text-slate-800">
              <span className="rounded-full border border-slate-300 bg-white px-2.5 py-0.5 text-[11px] font-semibold text-slate-700">
                Static guides
              </span>
              Built-in Nexora reference articles (not indexed by board RAG).
            </span>
          </div>

          <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm sm:flex-row sm:items-end">
            <div className="flex-1">
              <Input
                type="search"
                label="Search articles"
                placeholder="Try “board status” or “membership”"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                actionSlot={<Search aria-hidden="true" className="h-4 w-4 text-slate-400" />}
              />
            </div>
            <div className="w-full space-y-1.5 sm:w-56">
              <label
                htmlFor="knowledge-category"
                className="block text-xs font-medium text-slate-700"
              >
                Filter by category
              </label>
              <select
                id="knowledge-category"
                value={category}
                onChange={(event) => setCategory(event.target.value)}
                className="h-10 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100"
              >
                <option value="all">All categories</option>
                {categories.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {filteredArticles.map((article) => (
              <article
                key={article.id}
                className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-6 shadow-sm transition hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
              >
                <div className="space-y-3">
                  <span className="inline-flex rounded-full bg-slate-100 px-3 py-1 text-xs font-medium text-slate-700">
                    {article.category}
                  </span>
                  <h3 className="text-lg font-semibold tracking-tight text-slate-900">
                    {article.title}
                  </h3>
                  <p className="line-clamp-3 text-sm leading-6 text-slate-600">{article.summary}</p>
                </div>
                <div className="mt-6 flex items-center justify-between border-t border-slate-100 pt-4 text-xs text-slate-500">
                  <span>{article.readMinutes} min read</span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => setSelectedArticle(article)}
                  >
                    Read article
                  </Button>
                </div>
              </article>
            ))}
          </div>
        </section>
      )}

      {/* Upload Document Modal */}
      <DocumentUploadModal
        open={isUploadOpen}
        onOpenChange={setIsUploadOpen}
        onUpload={handleUpload}
        onCancelUpload={() => uploadController.current?.abort()}
        onOpenExistingDocument={openExisting}
        onRetry={handleRetryDocument}
        isUploading={isUploading}
        retryingIds={retryingIds}
        uploadProgress={uploadProgress}
      />

      {/* Document Preview Drawer */}
      <DocumentPreviewDrawer
        document={activePreviewDocument}
        initialPage={previewTarget?.initialPage ?? null}
        canManage={canManageDocuments}
        isRetrying={
          activePreviewDocument ? retryingIds.includes(activePreviewDocument.id) : false
        }
        onClose={() => setPreviewTarget(null)}
        onDownload={(doc) => void handleDownloadDocument(doc)}
        onRetry={(doc) => void handleRetryDocument(doc)}
        onDelete={(doc) => setDeleteTarget(doc)}
      />

      {/* Shared Delete Confirmation Dialog (used by both Table and Preview Drawer) */}
      <DocumentDeleteDialog
        isOpen={Boolean(deleteTarget)}
        document={deleteTarget}
        isDeleting={isDeletingDoc}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
    </div>
  );
};
