import { useCreateIntent } from "@/hooks/useCreateIntent";
import * as React from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  BookOpen,
  Clock3,
  Database,
  FileText,
  Menu,
  RotateCcw,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { wikiApi } from "@/apis/wiki.api";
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
import {
  WikiAiDiffModal,
  WikiEmptyState,
  WikiGraphView,
  WikiPageView,
  WikiSidebar,
  type WikiActiveView,
} from "@/components/wiki";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getBoardDetailRoute, ROUTES } from "@/constants/routes";
import { useWorkspaceBoards } from "@/hooks";
import { useRealtime } from "@/providers/realtime-hooks";
import { KNOWLEDGE_BASE_ARTICLES } from "@/constants/knowledge-base-articles";
import { useAuthStore } from "@/stores/auth.store";
import { formatKbErrorMessage, useKnowledgeBaseStore } from "@/stores/knowledge-base.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type {
  AiAssistantSeedContext,
  KnowledgeBaseArticle,
  KnowledgeDocument,
  RAGCitation,
  RagHistoryEntry,
} from "@/types/knowledge-base";
import type {
  UpdateWikiPageInput,
  WikiBoardSpace,
  WikiGraphResponse,
  WikiPageDetail,
  WikiPageSummary,
  WikiProposal,
} from "@/types/wiki";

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
  const [searchParams] = useSearchParams();
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const urlPageId = searchParams.get("pageId");
  const urlAnchor = searchParams.get("anchor");
  const urlHighlight = searchParams.get("highlight");
  const isMountedRef = React.useRef(true);

  React.useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const [activeTab, setActiveTab] = React.useState<"rag" | "playbook">("rag");
  const [isUploadOpen, setIsUploadOpen] = React.useState(false);
  const [previewTarget, setPreviewTarget] = React.useState<PreviewTarget | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<KnowledgeDocument | null>(null);
  const [isDeletingDoc, setIsDeletingDoc] = React.useState(false);
  const [canManageDocuments, setCanManageDocuments] = React.useState(false);
  const [isWorkspaceOwner, setIsWorkspaceOwner] = React.useState(false);
  const [workspaceMembers, setWorkspaceMembers] = React.useState<
    Array<{ id: string; name: string; email?: string }>
  >([]);

  // Living Wiki shell states
  const [wikiView, setWikiView] = React.useState<WikiActiveView>({ kind: "home" });
  const [wikiSearch, setWikiSearch] = React.useState("");
  const [isWikiSidebarOpen, setIsWikiSidebarOpen] = React.useState(false);
  const [workspacePages, setWorkspacePages] = React.useState<WikiPageSummary[]>([]);
  const [boardSpaces, setBoardSpaces] = React.useState<WikiBoardSpace[]>([]);
  const [trashPages, setTrashPages] = React.useState<WikiPageSummary[]>([]);
  const [graphData, setGraphData] = React.useState<WikiGraphResponse | null>(null);
  const [activeWikiPage, setActiveWikiPage] = React.useState<WikiPageDetail | null>(null);
  const [treeFailed,setTreeFailed]=React.useState(false);
  const [pageFailed,setPageFailed]=React.useState(false);
  const [isWikiTreeLoading, setIsWikiTreeLoading] = React.useState(false);
  const [isSeedingWiki, setIsSeedingWiki] = React.useState(false);
  const [isCreatingWikiPage, setIsCreatingWikiPage] = React.useState(false);
  const wikiTreeRequestRef = React.useRef(0);
  const [isRequestingAiUpdate, setIsRequestingAiUpdate] = React.useState(false);
  const [activeProposal, setActiveProposal] = React.useState<WikiProposal | null>(null);
  const [isDiffModalOpen, setIsDiffModalOpen] = React.useState(false);

  React.useEffect(() => {
    if (urlPageId) {
      setWikiView({ kind: "page", pageId: urlPageId });
    }
  }, [urlPageId]);

  // Playbook states (static guides)
  const [query, setQuery] = React.useState("");
  const [category, setCategory] = React.useState("all");
  const [selectedArticle, setSelectedArticle] = React.useState<KnowledgeBaseArticle | null>(null);

  // Workspace and boards context
  const { workspace, boards, isLoading: isBoardsLoading } = useWorkspaceBoards();
  const { client } = useRealtime();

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

  // Resolve workspace membership even when there are no active boards. Board PM
  // permissions remain scoped to the selected active board.
  React.useEffect(() => {
    if (!resolvedWorkspaceId || !currentUserId) {
      setIsWorkspaceOwner(false);
      setWorkspaceMembers([]);
      setCanManageDocuments(false);
      return;
    }

    const workspaceIdForCheck = resolvedWorkspaceId;
    const boardIdForCheck = activeBoard?.id;
    let cancelled = false;
    setIsWorkspaceOwner(false);
    setWorkspaceMembers([]);
    setCanManageDocuments(false);

    void (async () => {
      const [boardMembersResult, wsMembersResult] = await Promise.allSettled([
        boardIdForCheck ? boardApi.getBoardMembers(boardIdForCheck) : Promise.resolve([]),
        workspaceApi.listWorkspaceMembers(workspaceIdForCheck, { bypassCache: true }),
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
      if (wsMembersResult.status === "fulfilled") {
        setWorkspaceMembers(
          wsMembersResult.value.items
            .filter((m) => !m.endedAt)
            .map((m) => ({
              id: m.userId || m.user?.id || "",
              name: m.user?.fullName || m.user?.email || "Member",
              email: m.user?.email,
            }))
            .filter((m) => Boolean(m.id))
        );
      }
      setIsWorkspaceOwner(isOwner);
      const isPm =
        boardMembersResult.status === "fulfilled" &&
        boardMembersResult.value.some((m) => m.id === currentUserId && m.role === "PM");
      setCanManageDocuments(isOwner || isPm);
    })();

    return () => {
      cancelled = true;
    };
  }, [activeBoard?.id, resolvedWorkspaceId, currentUserId]);

  const loadWikiTree = React.useCallback(async (wsId: string) => {
    const requestId = ++wikiTreeRequestRef.current;
    if (!wsId) {
      setWorkspacePages([]);
      setBoardSpaces([]);
      return;
    }
    setTreeFailed(false);
    setIsWikiTreeLoading(true);
    try {
      const tree = await wikiApi.getTree(wsId);
      if (requestId !== wikiTreeRequestRef.current) return;
      setWorkspacePages(tree.workspacePages ?? []);
      setBoardSpaces(tree.boardSpaces ?? []);
    } catch {
      if (requestId !== wikiTreeRequestRef.current) return;
      setTreeFailed(true);
      setWorkspacePages([]);
      setBoardSpaces([]);
    } finally {
      if (requestId === wikiTreeRequestRef.current) setIsWikiTreeLoading(false);
    }
  }, []);

  React.useEffect(() => {
    if (!resolvedWorkspaceId) {
      wikiTreeRequestRef.current += 1;
      setWorkspacePages([]);
      setBoardSpaces([]);
      setTrashPages([]);
      setGraphData(null);
      setActiveWikiPage(null);
      return;
    }
    setWorkspacePages([]);setBoardSpaces([]);
    setWikiView({ kind: "home" });
    setActiveWikiPage(null);
    setTrashPages([]);
    setGraphData(null);
    void loadWikiTree(resolvedWorkspaceId);
  }, [resolvedWorkspaceId, loadWikiTree]);

  React.useEffect(() => {
    if (!resolvedWorkspaceId) return;
    let cancelled = false;
    if (wikiView.kind === "trash") {
      void wikiApi
        .getTrash(resolvedWorkspaceId)
        .then((pages) => {
          if (!cancelled) setTrashPages(pages);
        })
        .catch(() => {
          if (!cancelled) setTrashPages([]);
        });
    } else if (wikiView.kind === "graph") {
      void wikiApi
        .getGraph(resolvedWorkspaceId)
        .then((graph) => {
          if (!cancelled) setGraphData(graph);
        })
        .catch(() => {
          if (!cancelled) setGraphData({ nodes: [], edges: [] });
        });
    } else if (wikiView.kind === "page") {
      setActiveWikiPage(null);setPageFailed(false);
      void wikiApi
        .getPage(resolvedWorkspaceId, wikiView.pageId)
        .then((page) => {
          if (!cancelled) setActiveWikiPage(page);
        })
        .catch((err) => {
          if (cancelled) return;
          setPageFailed(true);
          toast.error(getUserFacingApiError(err, "Could not load wiki page."));
          setActiveWikiPage(null);
        });
    }
    return () => {
      cancelled = true;
    };
  }, [resolvedWorkspaceId, wikiView]);

  React.useEffect(() => {
    if (!client || !resolvedWorkspaceId) return;
    const unsubscribeWorkspace = client.subscribeWorkspace(resolvedWorkspaceId);
    const unsubscribeEvents = client.onEvent((event) => {
      if (event.workspaceId !== resolvedWorkspaceId || event.event !== "WIKI_INDEX_UPDATED") return;
      const payload = event.data as {
        pageId?: string;
        indexStatus?: WikiPageDetail["indexStatus"];
        chunkCount?: number;
        indexError?: string | null;
        lastIndexedAt?: string | null;
      };
      if (payload.pageId) {
        setActiveWikiPage((prev) =>
          prev && prev.id === payload.pageId
            ? {
                ...prev,
                indexStatus: payload.indexStatus ?? prev.indexStatus,
                chunkCount: payload.chunkCount ?? prev.chunkCount,
                indexError: payload.indexError === undefined ? prev.indexError : payload.indexError,
                lastIndexedAt: payload.lastIndexedAt === undefined ? prev.lastIndexedAt : payload.lastIndexedAt,
              }
            : prev
        );
      }
      void loadWikiTree(resolvedWorkspaceId);
    });
    return () => {
      unsubscribeEvents();
      unsubscribeWorkspace();
    };
  }, [client, resolvedWorkspaceId, loadWikiTree]);

  const pollingPageId = activeWikiPage?.id;
  const pollingIndexStatus = activeWikiPage?.indexStatus;
  React.useEffect(() => {
    if (
      wikiView.kind !== "page" ||
      !pollingPageId ||
      pollingPageId !== wikiView.pageId ||
      (pollingIndexStatus !== "QUEUED" && pollingIndexStatus !== "INDEXING")
    ) return;
    const targetPageId = pollingPageId;
    const targetWorkspaceId = resolvedWorkspaceId;
    let cancelled = false;
    const timer = window.setInterval(() => {
      void wikiApi
        .getPage(targetWorkspaceId, targetPageId)
        .then((page) => {
          if (!cancelled) setActiveWikiPage((prev) => (prev?.id === targetPageId ? page : prev));
        })
        .catch(() => undefined);
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [wikiView, pollingPageId, pollingIndexStatus, resolvedWorkspaceId]);

  const hasAnyWikiPages =
    workspacePages.length > 0 || boardSpaces.some((space) => space.pages.length > 0);

  const handleAskAiFromWiki = (q: string) => {
    const targetBoardId = activeBoardId || activeBoards[0]?.id || "";
    navigate(`${ROUTES.AI_ASSISTANT}?boardId=${encodeURIComponent(targetBoardId)}`, {
      state: { seedContext: { boardId: targetBoardId, question: q, citations: [] } },
    });
  };

  const handleRequestAiUpdate = async () => {
    if (!resolvedWorkspaceId || !activeWikiPage || isRequestingAiUpdate) return;
    const targetWsId = resolvedWorkspaceId;
    const targetPageId = activeWikiPage.id;
    setIsRequestingAiUpdate(true);
    try {
      const enqueued = await wikiApi.requestAiUpdate(targetWsId, targetPageId);
      let resolvedProposalId: string | undefined;
      let jobCompleted = false;

      for (let attempt = 0; attempt < 20; attempt += 1) {
        if (!isMountedRef.current) return;
        const job = await wikiApi.getJob(targetWsId, enqueued.jobId);
        if (job.status === "COMPLETED") {
          resolvedProposalId = job.resultJson?.proposalId;
          jobCompleted = true;
          break;
        }
        if (job.status === "FAILED" || job.status === "CANCELLED") {
          throw new Error(job.error || "AI update draft failed.");
        }
        await new Promise((resolve) => window.setTimeout(resolve, 1000));
      }

      if (!isMountedRef.current) return;
      if (!jobCompleted) {
        toast.info("AI update draft is still processing. Check back shortly.");
        return;
      }

      const proposals = await wikiApi.getPageProposals(targetWsId, targetPageId);
      const matched = resolvedProposalId
        ? proposals.find((p) => p.id === resolvedProposalId)
        : undefined;

      if (!matched) {
        toast.info("AI update draft finished without a pending proposal.");
        return;
      }
      if (isMountedRef.current) {
        setActiveProposal(matched);
        setIsDiffModalOpen(true);
      }
    } catch (err) {
      if (isMountedRef.current) {
        const message =
          err instanceof Error && err.message
            ? err.message
            : getUserFacingApiError(err, "Failed to generate AI update draft.");
        toast.error(message);
      }
    } finally {
      if (isMountedRef.current) {
        setIsRequestingAiUpdate(false);
      }
    }
  };

  const handleDismissStale = async () => {
    if (!resolvedWorkspaceId || !activeWikiPage) return;
    const targetWsId = resolvedWorkspaceId;
    const targetPageId = activeWikiPage.id;
    try {
      await wikiApi.dismissStale(targetWsId, targetPageId);
      setActiveWikiPage((prev) =>
        prev && prev.id === targetPageId
          ? { ...prev, isPotentiallyStale: false, staleReason: null }
          : prev
      );
      void loadWikiTree(targetWsId);
      toast.success("Stale flag dismissed.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Could not dismiss stale flag."));
    }
  };

  const handleApproveProposal = async (proposalId: string) => {
    if (!resolvedWorkspaceId) return;
    const targetWsId = resolvedWorkspaceId;
    const targetPageId = activeWikiPage?.id;
    await wikiApi.decideProposal(targetWsId, proposalId, {
      decision: "APPROVE",
    });
    if (targetPageId) {
      const refreshed = await wikiApi.getPage(targetWsId, targetPageId);
      setActiveWikiPage((prev) => (prev?.id === targetPageId ? refreshed : prev));
    }
    void loadWikiTree(targetWsId);
    setIsDiffModalOpen(false);
    setActiveProposal(null);
    toast.success("AI update approved and applied.");
  };

  const handleRejectProposal = async (proposalId: string) => {
    if (!resolvedWorkspaceId) return;
    await wikiApi.decideProposal(resolvedWorkspaceId, proposalId, { decision: "REJECT" });
    setIsDiffModalOpen(false);
    setActiveProposal(null);
    toast.success("AI proposal rejected.");
  };

  const handleUseSuggestedStructure = async () => {
    if (!resolvedWorkspaceId) return;
    setIsSeedingWiki(true);
    try {
      const seeded = await wikiApi.seedStructure(resolvedWorkspaceId);
      await loadWikiTree(resolvedWorkspaceId);
      const overview = seeded.pages.find((p) => p.slug === "overview") ?? seeded.pages[0];
      if (overview) {
        setWikiView({ kind: "page", pageId: overview.id });
      }
      toast.success("Starter wiki structure created.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to create starter wiki structure."));
    } finally {
      setIsSeedingWiki(false);
    }
  };

  const handleCreateBlankWikiPage = async () => {
    if (!resolvedWorkspaceId) return;
    setIsCreatingWikiPage(true);
    try {
      const created = await wikiApi.createPage(resolvedWorkspaceId, {
        title: "Untitled page",
        contentMarkdown: "",
      });
      await loadWikiTree(resolvedWorkspaceId);
      setWikiView({ kind: "page", pageId: created.id });
      toast.success("Wiki page created.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to create wiki page."));
    } finally {
      setIsCreatingWikiPage(false);
    }
  };

  const handleUpdateWikiPermissions = async (payload: UpdateWikiPageInput) => {
    if (!resolvedWorkspaceId || !activeWikiPage) return;
    const updated = await wikiApi.updatePage(resolvedWorkspaceId, activeWikiPage.id, payload);
    const targetPageId = activeWikiPage.id;
    setActiveWikiPage((prev) => (prev?.id === targetPageId ? { ...prev, ...updated } : prev));
    await loadWikiTree(resolvedWorkspaceId);
    toast.success("Page permissions updated.");
  };

  const handleDeleteWikiPage = async () => {
    if (!resolvedWorkspaceId || !activeWikiPage) return;
    try {
      await wikiApi.deletePage(resolvedWorkspaceId, activeWikiPage.id);
      await loadWikiTree(resolvedWorkspaceId);
      setActiveWikiPage(null);
      setWikiView({ kind: "home" });
      toast.success("Page moved to Trash.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to move page to Trash."));
    }
  };

  const handleRestoreWikiPage = async (pageId: string) => {
    if (!resolvedWorkspaceId) return;
    try {
      await wikiApi.restorePage(resolvedWorkspaceId, pageId);
      const [nextTrash] = await Promise.all([
        wikiApi.getTrash(resolvedWorkspaceId),
        loadWikiTree(resolvedWorkspaceId),
      ]);
      setTrashPages(nextTrash);
      toast.success("Page restored.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Could not restore page."));
    }
  };

  const [managedBoards,setManagedBoards]=React.useState<Set<string>>(new Set());
  const relevantBoards = [...new Set((wikiView.kind==="trash" ? trashPages : [activeWikiPage])
    .flatMap(page=>page?.boardId ? [page.boardId] : []))].sort().join(",");
  React.useEffect(()=>{
    let active=true;
    setManagedBoards(new Set());
    if(!currentUserId || !resolvedWorkspaceId || !relevantBoards || isWorkspaceOwner)return;
    void Promise.all(relevantBoards.split(",").map(async id=>{
      try{
        const members=await boardApi.getBoardMembers(id);
        return members.some(m=>m.id===currentUserId && m.role==="PM") ? id : null;
      }catch{return null;}
    })).then(ids=>{if(active)setManagedBoards(new Set(ids.filter(id=>id!==null)));});
    return ()=>{active=false};
  },[currentUserId,resolvedWorkspaceId,relevantBoards,isWorkspaceOwner]);
  const canWritePage=(page:WikiPageSummary)=>Boolean(page.workspaceId===resolvedWorkspaceId && currentUserId &&
    (isWorkspaceOwner || page.createdBy===currentUserId || (page.boardId && managedBoards.has(page.boardId))));
  const canEditActiveWikiPage=Boolean(activeWikiPage && canWritePage(activeWikiPage));

  const activeWikiScopeLabel = React.useMemo(() => {
    if (!activeWikiPage?.boardId) return "Workspace Wiki";
    const match = boardSpaces.find((s) => s.boardId === activeWikiPage.boardId);
    return match?.boardName || "Board Space";
  }, [activeWikiPage, boardSpaces]);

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
    <div className="flex min-h-[calc(100vh-4rem)] w-full overflow-x-hidden rounded-2xl border border-neutral-200/80 bg-neutral-50/40">
      <WikiSidebar
        workspacePages={workspacePages}
        boardSpaces={boardSpaces}
        filesBoardName={activeBoard?.name}
        uploadedFilesCount={activeBoard ? documents.length : 0}
        activeView={wikiView}
        searchQuery={wikiSearch}
        onSearchChange={setWikiSearch}
        onAskAi={handleAskAiFromWiki}
        onSelectView={setWikiView}
        onNewPage={resolvedWorkspaceId ? () => void handleCreateBlankWikiPage() : undefined}
        onUploadFile={() => setIsUploadOpen(true)}
        canUploadFile={canManageDocuments && Boolean(activeBoardId)}
        isMobileOpen={isWikiSidebarOpen}
        onCloseMobile={() => setIsWikiSidebarOpen(false)}
      />

      <div className="min-w-0 flex-1 space-y-6 px-4 py-5 pb-16 sm:px-6">
        {/* Mobile / Tablet Drawer Toggle */}
        <div className="flex items-center justify-between gap-2 lg:hidden">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setIsWikiSidebarOpen(true)}
            aria-label="Open wiki sidebar"
            className="h-8 gap-1.5 rounded-lg text-xs"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>Wiki menu</span>
          </Button>
          {resolvedWorkspaceId && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => void handleCreateBlankWikiPage()}
              className="h-8 rounded-lg text-xs"
            >
              New page
            </Button>
          )}
        </div>

        {/* WIKI PAGE VIEW */}
        {treeFailed && <button type="button" className="text-sm text-error-600" onClick={()=>void loadWikiTree(resolvedWorkspaceId)}>Could not load Wiki. Retry</button>}
        {wikiView.kind==="page" && activeWikiPage?.id!==wikiView.pageId && (
          pageFailed ? <button type="button" onClick={()=>setWikiView({...wikiView})}>Page unavailable. Retry</button> : <p role="status">Loading page...</p>
        )}
        {wikiView.kind === "page" && activeWikiPage?.id===wikiView.pageId && (
          <WikiPageView
            page={activeWikiPage}
            workspaceId={resolvedWorkspaceId}
            allPages={[
              ...workspacePages,
              ...boardSpaces.flatMap((space) => space.pages),
            ]}
            scopeLabel={activeWikiScopeLabel}
            canEdit={canEditActiveWikiPage}
            boards={activeBoards.map((b) => ({ id: b.id, name: b.name || b.title }))}
            members={workspaceMembers}
            onUpdatePermissions={handleUpdateWikiPermissions}
            onSaveContent={async (payload) => {
              const targetWorkspaceId = resolvedWorkspaceId;
              const targetPageId = activeWikiPage.id;
              const updated = await wikiApi.updatePage(
                targetWorkspaceId,
                targetPageId,
                payload
              );
              setActiveWikiPage((prev) => (prev?.id === targetPageId ? { ...prev, ...updated } : prev));
              void loadWikiTree(targetWorkspaceId);
              return updated;
            }}
            onReindex={async () => {
              const targetWorkspaceId = resolvedWorkspaceId;
              const targetPageId = activeWikiPage.id;
              await wikiApi.reindexPage(targetWorkspaceId, targetPageId);
              setActiveWikiPage((prev) =>
                prev?.id === targetPageId ? { ...prev, indexStatus: "QUEUED", indexError: null } : prev
              );
              toast.success("Re-index queued.");
            }}
            onRolledBack={(updated) => {
              const targetPageId = activeWikiPage.id;
              setActiveWikiPage((prev) => (prev?.id === targetPageId ? { ...prev, ...updated } : prev));
              void loadWikiTree(resolvedWorkspaceId);
              toast.success(`Restored to v${updated.version}.`);
            }}
            onReloadLatest={async () => {
              const targetWorkspaceId = resolvedWorkspaceId;
              const targetPageId = activeWikiPage.id;
              try {
                const latest = await wikiApi.getPage(targetWorkspaceId, targetPageId);
                setActiveWikiPage((prev) => (prev?.id === targetPageId ? latest : prev));
              } catch (err) {
                toast.error(getUserFacingApiError(err, "Could not reload the latest page."));
              }
            }}
            onDeleteToTrash={handleDeleteWikiPage}
            onOpenLinkedPage={(pageId) => setWikiView({ kind: "page", pageId })}
            onRequestAiUpdate={handleRequestAiUpdate}
            onDismissStale={handleDismissStale}
            isRequestingAiUpdate={isRequestingAiUpdate}
            onAskAiFromHighlight={(snippet) =>
              handleAskAiFromWiki(
                `Regarding wiki page "${activeWikiPage.title}" (${activeWikiPage.id}):\n> ${snippet}`
              )
            }
            highlightAnchor={urlPageId === activeWikiPage.id ? urlAnchor : null}
            highlightSnippet={urlPageId === activeWikiPage.id ? urlHighlight : null}
          />
        )}

        {/* INTERACTIVE KNOWLEDGE GRAPH VIEW */}
        {wikiView.kind === "graph" && (
          <WikiGraphView
            nodes={graphData?.nodes ?? []}
            edges={graphData?.edges ?? []}
            onOpenWikiPage={(pageId) => setWikiView({ kind: "page", pageId })}
            onOpenBoardCard={(boardId, cardId) => navigate(getBoardDetailRoute(boardId, cardId))}
            onOpenDocuments={() => setWikiView({ kind: "files" })}
          />
        )}

        {/* TRASH VIEW */}
        {wikiView.kind === "trash" && (
          <section className="space-y-4 rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
            <div className="flex items-center gap-2">
              <Trash2 className="h-5 w-5 text-neutral-500" aria-hidden="true" />
              <h2 className="text-lg font-bold text-neutral-900">Trash</h2>
            </div>
            {trashPages.length === 0 ? (
              <p className="text-xs text-neutral-500">Trash is empty.</p>
            ) : (
              <ul className="divide-y divide-neutral-100 rounded-xl border border-neutral-200">
                {trashPages.map((page) => (
                  <li
                    key={page.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-semibold text-neutral-900">
                        {page.title}
                      </div>
                      <div className="text-xs text-neutral-400">{page.slug}</div>
                    </div>
                    {canWritePage(page) && <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void handleRestoreWikiPage(page.id)}
                      className="h-8 gap-1.5 rounded-lg text-xs"
                    >
                      <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      Restore
                    </Button>}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* HOME SMART EMPTY STATE */}
        {wikiView.kind === "home" && resolvedWorkspaceId && !treeFailed && !isWikiTreeLoading && !hasAnyWikiPages && (
          <WikiEmptyState
            onUseSuggestedStructure={handleUseSuggestedStructure}
            onCreateBlankPage={handleCreateBlankWikiPage}
            isSeeding={isSeedingWiki}
            isCreating={isCreatingWikiPage}
          />
        )}

        {/* Compact Header & Existing KB Documents/RAG Workspace (shown on Home & Files) */}
        {(wikiView.kind === "home" || wikiView.kind === "files") && (
          <>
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
                  <span>{pollingError}</span>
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

      </>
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
        workspaceId={resolvedWorkspaceId}
        initialPage={previewTarget?.initialPage ?? null}
        canManage={canManageDocuments}
        isRetrying={
          activePreviewDocument ? retryingIds.includes(activePreviewDocument.id) : false
        }
        onClose={() => setPreviewTarget(null)}
        onDownload={(doc) => void handleDownloadDocument(doc)}
        onRetry={(doc) => void handleRetryDocument(doc)}
        onDelete={(doc) => setDeleteTarget(doc)}
        onConvertToWikiPage={
          resolvedWorkspaceId
            ? (doc) => wikiApi.convertDocumentToPage(resolvedWorkspaceId, doc.id)
            : undefined
        }
        onOpenConvertedPage={(pageId) => {
          void loadWikiTree(resolvedWorkspaceId);
          setWikiView({ kind: "page", pageId });
          toast.success("Document converted to Wiki page.");
        }}
      />

      {/* Shared Delete Confirmation Dialog (used by both Table and Preview Drawer) */}
      <DocumentDeleteDialog
        isOpen={Boolean(deleteTarget)}
        document={deleteTarget}
        isDeleting={isDeletingDoc}
        onClose={() => setDeleteTarget(null)}
        onConfirm={() => void handleConfirmDelete()}
      />
      {/* HITL AI Diff Modal */}
      <WikiAiDiffModal
        isOpen={isDiffModalOpen}
        proposal={activeProposal}
        onClose={() => setIsDiffModalOpen(false)}
        onApprove={handleApproveProposal}
        onReject={handleRejectProposal}
      />
    </div>
    </div>
  );
};
