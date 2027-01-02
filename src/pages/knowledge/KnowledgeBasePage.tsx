import { useCreateIntent } from "@/hooks/useCreateIntent";
import * as React from "react";
import { useLocation, useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  Clock3,
  FileText,
  FolderKanban,
  RotateCcw,
  Trash2,
  UploadCloud,
} from "lucide-react";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { wikiApi } from "@/apis/wiki.api";
import { workspaceApi } from "@/apis/workspace.api";
import {
  DocumentDeleteDialog,
  DocumentPreviewDrawer,
  DocumentTable,
  DocumentUploadModal,
} from "@/components/knowledge-base";
import {
  WikiAiDiffModal,
  WikiGraphView,
  WikiHomeView,
  WikiHorizontalHeader,
  WikiPagesView,
  WikiPageView,
  WikiSearchModal,
  type WikiActiveView,
  type WikiTabKey,
} from "@/components/wiki";
import { Button } from "@/components/ui/button";
import { getBoardDetailRoute, ROUTES } from "@/constants/routes";
import { useWorkspaceBoards } from "@/hooks";
import { useRealtime } from "@/providers/realtime-hooks";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import { formatKbErrorMessage, useKnowledgeBaseStore } from "@/stores/knowledge-base.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type {
  KnowledgeBaseArticle,
  KnowledgeDocument,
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
  const location = useLocation();
  const params = useParams<{ pageId?: string; boardId?: string }>();
  const [searchParams] = useSearchParams();
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const urlPageId = params.pageId || searchParams.get("pageId");
  const urlSpaceBoardId = params.boardId || null;
  const urlAnchor = searchParams.get("anchor");
  const urlHighlight =
    ((location.state as { highlightSnippet?: string } | null)?.highlightSnippet) ||
    searchParams.get("highlight");
  const urlProposalId = searchParams.get("proposalId");
  const isMountedRef = React.useRef(true);
  const [isSearchModalOpen, setIsSearchModalOpen] = React.useState(false);

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.shiftKey) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        if (document.querySelector('[role="dialog"]')) return;
        event.preventDefault();
        setIsSearchModalOpen(true);
      }
    };
    const onOpenWikiSearch = () => setIsSearchModalOpen(true);
    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("nexora:open-wiki-search", onOpenWikiSearch);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("nexora:open-wiki-search", onOpenWikiSearch);
    };
  }, []);

  const activeRouteTab: WikiTabKey = React.useMemo(() => {
    const path = location.pathname;
    if (path.startsWith(ROUTES.WIKI_PAGES)) return "pages";
    if (path.startsWith(ROUTES.WIKI_SPACES)) return "spaces";
    if (path.startsWith(ROUTES.WIKI_FILES)) return "files";
    if (path.startsWith(ROUTES.WIKI_GRAPH)) return "graph";
    if (path.startsWith(ROUTES.WIKI_TRASH)) return "trash";
    return "home";
  }, [location.pathname]);

  // Redirect legacy /knowledge?pageId=<id> to /knowledge/pages/<id> (never keep raw snippet in URL)
  React.useEffect(() => {
    const legacyPageId = searchParams.get("pageId");
    if (location.pathname === ROUTES.KNOWLEDGE_BASE && legacyPageId) {
      const next = new URLSearchParams();
      if (urlAnchor) next.set("anchor", urlAnchor);
      if (urlProposalId) next.set("proposalId", urlProposalId);
      const qs = next.toString();
      navigate(`${ROUTES.WIKI_PAGES}/${encodeURIComponent(legacyPageId)}${qs ? `?${qs}` : ""}`, {
        replace: true,
        state: urlHighlight ? { highlightSnippet: urlHighlight } : undefined,
      });
    }
  }, [location.pathname, searchParams, urlAnchor, urlProposalId, urlHighlight, navigate]);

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
  const [pinOverrides, setPinOverrides] = React.useState<Record<string, boolean>>({});
  const [pageRetryNonce, setPageRetryNonce] = React.useState(0);

  const navigateToWikiView = React.useCallback(
    (view: WikiActiveView) => {
      setWikiView(view);
      if (view.kind === "home") navigate(ROUTES.KNOWLEDGE_BASE);
      else if (view.kind === "page") navigate(`${ROUTES.WIKI_PAGES}/${encodeURIComponent(view.pageId)}`);
      else if (view.kind === "files") navigate(ROUTES.WIKI_FILES);
      else if (view.kind === "graph") navigate(ROUTES.WIKI_GRAPH);
      else if (view.kind === "trash") navigate(ROUTES.WIKI_TRASH);
    },
    [navigate]
  );

  const navigateToTab = React.useCallback(
    (tab: WikiTabKey) => {
      if (tab === "home") navigate(ROUTES.KNOWLEDGE_BASE);
      else if (tab === "pages") navigate(ROUTES.WIKI_PAGES);
      else if (tab === "spaces") navigate(ROUTES.WIKI_SPACES);
      else if (tab === "files") navigate(ROUTES.WIKI_FILES);
      else if (tab === "graph") navigate(ROUTES.WIKI_GRAPH);
      else if (tab === "trash") navigate(ROUTES.WIKI_TRASH);
    },
    [navigate]
  );

  // Keep wikiView synchronized with nested URL routes
  React.useEffect(() => {
    if (params.pageId) {
      setWikiView({ kind: "page", pageId: params.pageId });
    } else if (activeRouteTab === "files") {
      setWikiView({ kind: "files" });
    } else if (activeRouteTab === "graph") {
      setWikiView({ kind: "graph" });
    } else if (activeRouteTab === "trash") {
      setWikiView({ kind: "trash" });
    } else {
      setWikiView({ kind: "home" });
    }
  }, [params.pageId, activeRouteTab]);
  const [workspacePages, setWorkspacePages] = React.useState<WikiPageSummary[]>([]);
  const [boardSpaces, setBoardSpaces] = React.useState<WikiBoardSpace[]>([]);
  const allWikiPages = React.useMemo(
    () => [...workspacePages, ...boardSpaces.flatMap((s) => s.pages)],
    [workspacePages, boardSpaces]
  );
  const [trashPages, setTrashPages] = React.useState<WikiPageSummary[]>([]);
  const [graphData, setGraphData] = React.useState<WikiGraphResponse | null>(null);
  const [activeWikiPage, setActiveWikiPage] = React.useState<WikiPageDetail | null>(null);
  const [treeFailed, setTreeFailed] = React.useState(false);
  const [pageFailed, setPageFailed] = React.useState(false);
  const [trashFailed, setTrashFailed] = React.useState(false);
  const [graphFailed, setGraphFailed] = React.useState(false);
  const [trashRetryNonce, setTrashRetryNonce] = React.useState(0);
  const [graphRetryNonce, setGraphRetryNonce] = React.useState(0);
  const [isWikiTreeLoading, setIsWikiTreeLoading] = React.useState(false);
  const [isSeedingWiki, setIsSeedingWiki] = React.useState(false);
  const [isCreatingWikiPage, setIsCreatingWikiPage] = React.useState(false);
  const wikiTreeRequestRef = React.useRef(0);
  const [isRequestingAiUpdate, setIsRequestingAiUpdate] = React.useState(false);
  const [activeProposal, setActiveProposal] = React.useState<WikiProposal | null>(null);
  const [isDiffModalOpen, setIsDiffModalOpen] = React.useState(false);

  // Playbook states (static guides)
  const [selectedArticle, setSelectedArticle] = React.useState<KnowledgeBaseArticle | null>(null);

  // Workspace and boards context
  const { workspace, boards, isLoading: isBoardsLoading } = useWorkspaceBoards();
  const { client } = useRealtime();

  // Only show active boards in Knowledge Base (BE rejects archived boards with 403 RESOURCE_ARCHIVED)
  const activeBoards = React.useMemo(
    () => (Array.isArray(boards) ? boards.filter((b) => b.status !== "archived") : []),
    [boards]
  );

  // Knowledge Base document store
  const {
    documents,
    isLoading: isDocsLoading,
    isUploading,
    uploadProgress,
    retryingIds,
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
    cancelRAGQuery,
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

  // Hydrate per-workspace pin overrides from localStorage
  React.useEffect(() => {
    if (!resolvedWorkspaceId) {
      setPinOverrides({});
      return;
    }
    try {
      const raw = localStorage.getItem(`nexora:wiki:pin-overrides:${resolvedWorkspaceId}`);
      const parsed = raw ? (JSON.parse(raw) as unknown) : {};
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        setPinOverrides(parsed as Record<string, boolean>);
      } else {
        setPinOverrides({});
      }
    } catch {
      setPinOverrides({});
    }
  }, [resolvedWorkspaceId]);

  const effectivePinnedIds = React.useMemo(() => {
    const all = [...workspacePages, ...boardSpaces.flatMap((s) => s.pages)];
    const set = new Set<string>();
    for (const p of all) {
      const override = pinOverrides[p.id];
      if (override !== undefined ? override : p.isPinned) {
        set.add(p.id);
      }
    }
    return set;
  }, [workspacePages, boardSpaces, pinOverrides]);

  const handleTogglePin = React.useCallback(
    (pageId: string) => {
      const isCurrentlyPinned = effectivePinnedIds.has(pageId);
      setPinOverrides((prev) => {
        const next = { ...prev, [pageId]: !isCurrentlyPinned };
        try {
          if (resolvedWorkspaceId) {
            localStorage.setItem(
              `nexora:wiki:pin-overrides:${resolvedWorkspaceId}`,
              JSON.stringify(next)
            );
          }
        } catch {
          // Ignore storage quota errors
        }
        return next;
      });
    },
    [effectivePinnedIds, resolvedWorkspaceId]
  );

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

  const prevWikiWorkspaceRef = React.useRef<string>("");
  const currentRouteParamsRef = React.useRef({ pageId: params.pageId, boardId: params.boardId });
  currentRouteParamsRef.current = { pageId: params.pageId, boardId: params.boardId };
  React.useEffect(() => {
    if (!resolvedWorkspaceId) {
      wikiTreeRequestRef.current += 1;
      setWorkspacePages([]);
      setBoardSpaces([]);
      setTrashPages([]);
      setGraphData(null);
      setActiveWikiPage(null);
      prevWikiWorkspaceRef.current = "";
      return;
    }
    const workspaceChanged =
      prevWikiWorkspaceRef.current !== "" && prevWikiWorkspaceRef.current !== resolvedWorkspaceId;
    prevWikiWorkspaceRef.current = resolvedWorkspaceId;
    setWorkspacePages([]);
    setBoardSpaces([]);
    setActiveWikiPage(null);
    setTrashPages([]);
    setGraphData(null);
    if (workspaceChanged) {
      setWikiView({ kind: "home" });
      if (currentRouteParamsRef.current.pageId || currentRouteParamsRef.current.boardId) {
        navigate(ROUTES.KNOWLEDGE_BASE, { replace: true });
      }
    }
    void loadWikiTree(resolvedWorkspaceId);
    // Intentionally exclude params/navigate so navigating between pages never refetches the tree
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [resolvedWorkspaceId, loadWikiTree]);

  React.useEffect(() => {
    if (!resolvedWorkspaceId) return;
    let cancelled = false;
    if (wikiView.kind === "trash") {
      setTrashFailed(false);
      void wikiApi
        .getTrash(resolvedWorkspaceId)
        .then((pages) => {
          if (!cancelled) setTrashPages(pages);
        })
        .catch(() => {
          if (!cancelled) {
            setTrashFailed(true);
            setTrashPages([]);
          }
        });
    } else if (wikiView.kind === "graph") {
      setGraphFailed(false);
      void wikiApi
        .getGraph(resolvedWorkspaceId)
        .then((graph) => {
          if (!cancelled) setGraphData(graph);
        })
        .catch(() => {
          if (!cancelled) {
            setGraphFailed(true);
            setGraphData({ nodes: [], edges: [] });
          }
        });
    } else if (wikiView.kind === "page") {
      setActiveWikiPage(null);
      setPageFailed(false);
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
  }, [resolvedWorkspaceId, wikiView, pageRetryNonce, trashRetryNonce, graphRetryNonce]);

  React.useEffect(() => {
    if (!urlProposalId || !urlPageId || !resolvedWorkspaceId) return;
    let cancelled = false;
    void wikiApi
      .getPageProposals(resolvedWorkspaceId, urlPageId)
      .then((proposals) => {
        if (cancelled) return;
        const matched = proposals.find((p) => p.id === urlProposalId);
        if (matched) {
          setActiveProposal(matched);
          setIsDiffModalOpen(true);
        }
      })
      .catch((err) => {
        if (!cancelled) toast.error(getUserFacingApiError(err, "Could not load proposal."));
      });
    return () => {
      cancelled = true;
    };
  }, [urlProposalId, urlPageId, resolvedWorkspaceId]);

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
        .catch((err) => {
        if (!cancelled) toast.error(getUserFacingApiError(err, "Could not load proposal."));
      });
    }, 3000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [wikiView, pollingPageId, pollingIndexStatus, resolvedWorkspaceId]);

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
    if (searchParams.has("proposalId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("proposalId");
      const qs = next.toString();
      navigate(`${location.pathname}${qs ? `?${qs}` : ""}`, { replace: true });
    }
    toast.success("AI update approved and applied.");
  };

  const handleRejectProposal = async (proposalId: string) => {
    if (!resolvedWorkspaceId) return;
    await wikiApi.decideProposal(resolvedWorkspaceId, proposalId, { decision: "REJECT" });
    setIsDiffModalOpen(false);
    setActiveProposal(null);
    if (searchParams.has("proposalId")) {
      const next = new URLSearchParams(searchParams);
      next.delete("proposalId");
      const qs = next.toString();
      navigate(`${location.pathname}${qs ? `?${qs}` : ""}`, { replace: true });
    }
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
        navigateToWikiView({ kind: "page", pageId: overview.id });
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
      navigateToWikiView({ kind: "page", pageId: created.id });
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
      navigateToWikiView({ kind: "home" });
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

  useCreateIntent("upload", Boolean(activeBoardId && canManageDocuments), () => {
    setActiveTab("rag");
    navigate(ROUTES.WIKI_FILES);
    setIsUploadOpen(true);
  });
  // Keep previewTarget document synced with latest store updates (e.g. after Retry)
  const activePreviewDocument = React.useMemo(() => {
    if (!previewTarget) return null;
    return documents.find((d) => d.id === previewTarget.document.id) ?? previewTarget.document;
  }, [previewTarget, documents]);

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
    <div className="w-full overflow-x-hidden rounded-xl border border-slate-200/80 bg-white">
      <WikiHorizontalHeader
        activeTab={params.pageId ? "pages" : activeRouteTab}
        filesCount={activeBoard ? documents.length : 0}
        searchQuery={wikiSearch}
        onSearchChange={(val) => {
          setWikiSearch(val);
          if (val.trim()) setIsSearchModalOpen(true);
        }}
        onSelectTab={navigateToTab}
        onNewPage={resolvedWorkspaceId ? () => void handleCreateBlankWikiPage() : undefined}
        isCreatingPage={isCreatingWikiPage}
        workspaceName={workspace?.name}
      />

      <WikiSearchModal
        isOpen={isSearchModalOpen}
        workspaceId={resolvedWorkspaceId}
        localPages={allWikiPages}
        initialQuery={wikiSearch}
        onClose={() => setIsSearchModalOpen(false)}
        onSelectPage={(pageId, anchor) => {
          const qs = anchor ? `?anchor=${encodeURIComponent(anchor)}` : "";
          navigate(`${ROUTES.WIKI_PAGES}/${encodeURIComponent(pageId)}${qs}`);
        }}
        onSelectFile={(fileId, boardId) => {
          if (boardId && boardId !== activeBoardId) setActiveBoard(boardId);
          navigate(ROUTES.WIKI_FILES);
          void openExisting(fileId);
        }}
        onSelectCard={(boardId, cardId) => navigate(getBoardDetailRoute(boardId, cardId))}
        onAskAi={(q) => {
          const store = useAiCopilotStore.getState();
          store.clearWikiContext();
          store.setScopeMode("workspace");
          store.openDrawer(activeBoardId ?? undefined);
          void store.sendMessage(q, activeBoardId ?? undefined);
        }}
      />

      <div className="min-w-0 space-y-6 px-4 py-5 pb-12 sm:px-6">
        {treeFailed && (
          <div className="flex items-center justify-between gap-2 rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-xs text-error-700">
            <span>Could not load wiki pages.</span>
            <button
              type="button"
              className="font-medium underline"
              onClick={() => void loadWikiTree(resolvedWorkspaceId)}
            >
              Retry
            </button>
          </div>
        )}

        {/* PAGE VIEW (/knowledge/pages/:pageId) */}
        {params.pageId && activeWikiPage?.id !== params.pageId && (
          pageFailed ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center">
              <p className="text-sm text-slate-600">This page is unavailable.</p>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="mt-3"
                onClick={() => setPageRetryNonce((n) => n + 1)}
              >
                Retry
              </Button>
            </div>
          ) : (
            <p role="status" className="py-8 text-center text-sm text-slate-500">
              Loading page...
            </p>
          )
        )}

        {params.pageId && activeWikiPage?.id === params.pageId && (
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
            onFetchLatest={async () => {
              const targetWorkspaceId = resolvedWorkspaceId;
              const targetPageId = activeWikiPage.id;
              try {
                return await wikiApi.getPage(targetWorkspaceId, targetPageId);
              } catch {
                return null;
              }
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
            onOpenLinkedPage={(pageId) => navigateToWikiView({ kind: "page", pageId })}
            onRequestAiUpdate={handleRequestAiUpdate}
            onDismissStale={handleDismissStale}
            isRequestingAiUpdate={isRequestingAiUpdate}
            onAskAiFromHighlight={(snippet) =>
              useAiCopilotStore
                .getState()
                .openDrawerWithWikiContext(
                  {
                    pageId: activeWikiPage.id,
                    title: activeWikiPage.title,
                    snippet,
                    pageVersion: activeWikiPage.version,
                  },
                  activeBoardId ?? undefined
                )
            }
            highlightAnchor={urlPageId === activeWikiPage.id ? urlAnchor : null}
            highlightSnippet={
              urlPageId === activeWikiPage.id
                ? (urlHighlight ??
                    (location.state as { highlightSnippet?: string } | null)?.highlightSnippet ??
                    null)
                : null
            }
          />
        )}

        {/* HOME VIEW (/knowledge) — Executive Home, zero hero/stat cards */}
        {!params.pageId && activeRouteTab === "home" && !isWikiTreeLoading && !treeFailed && (
          <WikiHomeView
            workspacePages={workspacePages}
            boardSpaces={boardSpaces}
            pinnedIds={effectivePinnedIds}
            searchQuery={wikiSearch}
            onTogglePin={handleTogglePin}
            onOpenPage={(pageId) => navigateToWikiView({ kind: "page", pageId })}
            onOpenSpace={(boardId) => navigate(`${ROUTES.WIKI_SPACES}/${encodeURIComponent(boardId)}`)}
            onUseSuggestedStructure={handleUseSuggestedStructure}
            onCreateBlankPage={handleCreateBlankWikiPage}
            isSeeding={isSeedingWiki}
            isCreating={isCreatingWikiPage}
          />
        )}

        {/* PAGES TREE VIEW (/knowledge/pages) */}
        {!params.pageId && activeRouteTab === "pages" && (
          <WikiPagesView
            workspacePages={workspacePages}
            boardSpaces={boardSpaces}
            currentUserId={currentUserId}
            pinnedIds={effectivePinnedIds}
            searchQuery={wikiSearch}
            onTogglePin={handleTogglePin}
            onOpenPage={(pageId) => navigateToWikiView({ kind: "page", pageId })}
            onNewPage={resolvedWorkspaceId ? () => void handleCreateBlankWikiPage() : undefined}
          />
        )}

        {/* BOARD SPACES VIEW (/knowledge/spaces & /knowledge/spaces/:boardId) */}
        {!params.pageId && activeRouteTab === "spaces" && (
          urlSpaceBoardId ? (
            <section className="space-y-4">
              <button
                type="button"
                onClick={() => navigate(ROUTES.WIKI_SPACES)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                All board spaces
              </button>
              {(() => {
                const space = boardSpaces.find((s) => s.boardId === urlSpaceBoardId);
                if (!space) {
                  return (
                    <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                      Board space not found.
                    </div>
                  );
                }
                return (
                  <WikiPagesView
                    workspacePages={[]}
                    boardSpaces={[space]}
                    currentUserId={currentUserId}
                    pinnedIds={effectivePinnedIds}
                    searchQuery={wikiSearch}
                    onTogglePin={handleTogglePin}
                    onOpenPage={(pageId) => navigateToWikiView({ kind: "page", pageId })}
                  />
                );
              })()}
            </section>
          ) : (
            <section className="space-y-3">
              {boardSpaces.length === 0 ? (
                <div className="rounded-lg border border-slate-200/80 bg-slate-50 px-4 py-10 text-center text-sm text-slate-500">
                  No board spaces yet.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {boardSpaces.map((space) => (
                    <button
                      key={space.boardId}
                      type="button"
                      onClick={() =>
                        navigate(`${ROUTES.WIKI_SPACES}/${encodeURIComponent(space.boardId)}`)
                      }
                      className="flex items-center justify-between gap-3 rounded-lg border border-slate-200/80 bg-white px-4 py-4 text-left transition-colors hover:border-slate-300"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <FolderKanban
                          className="h-4 w-4 shrink-0 text-slate-400"
                          aria-hidden="true"
                        />
                        <span className="truncate text-sm font-medium text-slate-900">
                          {space.boardName}
                        </span>
                      </div>
                      <span className="shrink-0 text-xs tabular-nums text-slate-500">
                        {space.pages.length} {space.pages.length === 1 ? "page" : "pages"}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          )
        )}

        {/* INTERACTIVE KNOWLEDGE GRAPH VIEW (/knowledge/graph) */}
        {!params.pageId && activeRouteTab === "graph" && (
          graphFailed ? (
            <div
              role="alert"
              className="flex items-center justify-between gap-2 rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-xs text-error-700"
            >
              <span>Could not load knowledge graph.</span>
              <button
                type="button"
                className="font-medium underline"
                onClick={() => setGraphRetryNonce((n) => n + 1)}
              >
                Retry
              </button>
            </div>
          ) : (
            <WikiGraphView
              nodes={graphData?.nodes ?? []}
              edges={graphData?.edges ?? []}
              onOpenWikiPage={(pageId) => navigateToWikiView({ kind: "page", pageId })}
              onOpenBoardCard={(boardId, cardId) => navigate(getBoardDetailRoute(boardId, cardId))}
              onOpenDocuments={() => navigateToTab("files")}
            />
          )
        )}

        {/* TRASH VIEW (/knowledge/trash) */}
        {!params.pageId && activeRouteTab === "trash" && (
          <section className="space-y-4">
            <div className="flex items-center gap-2">
              <Trash2 className="h-4 w-4 text-slate-500" aria-hidden="true" />
              <h2 className="text-sm font-medium text-slate-900">Trash</h2>
            </div>
            {trashFailed ? (
              <div
                role="alert"
                className="flex items-center justify-between gap-2 rounded-lg border border-error-200 bg-error-50 px-3.5 py-2.5 text-xs text-error-700"
              >
                <span>Could not load trash pages.</span>
                <button
                  type="button"
                  className="font-medium underline"
                  onClick={() => setTrashRetryNonce((n) => n + 1)}
                >
                  Retry
                </button>
              </div>
            ) : trashPages.length === 0 ? (
              <p className="rounded-lg border border-slate-200/80 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
                Trash is empty.
              </p>
            ) : (
              <ul className="divide-y divide-slate-100 rounded-lg border border-slate-200/80">
                {trashPages.map((page) => (
                  <li
                    key={page.id}
                    className="flex flex-wrap items-center justify-between gap-3 px-4 py-3"
                  >
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium text-slate-900">
                        {page.title}
                      </div>
                      <div className="text-xs text-slate-400">{page.slug}</div>
                    </div>
                    {canWritePage(page) && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => void handleRestoreWikiPage(page.id)}
                        className="h-8 gap-1.5 rounded-md text-xs"
                      >
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                        Restore
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}

        {/* ZERO-SCROLL FILES TAB (/knowledge/files) */}
        {!params.pageId && activeRouteTab === "files" && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 text-slate-500" aria-hidden="true" />
                <h2 className="text-sm font-medium text-slate-900">Files</h2>
                <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-600">
                  {documents.length}
                </span>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {activeBoards.length > 0 && (
                  <select
                    aria-label="Filter files by board"
                    value={activeBoardId ?? ""}
                    onChange={(e) => {
                      if (e.target.value) setActiveBoard(e.target.value);
                    }}
                    className="h-8 rounded-md border border-slate-200 bg-white px-2.5 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none"
                  >
                    {activeBoards.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name || b.title}
                      </option>
                    ))}
                  </select>
                )}

                {canManageDocuments && activeBoardId && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => setIsUploadOpen(true)}
                    className="h-8 gap-1.5 rounded-md bg-[#2563EB] px-3 text-xs font-medium text-white shadow-none hover:bg-blue-700"
                  >
                    <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Upload</span>
                  </Button>
                )}
              </div>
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
          navigateToWikiView({ kind: "page", pageId });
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
