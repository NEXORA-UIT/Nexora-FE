import * as React from "react";
import { useNavigate, useParams, Link, useSearchParams, useLocation } from "react-router-dom";
import { ArrowLeft, AlertCircle, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { ROUTES } from "@/constants/routes";
import { useBoardDetail, useGitHubCardActivity } from "@/hooks";
import {
  ArchivedListsModal,
  BoardDetailHeader,
  BoardDetailToolbar,
  BoardListView,
  BoardRealtimeStatus,
  BoardMembersDialog,
  BulkCardActionBar,
  GitHubConfigModal,
  KanbanBoard,
  KanbanColumnSkeleton,
  CardDetailDrawer,
  BoardCalendar,
  BoardPlanningView,
} from "@/components/kanban";
import type { BulkActionCommand } from "@/components/kanban/BulkCardActionBar";
import { BoardPlaybookModal } from "@/components/kanban/BoardPlaybookModal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";

import { Button } from "@/components/ui/button";
import { boardApi } from "@/apis/board.api";
import { cardApi } from "@/apis/card.api";
import { listApi } from "@/apis/list.api";
import { useBulkCardSelection } from "@/hooks/board/useBulkCardSelection";
import { EditBoardModal } from "@/components/boards";
import { AiCopilotDrawer } from "@/components/ai-copilot";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { canUserManageDependencies } from "@/utils";
import { getUserFacingApiError } from "@/utils/api-error-message";
import { getBoardMediaErrorMessage } from "@/utils/board-media";
import { computeMovedListPosition } from "./list-position";
import {
  isWorkspaceArchived,
  isWorkspaceFrozen,
  assertWorkspaceIsOperable,
} from "@/utils/workspace";
import { useWorkspaceOwnership } from "@/hooks/useWorkspaceOwnership";
import { useGSAP, gsap, MOTION_TIMING, isReducedMotion } from "@/lib/motion";
import {
  resolveBoardBackgroundPreset,
  type BoardBackgroundPreset,
} from "@/components/kanban/board-background";

export const BoardDetailPage: React.FC = () => {
  const { boardId } = useParams<{ boardId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const { fetchGitActivity } = useGitHubCardActivity();
  const boardContainerRef = React.useRef<HTMLDivElement>(null);
  const { toggleDrawer: toggleAiCopilot } = useAiCopilotStore();
  const [searchParams, setSearchParams] = useSearchParams();
  const cardIdFromUrl = searchParams.get("cardId");

  const {
    board,
    filteredLists,
    isLoading,
    error,
    reload,
    realtimeConnected,
    realtime,
    refreshError,
    boardRefreshVersion,
    dependenciesSync,
    searchQuery,
    setSearchQuery,
    cardFilters,
    setCardFilters,
    activeView,
    setActiveView,
    selectedCardId,
    selectedCard,
    handleSelectCard,
    handleCloseCardDetail,
    handleAddCard,
    handleAddColumn,
    handleCommitMoveCard,
    handleStatusChange,
    handleUpdateCard,
    handleDeleteCard,
    handleAddChecklistItem,
    handleToggleChecklistItem,
    handleDeleteChecklistItem,
    isTasksLoading,
    tasksError,
    handleRetryTasks,
    isAssignmentsLoading,
    assignmentsError,
    handleRetryAssignments,
    handleAssignMember,
    handleUnassignMember,
    isLabelsLoading,
    labelsError,
    handleRetryLabels,
    handleAttachCardLabel,
    handleDetachCardLabel,
    handleCreateBoardLabel,
    isCommentsLoading,
    commentsError,
    handleRetryComments,
    handleAddComment,
    handleUpdateComment,
    handleDeleteComment,
    isAttachmentsLoading,
    attachmentsError,
    isUploadingAttachment,
    handleRetryAttachments,
    handleUploadAttachment,
    handleDeleteAttachment,
    handleDownloadAttachment,
    fetchCardActivities,
    allBoardCards,
    isDependenciesLoading,
    dependenciesError,
    handleRetryDependencies,
    handleAddDependency,
    handleDeleteDependency,
    handleUpdateBoard,
    handleUploadBoardCover,
    handleDeleteBoardCover,
    handleUploadBoardBackground,
    handleDeleteBoardBackground,
  } = useBoardDetail(boardId);

  // Auto-open card detail if cardId is provided in URL
  React.useEffect(() => {
    if (cardIdFromUrl) {
      handleSelectCard(cardIdFromUrl);
    }
  }, [cardIdFromUrl, handleSelectCard]);

  const handleCloseDetailAndUrl = React.useCallback(() => {
    handleCloseCardDetail();
    if (searchParams.has("cardId")) {
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete("cardId");
      setSearchParams(nextParams, { replace: true });
    }
  }, [handleCloseCardDetail, searchParams, setSearchParams]);

  const currentUser = useAuthStore((state) => state.user);
  const { isWorkspaceOwner, verifiedOwnerContext } = useWorkspaceOwnership(
    board?.workspaceId,
    currentUser?.id
  );
  const isOwnerContextVerified = Boolean(
    board?.workspaceId &&
    currentUser?.id &&
    verifiedOwnerContext?.workspaceId === board.workspaceId &&
    verifiedOwnerContext?.userId === currentUser.id
  );
  const workspace = useWorkspaceStore((state) =>
    state.workspaces.find((w) => w.id === board?.workspaceId)
  );
  const backgroundPreset = resolveBoardBackgroundPreset(board?.backgroundPreset);
  const [isUpdatingBackground, setIsUpdatingBackground] = React.useState(false);
  useGSAP(
    () => {
      if (isReducedMotion() || !board) return;
      gsap.fromTo(
        boardContainerRef.current,
        { opacity: 0, y: 8 },
        {
          opacity: 1,
          y: 0,
          duration: 0.25,
          ease: MOTION_TIMING.easeEnter,
          clearProps: "transform,opacity",
        }
      );
    },
    { scope: boardContainerRef, dependencies: [board?.id] }
  );

  const [isMembersDialogOpen, setIsMembersDialogOpen] = React.useState(false);
  const [isGitHubConfigOpen, setIsGitHubConfigOpen] = React.useState(false);
  const [isPlaybookOpen, setIsPlaybookOpen] = React.useState(false);
  const [isEditBoardModalOpen, setIsEditBoardModalOpen] = React.useState(false);
  const [isArchivedListsOpen, setIsArchivedListsOpen] = React.useState(false);
  const [confirmBoardAction, setConfirmBoardAction] = React.useState<
    "archive" | "restore" | "leave" | null
  >(null);
  const [isConfirmingBoardAction, setIsConfirmingBoardAction] = React.useState(false);

  const currentUserRole = React.useMemo(() => {
    if (!board || !currentUser) return undefined;
    const member = (board.members || []).find((m) => m.id === currentUser.id);
    return member?.role;
  }, [board, currentUser]);

  // Match backend requireBoardWriteAccessInTransaction strictly by verified user ID (never fullName)
  const canManageDependencies = React.useMemo(() => {
    if (!board || !currentUser) return false;
    if (isWorkspaceOwner) return true;
    return canUserManageDependencies(currentUserRole);
  }, [board, currentUser, currentUserRole, isWorkspaceOwner]);

  const canManageBoard = Boolean(isWorkspaceOwner || currentUserRole === "PM");

  // Auto-open GitHub config modal after completing GitHub OAuth connect_repo flow
  React.useEffect(() => {
    if (!board || (!canManageBoard && !isOwnerContextVerified)) return;
    const state = location.state as
      | { githubConnected?: boolean; providerUsername?: string }
      | null;
    if (state?.githubConnected) {
      if (canManageBoard) {
        setIsGitHubConfigOpen(true);
        const handle = state.providerUsername ? ` (@${state.providerUsername})` : "";
        toast.success(`GitHub account${handle} connected. You can now attach repositories.`);
      }
      navigate(`${location.pathname}${location.search}`, { replace: true, state: null });
    }
  }, [
    board,
    canManageBoard,
    isOwnerContextVerified,
    location.pathname,
    location.search,
    location.state,
    navigate,
  ]);
  const isBoardArchived = board?.status === "ARCHIVED";
  const isWorkspaceArchivedVal = isWorkspaceArchived(workspace);
  const isWorkspaceFrozenVal = isWorkspaceFrozen(workspace);
  const isWorkspaceContextUnavailable = Boolean(board?.workspaceId && !workspace);

  const canBulkManage = Boolean(
    board &&
      board.status === "ACTIVE" &&
      !isWorkspaceArchivedVal &&
      !isWorkspaceFrozenVal &&
      !isWorkspaceContextUnavailable &&
      currentUser &&
      (isWorkspaceOwner || currentUserRole === "PM" || currentUserRole === "MEMBER")
  );
  const [submittingBoardId, setSubmittingBoardId] = React.useState<string | null>(null);
  const boardIdRef = React.useRef<string | undefined>(board?.id);
  const bulkInFlightRef = React.useRef(false);
  const bulkRequestSeqRef = React.useRef(0);
  boardIdRef.current = board?.id;
  const isBulkSubmitting = Boolean(board?.id && submittingBoardId === board.id);
  React.useEffect(() => {
    bulkRequestSeqRef.current += 1;
    bulkInFlightRef.current = false;
    setSubmittingBoardId(null);
  }, [board?.id]);
  const bulkSelection = useBulkCardSelection({
    boardId: board?.id,
    lists: filteredLists,
    enabled: canBulkManage && (activeView === "board" || activeView === "list"),
    isSubmitting: isBulkSubmitting,
  });
  const unassignableMembers = React.useMemo(() => {
    if (!board || bulkSelection.selectedIds.size === 0) return [];
    const byId = new Map<string, (typeof board.members)[number]>();
    const memberMap = new Map(board.members.map((m) => [m.id, m]));
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (!bulkSelection.selectedIds.has(card.id)) continue;
        for (const assignee of card.assignees) {
          if (!byId.has(assignee.id)) {
            byId.set(
              assignee.id,
              memberMap.get(assignee.id) ?? {
                id: assignee.id,
                name: assignee.name,
                initials: assignee.initials,
                role: "MEMBER",
              }
            );
          }
        }
      }
    }
    return Array.from(byId.values());
  }, [board, bulkSelection.selectedIds]);

  const handleBulkAction = async (command: BulkActionCommand) => {
    if (!board || !canBulkManage || bulkSelection.selectedIds.size === 0) return;
    if (bulkInFlightRef.current) return;
    const requestBoardId = board.id;
    const requestSeq = ++bulkRequestSeqRef.current;
    const isCurrentBulkRequest = () =>
      bulkRequestSeqRef.current === requestSeq && boardIdRef.current === requestBoardId;
    const items: Array<{ cardId: string; updatedAt: string }> = [];
    for (const list of board.lists) {
      for (const card of list.cards) {
        if (card.status === "ACTIVE" && bulkSelection.selectedIds.has(card.id)) {
          items.push({ cardId: card.id, updatedAt: card.updatedAt });
        }
      }
    }
    if (items.length === 0) return;
    const submittedIds = items.map((item) => item.cardId);
    bulkInFlightRef.current = true;
    setSubmittingBoardId(requestBoardId);
    try {
      const res = await cardApi.bulkUpdateCards(requestBoardId, { ...command, items });
      if (!isCurrentBulkRequest()) return;
      const changedCount = res.succeeded.filter((s) => !s.skipped).length;
      const skippedCount = res.succeeded.filter((s) => s.skipped).length;
      const failedCount = res.failed.length;
      if (changedCount > 0 || failedCount > 0) await reload();
      if (!isCurrentBulkRequest()) return;
      if (failedCount > 0) {
        const parts: string[] = [];
        if (changedCount > 0) parts.push(`${changedCount} updated`);
        if (skippedCount > 0) parts.push(`${skippedCount} unchanged`);
        parts.push(`${failedCount} failed`);
        toast.warning(`${parts.join(", ")}. ${res.failed[0]?.message ?? ""}`.trim());
      } else if (changedCount > 0 && skippedCount > 0) {
        toast.success(`Updated ${changedCount} card(s), ${skippedCount} unchanged.`);
      } else if (changedCount > 0) {
        toast.success(`Updated ${changedCount} card(s).`);
      } else {
        toast.info(`No changes needed (${skippedCount} unchanged).`);
      }
      bulkSelection.reconcileSubmitted(
        submittedIds,
        res.failed.map((f) => f.cardId)
      );
    } catch (cause) {
      if (!isCurrentBulkRequest()) return;
      toast.error(getUserFacingApiError(cause, "Could not complete bulk action."));
    } finally {
      if (isCurrentBulkRequest()) {
        bulkInFlightRef.current = false;
        setSubmittingBoardId(null);
      }
    }
  };

  const isEditDisabled =
    isBoardArchived ||
    isWorkspaceArchivedVal ||
    isWorkspaceFrozenVal ||
    isWorkspaceContextUnavailable;
  const editDisabledReason = React.useMemo(() => {
    if (isBoardArchived) return "Cannot edit an archived board.";
    if (isWorkspaceArchivedVal) return "Cannot modify boards in an archived workspace.";
    if (isWorkspaceFrozenVal) return "This workspace is frozen and cannot be modified.";
    if (isWorkspaceContextUnavailable)
      return "Workspace status is unavailable. Refresh and try again.";
    return undefined;
  }, [
    isBoardArchived,
    isWorkspaceArchivedVal,
    isWorkspaceFrozenVal,
    isWorkspaceContextUnavailable,
  ]);

  const handleEditBoardClick = () => {
    if (!canManageBoard) {
      toast.error("You do not have permission to edit board details.");
      return;
    }
    if (isBoardArchived) {
      toast.error("Cannot edit an archived board.");
      return;
    }
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) {
      return;
    }
    setIsEditBoardModalOpen(true);
  };

  const handleSubmitEditBoard = async (data: { name: string; description: string | null }) => {
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) {
      throw new Error(
        isWorkspaceArchivedVal
          ? "Cannot modify boards in an archived workspace."
          : "This workspace is frozen and cannot be modified."
      );
    }
    await handleUpdateBoard({
      name: data.name,
      description: data.description,
    });
    toast.success("Board updated successfully.");
  };

  const handleBackgroundChange = async (preset: BoardBackgroundPreset) => {
    if (!board || !canManageBoard || isEditDisabled || isUpdatingBackground) return;
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) return;
    setIsUpdatingBackground(true);
    try {
      await handleUpdateBoard({
        backgroundPreset: preset,
        ...(board.backgroundUrl ? { backgroundUrl: null } : {}),
      });
      toast.success("Board background updated.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to update board background."));
    } finally {
      setIsUpdatingBackground(false);
    }
  };

  const handleUploadBackgroundFile = async (file: File) => {
    if (!board || !canManageBoard || isEditDisabled || isUpdatingBackground) return;
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) return;
    setIsUpdatingBackground(true);
    try {
      await handleUploadBoardBackground(file);
      toast.success("Background image uploaded.");
    } catch (err) {
      toast.error(getBoardMediaErrorMessage(err, "Failed to upload background image."));
    } finally {
      setIsUpdatingBackground(false);
    }
  };

  const handleDeleteBackgroundImage = async () => {
    if (!board || !canManageBoard || isEditDisabled || isUpdatingBackground || !board.backgroundUrl) {
      return;
    }
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) return;
    setIsUpdatingBackground(true);
    try {
      await handleDeleteBoardBackground();
      toast.success("Background image removed.");
    } catch (err) {
      toast.error(getBoardMediaErrorMessage(err, "Failed to remove background image."));
    } finally {
      setIsUpdatingBackground(false);
    }
  };

  const handleUploadCoverFile = async (file: File): Promise<string | null> => {
    if (!board || !canManageBoard || isEditDisabled) {
      throw new Error("You do not have permission to edit the board cover.");
    }
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) {
      throw new Error(
        isWorkspaceArchivedVal
          ? "Cannot modify boards in an archived workspace."
          : "This workspace is frozen and cannot be modified."
      );
    }
    return handleUploadBoardCover(file);
  };

  const handleDeleteCoverImage = async (): Promise<void> => {
    if (!board || !canManageBoard || isEditDisabled) {
      throw new Error("You do not have permission to edit the board cover.");
    }
    if (!workspace || !assertWorkspaceIsOperable(workspace, "modify")) {
      throw new Error(
        isWorkspaceArchivedVal
          ? "Cannot modify boards in an archived workspace."
          : "This workspace is frozen and cannot be modified."
      );
    }
    await handleDeleteBoardCover();
  };

  const handleArchiveOrRestoreBoard = () => {
    if (!board || !canManageBoard || !workspace || !assertWorkspaceIsOperable(workspace)) return;
    setConfirmBoardAction(board.status === "ARCHIVED" ? "restore" : "archive");
  };

  const handleLeaveBoard = () => {
    if (
      !board ||
      isWorkspaceOwner ||
      currentUserRole !== "MEMBER" ||
      !workspace ||
      !assertWorkspaceIsOperable(workspace)
    ) {
      return;
    }
    setConfirmBoardAction("leave");
  };

  const handleConfirmBoardAction = async () => {
    if (!board || !confirmBoardAction) return;
    setIsConfirmingBoardAction(true);
    try {
      if (confirmBoardAction === "restore") {
        await boardApi.restoreBoard(board.id);
        await reload();
        toast.success("Board restored.");
      } else if (confirmBoardAction === "archive") {
        await boardApi.archiveBoard(board.id);
        toast.success("Board archived.");
        navigate(ROUTES.BOARDS);
      } else if (confirmBoardAction === "leave") {
        await boardApi.leaveBoard(board.id);
        toast.success(`You left "${board.name}".`);
        navigate(ROUTES.BOARDS);
      }
    } catch (cause) {
      toast.error(
        cause instanceof Error ? cause.message : `Could not ${confirmBoardAction} the Board.`
      );
    } finally {
      setIsConfirmingBoardAction(false);
    }
  };

  const leaveBoardDisabledReason = !isOwnerContextVerified
    ? undefined
    : isWorkspaceOwner
      ? "Workspace Owners have access to every Board."
      : currentUserRole === "PM"
        ? "Assign another PM before leaving this Board."
        : isWorkspaceArchivedVal
          ? "Cannot leave a Board in an archived Workspace."
          : isWorkspaceFrozenVal
            ? "This workspace is frozen and membership changes are disabled."
            : isWorkspaceContextUnavailable
              ? "Workspace status is unavailable. Refresh and try again."
              : board?.status === "ARCHIVED"
                ? "Archived Boards cannot be left."
                : undefined;

  const handleFilterClick = () => {
    // Filter state is managed inline inside the board toolbar.
  };

  const handleArchivedListsClick = () => {
    setIsArchivedListsOpen(true);
  };

  const handleUpdateList = async (
    listId: string,
    payload: { name?: string; category?: import("@/types").ListCategory }
  ) => {
    try {
      await listApi.updateList(listId, payload);
      await reload();
      toast.success("Column updated.");
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not update the column."));
      throw cause;
    }
  };

  const handleMoveList = async (listId: string, direction: "left" | "right") => {
    const activeLists = [...(board?.lists ?? [])].sort((a, b) => a.position - b.position);
    const currentIndex = activeLists.findIndex((item) => item.id === listId);
    if (currentIndex < 0) return;
    const targetIndex = direction === "left" ? currentIndex - 1 : currentIndex + 1;
    if (targetIndex < 0 || targetIndex >= activeLists.length) return;
    const newPosition = computeMovedListPosition(activeLists, listId, targetIndex);
    if (newPosition === null) return;
    try {
      await listApi.reorderList(listId, { position: newPosition });
      await reload();
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not reorder the column."));
    }
  };

  const handleArchiveList = async (
    listId: string,
    payload?: { moveCardsToListId?: string; archiveCards?: boolean }
  ) => {
    try {
      await listApi.archiveList(listId, payload);
      await reload();
      toast.success("Column archived.");
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not archive the column."));
      throw cause;
    }
  };

  return (
    <div className="flex h-full flex-col space-y-6">
      {/* 1. Loading State */}
      {isLoading && !board && (
        <div className="space-y-6">
          <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
          <div className="h-10 animate-pulse rounded-xl bg-neutral-100" />
          <KanbanColumnSkeleton count={3} />
        </div>
      )}

      {/* 2. Error State */}
      {error && !board && (
        <div className="mx-auto my-12 max-w-lg rounded-2xl border border-red-200 bg-red-50/50 p-8 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
            <AlertCircle className="h-6 w-6" />
          </div>
          <h2 className="text-base font-bold text-neutral-900">Failed to Load Board</h2>
          <p className="mb-6 mt-1 text-xs text-neutral-600">{error}</p>
          <div className="flex items-center justify-center gap-3">
            <Button variant="outline" size="sm" onClick={() => void reload()} className="gap-1.5">
              <RefreshCw className="h-3.5 w-3.5" />
              <span>Retry</span>
            </Button>
            <Button asChild size="sm" className="gap-1.5">
              <Link to={ROUTES.BOARDS}>
                <ArrowLeft className="h-3.5 w-3.5" />
                <span>Back to Boards</span>
              </Link>
            </Button>
          </div>
        </div>
      )}

      {/* 3. Board Loaded Successfully */}
      {board && (
        <>
          <div ref={boardContainerRef} className="flex min-h-0 flex-1 flex-col">
            {/* Header */}
            <BoardDetailHeader
              board={board}
              workspaceName={workspace?.name || "Workspace"}
              canManageBoard={canManageBoard}
              canLeaveBoard={
                isOwnerContextVerified &&
                currentUserRole === "MEMBER" &&
                !isWorkspaceOwner &&
                Boolean(workspace) &&
                !isWorkspaceArchivedVal &&
                !isWorkspaceFrozenVal &&
                board.status === "ACTIVE"
              }
              leaveBoardDisabledReason={leaveBoardDisabledReason}
              onManageMembers={() => setIsMembersDialogOpen(true)}
              onOpenGitHubConfig={() => setIsGitHubConfigOpen(true)}
              onOpenPlaybook={() => setIsPlaybookOpen(true)}
              onEditBoard={handleEditBoardClick}
              onArchiveBoard={() => void handleArchiveOrRestoreBoard()}
              onLeaveBoard={() => void handleLeaveBoard()}
              isEditDisabled={isEditDisabled}
              editDisabledReason={editDisabledReason}
            />
            <BoardRealtimeStatus
              status={realtime.status}
              isJoined={realtimeConnected}
              refreshError={refreshError}
            />

            {/* Toolbar */}
            <BoardDetailToolbar
              activeView={activeView}
              onViewChange={setActiveView}
              backgroundPreset={backgroundPreset}
              backgroundUrl={board.backgroundUrl}
              onBackgroundChange={(preset) => {
                void handleBackgroundChange(preset);
              }}
              onUploadBackground={handleUploadBackgroundFile}
              onDeleteBackground={handleDeleteBackgroundImage}
              onBackgroundValidationError={(message) => toast.error(message)}
              canManageBackground={canManageBoard && !isEditDisabled}
              backgroundDisabledReason={
                !canManageBoard
                  ? "Only the workspace owner or board PM can change the background."
                  : editDisabledReason
              }
              isUpdatingBackground={isUpdatingBackground}
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              filters={cardFilters}
              onFiltersChange={setCardFilters}
              members={board.members}
              labels={board.labels}
              archivedListsCount={board.archivedListsCount}
              onArchivedListsClick={handleArchivedListsClick}
              onFilterClick={handleFilterClick}
              onToggleAiCopilot={() => toggleAiCopilot(board.id)}
              canBulkSelect={canBulkManage}
              isSelectionMode={bulkSelection.isSelectionMode}
              onToggleSelectionMode={() => {
                if (bulkSelection.isSelectionMode) bulkSelection.clearSelection();
                else bulkSelection.enterSelectionMode();
              }}
            />

            {/* Canvas Views */}
            {activeView === "list" ? (
              <div className="min-h-0 flex-1">
                <BoardListView
                  boardId={board.id}
                  lists={filteredLists}
                  onCardClick={handleSelectCard}
                  selectedIds={bulkSelection.selectedIds}
                  onSelect={canBulkManage && !isEditDisabled ? bulkSelection.setSelectedIds : undefined}
                  isSubmitting={isBulkSubmitting}
                />
              </div>
            ) : activeView === "calendar" ? (
              <div className="min-h-0 flex-1">
                <BoardCalendar
                  lists={filteredLists}
                  onCardClick={handleSelectCard}
                  onScheduleCard={
                    !isEditDisabled
                      ? async (cardId, dates) => {
                          const target = allBoardCards.find((candidate) => candidate.id === cardId);
                          if (!target) {
                            toast.error("Card could not be found. Please refresh and try again.");
                            return false;
                          }
                          await handleUpdateCard(cardId, {
                            ...dates,
                            updatedAt: target.updatedAt,
                          });
                          return true;
                        }
                      : undefined
                  }
                />
              </div>
            ) : activeView === "planning" ? (
              <div className="min-h-0 flex-1">
                <BoardPlanningView
                  boardId={board.id}
                  lists={filteredLists}
                  allLists={board.lists}
                  refreshKey={boardRefreshVersion}
                  externalDependencySync={dependenciesSync}
                  hasActiveFilter={Boolean(
                    searchQuery.trim() ||
                      Object.values(cardFilters).some((value) =>
                        Array.isArray(value) ? value.length > 0 : value !== "ALL"
                      )
                  )}
                  canManageDependencies={canManageDependencies && !isEditDisabled}
                  onCardClick={handleSelectCard}
                  onAddDependency={handleAddDependency}
                  onDeleteDependency={handleDeleteDependency}
                />
              </div>
            ) : (
              <div className="min-h-0 flex-1">
                <KanbanBoard
                  key={board.id}
                  lists={filteredLists}
                  confirmedLists={board.lists}
                  refreshVersion={boardRefreshVersion}
                  onCheckMove={reload}
                  backgroundPreset={backgroundPreset}
                  backgroundUrl={board.backgroundUrl}
                  onCommitMoveCard={handleCommitMoveCard}
                  onAddCard={handleAddCard}
                  onAddColumn={handleAddColumn}
                  onCardClick={handleSelectCard}
                  onUpdateList={canManageBoard && board.status === "ACTIVE" ? handleUpdateList : undefined}
                  onMoveList={canManageBoard && board.status === "ACTIVE" ? handleMoveList : undefined}
                  onArchiveList={canManageBoard && board.status === "ACTIVE" ? handleArchiveList : undefined}
                  isSelectionMode={bulkSelection.isSelectionMode}
                  selectedCardIds={bulkSelection.selectedIds}
                  onToggleCard={canBulkManage ? bulkSelection.toggleCard : undefined}
                />
              </div>
            )}
          </div>

          {/* Card Detail Side Panel Drawer */}
          <CardDetailDrawer
            card={selectedCard}
            isOpen={Boolean(selectedCardId && selectedCard)}
            onClose={handleCloseDetailAndUrl}
            operations={{
              onUpdate: async (payload) => {
                if (!selectedCard) return;
                await handleUpdateCard(selectedCard.id, payload);
              },
              onDelete: handleDeleteCard,
            }}
            metadata={{
              lists: board.lists,
              members: board.members,
              boardLabels: board.labels,
              onStatusChange: handleStatusChange,
              onAssignMember: handleAssignMember,
              onUnassignMember: handleUnassignMember,
              isLoadingAssignments: isAssignmentsLoading,
              assignmentsError,
              onRetryAssignments: handleRetryAssignments,
              onAttachLabel: handleAttachCardLabel,
              onDetachLabel: handleDetachCardLabel,
              onCreateBoardLabel: handleCreateBoardLabel,
              isLoadingLabels: isLabelsLoading,
              labelsError,
              onRetryLabels: handleRetryLabels,
            }}
            checklist={{
              onAddItem: handleAddChecklistItem,
              onToggleItem: handleToggleChecklistItem,
              onDeleteItem: handleDeleteChecklistItem,
              isLoading: isTasksLoading,
              error: tasksError,
              onRetry: handleRetryTasks,
            }}
            dependencies={{
              boardCards: allBoardCards,
              canManage:
                canManageDependencies &&
                !isBoardArchived &&
                !isWorkspaceArchivedVal &&
                !isWorkspaceFrozenVal,
              isLoading: isDependenciesLoading,
              error: dependenciesError,
              onRetry: handleRetryDependencies,
              onAddDependency: handleAddDependency,
              onDeleteDependency: handleDeleteDependency,
            }}
            attachments={{
              onUploadAttachment: handleUploadAttachment,
              onDeleteAttachment: handleDeleteAttachment,
              onDownloadAttachment: handleDownloadAttachment,
              isLoadingAttachments: isAttachmentsLoading,
              attachmentsError,
              onRetryAttachments: handleRetryAttachments,
              isUploadingAttachment,
              currentUserId: currentUser?.id,
              currentUserRole,
              isWorkspaceOwner,
            }}
            activity={{
              onAddComment: handleAddComment,
              onUpdateComment: handleUpdateComment,
              onDeleteComment: handleDeleteComment,
              onFetchActivities: fetchCardActivities,
              isLoadingComments: isCommentsLoading,
              commentsError,
              onRetryComments: handleRetryComments,
              currentUserId: currentUser?.id,
              onFetchGitActivity: fetchGitActivity,
            }}
          />

          {/* Board Members Management Dialog */}
          {isMembersDialogOpen && (
            <BoardMembersDialog
              board={board}
              isOpen={isMembersDialogOpen}
              isWorkspaceOwner={isWorkspaceOwner}
              currentUserId={currentUser?.id}
              workspaceTeamType={workspace?.teamType}
              onClose={() => setIsMembersDialogOpen(false)}
              onMembersChange={() => void reload()}
            />
          )}

          {/* GitHub Multi-Repo Configuration Modal */}
          {isGitHubConfigOpen && (
            <GitHubConfigModal
              board={board}
              isOpen={isGitHubConfigOpen}
              onClose={() => setIsGitHubConfigOpen(false)}
            />
          )}

          {/* Playbook & SRS AI Planner Modal */}
          {isPlaybookOpen && (
            <BoardPlaybookModal
              boardId={board.id}
              boardName={board.name}
              isOpen={isPlaybookOpen}
              canManageBoard={canManageBoard}
              onClose={() => setIsPlaybookOpen(false)}
              onBoardUpdated={() => {
                void reload();
              }}
            />
          )}

          {/* Edit Board Modal */}
          {board && (
            <EditBoardModal
              isOpen={isEditBoardModalOpen}
              onClose={() => setIsEditBoardModalOpen(false)}
              onSubmit={handleSubmitEditBoard}
              initialName={board.name}
              initialDescription={board.description}
              initialCoverColor={board.coverColor}
              initialCoverUrl={board.coverUrl}
              onUploadCover={handleUploadCoverFile}
              onDeleteCover={handleDeleteCoverImage}
              isCoverDisabled={!canManageBoard || isEditDisabled}
              coverDisabledReason={
                !canManageBoard
                  ? "Only the workspace owner or board PM can edit the board cover."
                  : editDisabledReason
              }
            />
          )}

          {/* AI Copilot Drawer */}
          {board && (
            <AiCopilotDrawer
              boardId={board.id}
              boardTitle={board.name}
              onSelectCard={handleSelectCard}
            />
          )}

          {/* Floating Bulk Card Action Bar */}
          {canBulkManage && (activeView === "board" || activeView === "list") && (
            <BulkCardActionBar
              selectedCount={bulkSelection.selectedCount}
              lists={board.lists}
              members={board.members}
              unassignableMembers={unassignableMembers}
              isSubmitting={isBulkSubmitting}
              onExecute={handleBulkAction}
              onCancel={bulkSelection.clearSelection}
            />
          )}

          {/* Archived Lists Modal */}
          {board && (
            <ArchivedListsModal
              boardId={board.id}
              open={isArchivedListsOpen}
              onOpenChange={setIsArchivedListsOpen}
              onRestored={reload}
            />
          )}

          {/* Board Action Confirmation Dialog */}
          {board && (
            <ConfirmDialog
              open={confirmBoardAction !== null}
              onOpenChange={(open) => {
                if (!open) setConfirmBoardAction(null);
              }}
              title={
                confirmBoardAction === "leave"
                  ? `Leave "${board.name}"?`
                  : confirmBoardAction === "restore"
                    ? `Restore "${board.name}"?`
                    : `Archive "${board.name}"?`
              }
              description={
                confirmBoardAction === "leave"
                  ? "Your assignments on this Board will be removed."
                  : confirmBoardAction === "restore"
                    ? "This Board will become active again for workspace members."
                    : "This Board will be archived and hidden from active boards."
              }
              confirmLabel={
                confirmBoardAction === "leave"
                  ? "Leave"
                  : confirmBoardAction === "restore"
                    ? "Restore"
                    : "Archive"
              }
              variant={confirmBoardAction === "restore" ? "default" : "destructive"}
              isLoading={isConfirmingBoardAction}
              onConfirm={handleConfirmBoardAction}
            />
          )}
        </>
      )}
    </div>
  );
};
