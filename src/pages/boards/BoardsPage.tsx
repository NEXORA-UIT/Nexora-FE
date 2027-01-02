import { useCreateIntent } from "@/hooks/useCreateIntent";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { FolderArchive, FolderPlus, Plus } from "lucide-react";
import { toast } from "sonner";
import {
  WorkspaceHeader,
  WorkspaceTabs,
  CreateWorkspaceModal,
  WorkspaceMembersPanel,
} from "@/components/workspace";
import { WorkspaceOverviewPanel } from "@/components/workspace/WorkspaceOverviewPanel";
import { WorkspaceSettingsPanel } from "@/components/workspace/WorkspaceSettingsPanel";
import {
  BoardToolbar,
  BoardCard,
  BoardCardSkeleton,
  ArchivedBoardCard,
  BoardEmptyState,
  CreateBoardModal,
  ConfirmDeleteBoardDialog,
} from "@/components/boards";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useWorkspaceBoards } from "@/hooks";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { useAuthStore } from "@/stores/auth.store";
import { ApiError } from "@/apis/client";
import { getBoardDetailRoute } from "@/constants/routes";
import { getUserFacingApiError } from "@/utils/api-error-message";
import { useWorkspaceOwnership } from "@/hooks/useWorkspaceOwnership";
import type { WorkspaceTabId } from "@/types";

export const BoardsPage: React.FC = () => {
  const navigate = useNavigate();
  const [activeTab, setActiveTab] = React.useState<WorkspaceTabId>("overview");
  const [isCreateWorkspaceOpen, setIsCreateWorkspaceOpen] = React.useState(false);
  const [isLeaveWorkspaceConfirmOpen, setIsLeaveWorkspaceConfirmOpen] = React.useState(false);
  const [isLeavingWorkspace, setIsLeavingWorkspace] = React.useState(false);

  const {
    isInitialized,
    isLoading: isStoreLoading,
    fetchWorkspaces,
    archiveWorkspace,
    unarchiveWorkspace,
    leaveWorkspace,
  } = useWorkspaceStore();

  React.useEffect(() => {
    if (!isInitialized) {
      void fetchWorkspaces();
    }
  }, [isInitialized, fetchWorkspaces]);

  const {
    workspace,
    boards,
    isLoading: isBoardsLoading,
    error,
    reload,
    searchQuery,
    setSearchQuery,
    filterTab,
    setFilterTab,
    sortBy,
    setSortBy,
    filteredActiveBoards,
    filteredArchivedBoards,
    counts,
    totalActiveBoards,
    isCreateOpen,
    setIsCreateOpen,
    isSubmitting,
    deleteTargetBoard,
    setDeleteTargetBoard,
    isDeleting,
    handleCreateBoard,
    handleArchiveBoard,
    handleRestoreBoard,
    handleDeleteBoard,
    handleConfirmDelete,
  } = useWorkspaceBoards();

  const currentUserId = useAuthStore((state) => state.user?.id);
  const { isWorkspaceOwner, verifiedOwnerContext } = useWorkspaceOwnership(
    workspace?.id,
    currentUserId
  );

  React.useEffect(() => {
    setActiveTab("overview");
  }, [workspace?.id]);

  const isLoading = isBoardsLoading || isStoreLoading;

  useCreateIntent("board", !isLoading && !!workspace && verifiedOwnerContext?.workspaceId === workspace.id, () => {
    if (workspace?.status === "active" && isWorkspaceOwner) setIsCreateOpen(true);
    else toast.error("Select an active workspace you own to create a board.");
  });
  useCreateIntent("workspace", !isLoading, () => setIsCreateWorkspaceOpen(true));
  // Actions for workspace lifecycle
  const handleArchiveWorkspace = async () => {
    if (!workspace) return;
    try {
      await archiveWorkspace(workspace.id);
      toast.success(`Workspace "${workspace.name}" archived.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        if (err.code === "WORKSPACE_FROZEN") {
          toast.error("This workspace is frozen and cannot be modified.");
        } else {
          toast.error("Only the workspace owner can archive this workspace.");
        }
      } else {
        toast.error(getUserFacingApiError(err, "Failed to archive workspace."));
      }
    }
  };

  const handleRestoreWorkspace = async () => {
    if (!workspace) return;
    try {
      await unarchiveWorkspace(workspace.id);
      toast.success(`Workspace "${workspace.name}" restored to Active.`);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        if (err.code === "WORKSPACE_FROZEN") {
          toast.error("This workspace is frozen and cannot be modified.");
        } else {
          toast.error("Only the workspace owner can restore this workspace.");
        }
      } else {
        toast.error(getUserFacingApiError(err, "Failed to restore workspace."));
      }
    }
  };

  const handleLeaveWorkspace = () => {
    if (!workspace) return;
    setIsLeaveWorkspaceConfirmOpen(true);
  };

  const handleConfirmLeaveWorkspace = async () => {
    if (!workspace) return;
    setIsLeavingWorkspace(true);
    try {
      await leaveWorkspace(workspace.id);
      toast.success(`You left "${workspace.name}".`);
    } catch (err) {
      if (err instanceof ApiError && err.code === "WORKSPACE_PM_TRANSFER_REQUIRED") {
        toast.error("Transfer your Board PM responsibility before leaving this Workspace.");
      } else {
        toast.error(getUserFacingApiError(err, "Failed to leave this Workspace."));
      }
    } finally {
      setIsLeavingWorkspace(false);
    }
  };

  // Loading State
  if (isLoading && !workspace) {
    return (
      <div className="space-y-6">
        <div className="h-28 w-full animate-pulse rounded-2xl border border-neutral-200/90 bg-white p-6" />
        <BoardCardSkeleton />
      </div>
    );
  }

  // Error State
  if (error && !isLoading) {
    return (
      <div
        role="alert"
        className="border-error-200 text-error-700 rounded-2xl border bg-error-50 p-6 text-center text-xs"
      >
        <p className="font-semibold">Unable to load workspace boards</p>
        <p className="mt-1 text-neutral-600">{error}</p>
        <Button type="button" variant="outline" className="mt-4" onClick={() => void reload()}>
          Retry
        </Button>
      </div>
    );
  }

  // Empty State: User has no workspaces
  if (!workspace) {
    return (
      <div className="mx-auto mt-8 max-w-lg select-none space-y-4 rounded-2xl border border-neutral-200/90 bg-white p-12 text-center">
        <div className="text-primary-600 mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-primary-50">
          <FolderPlus className="h-7 w-7" />
        </div>
        <div className="space-y-1">
          <h2 className="text-lg font-bold text-neutral-900">No Workspace Selected</h2>
          <p className="mx-auto max-w-sm text-xs text-neutral-500">
            You do not have any workspaces yet or none is currently active. Create your first
            workspace to start organizing boards.
          </p>
        </div>
        <Button
          type="button"
          onClick={() => setIsCreateWorkspaceOpen(true)}
          className="shadow-xs h-9 gap-1.5 rounded-xl bg-primary-600 px-4 text-xs font-semibold text-white hover:bg-primary-700"
        >
          <Plus className="h-4 w-4" />
          <span>Create Workspace</span>
        </Button>

        <CreateWorkspaceModal
          isOpen={isCreateWorkspaceOpen}
          onClose={() => setIsCreateWorkspaceOpen(false)}
        />
      </div>
    );
  }

  const isArchived = workspace.status === "archived";

  const showActiveSection = filterTab === "all" || filterTab === "active";
  const showArchivedSection = filterTab === "all" || filterTab === "archived";

  const hasNoResults =
    (filterTab === "all" &&
      filteredActiveBoards.length === 0 &&
      filteredArchivedBoards.length === 0) ||
    (filterTab === "active" && filteredActiveBoards.length === 0) ||
    (filterTab === "archived" && filteredArchivedBoards.length === 0);

  return (
    <div className="space-y-6">
      <CreateWorkspaceModal isOpen={isCreateWorkspaceOpen} onClose={()=>setIsCreateWorkspaceOpen(false)}/>
      {/* 1. Workspace Header */}
      <WorkspaceHeader
        workspace={workspace}
        onCreateBoardClick={() => setIsCreateOpen(true)}
        onArchiveClick={handleArchiveWorkspace}
        onRestoreClick={handleRestoreWorkspace}
        canLeaveWorkspace={Boolean(
          verifiedOwnerContext?.workspaceId === workspace.id &&
          !isWorkspaceOwner &&
          workspace.status === "active" &&
          !workspace.isFrozen
        )}
        leaveWorkspaceDisabledReason={
          verifiedOwnerContext?.workspaceId === workspace.id && isWorkspaceOwner
            ? "Transfer Workspace ownership before leaving."
            : workspace.status !== "active" || workspace.isFrozen
              ? "Archived or frozen Workspaces cannot be left."
              : undefined
        }
        onLeaveClick={() => void handleLeaveWorkspace()}
      />

      {/* 2. Archived Notice Banner */}
      {isArchived && (
        <div className="flex items-center gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs text-amber-800">
          <FolderArchive className="h-4 w-4 shrink-0 text-amber-600" />
          <span>
            This workspace is archived. Boards and workspace configurations are read-only.
          </span>
        </div>
      )}

      {/* 3. Workspace Navigation Tabs */}
      <WorkspaceTabs
        activeTab={activeTab}
        onTabChange={setActiveTab}
        boardCount={totalActiveBoards}
        memberCount={workspace.memberCount}
      />

      {/* 4. Tab Content Area */}
      {activeTab === "overview" ? (
        <WorkspaceOverviewPanel
          workspace={workspace}
          boards={boards}
          onCreateBoardClick={() => setIsCreateOpen(true)}
        />
      ) : activeTab === "members" ? (
        <WorkspaceMembersPanel workspace={workspace} />
      ) : activeTab === "settings" ? (
        <WorkspaceSettingsPanel workspace={workspace} />
      ) : activeTab === "boards" ? (
        <div className="space-y-6 pt-2">
          {/* Section Heading & Subtitle */}
          <div>
            <h2 className="text-base font-bold text-neutral-900">Boards</h2>
            <p className="mt-0.5 text-xs text-neutral-500">Projects in this workspace</p>
          </div>

          {/* Search, Filter & Sort Toolbar */}
          <BoardToolbar
            searchQuery={searchQuery}
            onSearchChange={setSearchQuery}
            activeFilter={filterTab}
            onFilterChange={setFilterTab}
            sortBy={sortBy}
            onSortChange={setSortBy}
            counts={counts}
          />

          {/* Empty State when no boards match filter/search */}
          {hasNoResults ? (
            <BoardEmptyState
              searchQuery={searchQuery}
              onClearFilters={() => {
                setSearchQuery("");
                setFilterTab("all");
              }}
            />
          ) : (
            <div className="space-y-8">
              {/* Active Boards Section */}
              {showActiveSection && filteredActiveBoards.length > 0 && (
                <div className="space-y-3.5">
                  <div className="flex select-none items-center gap-2">
                    <h3 className="text-xs font-semibold text-neutral-900">Active Boards</h3>
                    <span className="h-4.5 min-w-4.5 text-primary-700 flex items-center justify-center rounded-full bg-primary-100/70 px-1.5 text-[10px] font-semibold">
                      {filteredActiveBoards.length}
                    </span>
                  </div>

                  <div
                    role="group"
                    aria-label="Active boards"
                    className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5 xl:grid-cols-3"
                  >
                    {filteredActiveBoards.map((board) => (
                      <BoardCard
                        key={board.id}
                        board={board}
                        onArchive={isArchived ? undefined : handleArchiveBoard}
                        onClick={(b) => navigate(getBoardDetailRoute(b.id))}
                      />
                    ))}
                    {!isArchived && (
                      <button
                        type="button"
                        onClick={() => setIsCreateOpen(true)}
                        className="focus-visible:outline-hidden group flex min-h-72 flex-col items-center justify-center rounded-2xl border border-dashed border-neutral-300 bg-neutral-50/70 p-6 text-center transition-colors hover:border-primary-300 hover:bg-primary-50/50 focus-visible:ring-2 focus-visible:ring-primary-500"
                      >
                        <span className="shadow-xs group-hover:text-primary-600 flex h-11 w-11 items-center justify-center rounded-xl border border-neutral-200 bg-white text-neutral-500 transition-colors group-hover:border-primary-200">
                          <Plus className="h-5 w-5" aria-hidden="true" />
                        </span>
                        <span className="mt-3 text-sm font-semibold text-neutral-800">
                          Create a Board
                        </span>
                        <span className="mt-1 max-w-48 text-xs text-neutral-500">
                          Start planning work with your team.
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Archived Boards Section */}
              {showArchivedSection && filteredArchivedBoards.length > 0 && (
                <div className="space-y-3.5 pt-2">
                  <div className="flex select-none items-center gap-2">
                    <FolderArchive className="h-4 w-4 text-neutral-500" />
                    <h3 className="text-xs font-semibold text-neutral-700">Archived Boards</h3>
                    <span className="h-4.5 min-w-4.5 flex items-center justify-center rounded-full bg-neutral-100 px-1.5 text-[10px] font-semibold text-neutral-600">
                      {filteredArchivedBoards.length}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:gap-5 xl:grid-cols-3">
                    {filteredArchivedBoards.map((board) => (
                      <ArchivedBoardCard
                        key={board.id}
                        board={board}
                        onRestore={
                          isArchived
                            ? () => toast.error("Cannot restore boards in an archived workspace.")
                            : handleRestoreBoard
                        }
                        onDelete={isArchived ? undefined : handleDeleteBoard}
                      />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      ) : null}

      {/* 5. Create Board Modal */}
      <CreateBoardModal
        isOpen={isCreateOpen}
        onClose={() => setIsCreateOpen(false)}
        onSubmit={handleCreateBoard}
        workspaceId={workspace.id}
        isSubmitting={isSubmitting}
      />

      {/* 6. Safe Delete Confirmation Dialog */}
      <ConfirmDeleteBoardDialog
        board={deleteTargetBoard}
        isOpen={Boolean(deleteTargetBoard)}
        onClose={() => setDeleteTargetBoard(null)}
        onConfirm={handleConfirmDelete}
        isDeleting={isDeleting}
      />

      {/* 7. Leave Workspace Confirmation Dialog */}
      <ConfirmDialog
        open={isLeaveWorkspaceConfirmOpen}
        onOpenChange={setIsLeaveWorkspaceConfirmOpen}
        title={`Leave "${workspace.name}"?`}
        description="You will lose access to its Boards and assigned work."
        confirmLabel="Leave workspace"
        variant="destructive"
        isLoading={isLeavingWorkspace}
        onConfirm={handleConfirmLeaveWorkspace}
      />
    </div>
  );
};
