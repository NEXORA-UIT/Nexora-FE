import * as React from "react";
import { RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { systemAdminApi } from "@/apis/system-admin.api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { useAuthStore } from "@/stores/auth.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type {
  AdminUserItem,
  AdminUserStatus,
  AdminWorkspaceFilterStatus,
  AdminWorkspaceItem,
  AiKillSwitchStatus,
  SecurityOverviewResponse,
} from "@/types";
import { AdminUsersSection } from "./components/AdminUsersSection";
import { AdminWorkspacesSection } from "./components/AdminWorkspacesSection";
import { AiKillSwitchCard } from "./components/AiKillSwitchCard";
import { AiUsageCostCard } from "./components/AiUsageCostCard";
import { SecurityIncidentsCard } from "./components/SecurityIncidentsCard";
import { SecuritySocCard } from "./components/SecuritySocCard";

const PAGE_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 250;

type PendingConfirmation =
  | { kind: "kill-switch"; nextDisabled: boolean }
  | { kind: "user-status"; user: AdminUserItem; nextStatus: AdminUserStatus }
  | { kind: "workspace-freeze"; workspace: AdminWorkspaceItem; nextFrozen: boolean };

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

export const SystemAdminPage: React.FC = () => {
  const currentUser = useAuthStore((state) => state.user);

  const [killSwitch, setKillSwitch] = React.useState<AiKillSwitchStatus | null>(null);
  const [maintenanceMessageInput, setMaintenanceMessageInput] = React.useState("");
  const [isLoadingKillSwitch, setIsLoadingKillSwitch] = React.useState(true);
  const [killSwitchError, setKillSwitchError] = React.useState<string | null>(null);

  const [securityOverview, setSecurityOverview] = React.useState<SecurityOverviewResponse | null>(null);
  const [isLoadingSecurity, setIsLoadingSecurity] = React.useState(true);
  const [securityError, setSecurityError] = React.useState<string | null>(null);

  const [users, setUsers] = React.useState<AdminUserItem[]>([]);
  const [usersTotal, setUsersTotal] = React.useState(0);
  const [usersPage, setUsersPage] = React.useState(1);
  const [userSearch, setUserSearch] = React.useState("");
  const [userStatusFilter, setUserStatusFilter] = React.useState<"ALL" | AdminUserStatus>("ALL");
  const [isLoadingUsers, setIsLoadingUsers] = React.useState(true);
  const [usersError, setUsersError] = React.useState<string | null>(null);
  const debouncedUserSearch = useDebouncedValue(userSearch, SEARCH_DEBOUNCE_MS);
  const usersRequestIdRef = React.useRef(0);

  const [workspaces, setWorkspaces] = React.useState<AdminWorkspaceItem[]>([]);
  const [workspacesTotal, setWorkspacesTotal] = React.useState(0);
  const [workspacesPage, setWorkspacesPage] = React.useState(1);
  const [workspaceSearch, setWorkspaceSearch] = React.useState("");
  const [workspaceStatusFilter, setWorkspaceStatusFilter] = React.useState<"ALL" | AdminWorkspaceFilterStatus>("ALL");
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = React.useState(true);
  const [workspacesError, setWorkspacesError] = React.useState<string | null>(null);
  const debouncedWorkspaceSearch = useDebouncedValue(workspaceSearch, SEARCH_DEBOUNCE_MS);
  const workspacesRequestIdRef = React.useRef(0);

  const [pendingAction, setPendingAction] = React.useState<PendingConfirmation | null>(null);
  const [isSubmittingAction, setIsSubmittingAction] = React.useState(false);

  const loadKillSwitch = React.useCallback(async () => {
    setIsLoadingKillSwitch(true);
    setKillSwitchError(null);
    try {
      const status = await systemAdminApi.getAiKillSwitch();
      setKillSwitch(status);
      setMaintenanceMessageInput(status.maintenanceMessage ?? "");
    } catch (error) {
      setKillSwitchError(getUserFacingApiError(error, "Failed to load AI kill-switch status."));
    } finally {
      setIsLoadingKillSwitch(false);
    }
  }, []);

  const loadSecurityOverview = React.useCallback(async () => {
    setIsLoadingSecurity(true);
    setSecurityError(null);
    try {
      const overview = await systemAdminApi.getSecurityOverview();
      setSecurityOverview(overview);
    } catch (error) {
      setSecurityError(getUserFacingApiError(error, "Failed to load Security & Vault overview."));
    } finally {
      setIsLoadingSecurity(false);
    }
  }, []);

  const loadUsers = React.useCallback(async () => {
    const requestId = ++usersRequestIdRef.current;
    setIsLoadingUsers(true);
    setUsersError(null);
    try {
      const response = await systemAdminApi.listUsers({
        q: debouncedUserSearch,
        status: userStatusFilter === "ALL" ? undefined : userStatusFilter,
        page: usersPage,
        limit: PAGE_LIMIT,
      });
      if (requestId !== usersRequestIdRef.current) return;
      setUsers(response.items);
      setUsersTotal(response.total);
    } catch (error) {
      if (requestId !== usersRequestIdRef.current) return;
      setUsersError(getUserFacingApiError(error, "Failed to load platform users."));
    } finally {
      if (requestId === usersRequestIdRef.current) setIsLoadingUsers(false);
    }
  }, [debouncedUserSearch, userStatusFilter, usersPage]);

  const loadWorkspaces = React.useCallback(async () => {
    const requestId = ++workspacesRequestIdRef.current;
    setIsLoadingWorkspaces(true);
    setWorkspacesError(null);
    try {
      const response = await systemAdminApi.listWorkspaces({
        q: debouncedWorkspaceSearch,
        status: workspaceStatusFilter === "ALL" ? undefined : workspaceStatusFilter,
        page: workspacesPage,
        limit: PAGE_LIMIT,
      });
      if (requestId !== workspacesRequestIdRef.current) return;
      setWorkspaces(response.items);
      setWorkspacesTotal(response.total);
    } catch (error) {
      if (requestId !== workspacesRequestIdRef.current) return;
      setWorkspacesError(getUserFacingApiError(error, "Failed to load platform workspaces."));
    } finally {
      if (requestId === workspacesRequestIdRef.current) setIsLoadingWorkspaces(false);
    }
  }, [debouncedWorkspaceSearch, workspaceStatusFilter, workspacesPage]);

  React.useEffect(() => { void loadKillSwitch(); }, [loadKillSwitch]);
  React.useEffect(() => { void loadSecurityOverview(); }, [loadSecurityOverview]);
  React.useEffect(() => { void loadUsers(); }, [loadUsers]);
  React.useEffect(() => { void loadWorkspaces(); }, [loadWorkspaces]);

  const handleRefreshAll = () => {
    void Promise.all([loadKillSwitch(), loadSecurityOverview(), loadUsers(), loadWorkspaces()]);
  };

  const handlePanicRevoke = async (): Promise<boolean> => {
    setIsSubmittingAction(true);
    try {
      const result = await systemAdminApi.panicRevokeTokens("REVOKE_ALL");
      toast.success(
        `Revoked ${result.revokedGithubTokens} GitHub token(s) and ${result.revokedOAuthTokens} OAuth token(s).`
      );
      await loadSecurityOverview();
      return true;
    } catch (error) {
      toast.error(getUserFacingApiError(error, "Unable to complete the administrative action."));
      return false;
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setIsSubmittingAction(true);
    try {
      if (pendingAction.kind === "kill-switch") {
        const updated = await systemAdminApi.setAiKillSwitch({
          isAiDisabled: pendingAction.nextDisabled,
          maintenanceMessage: pendingAction.nextDisabled ? maintenanceMessageInput.trim() || null : null,
        });
        setKillSwitch(updated);
        setMaintenanceMessageInput(updated.maintenanceMessage ?? "");
        toast.success(updated.isAiDisabled ? "AI services have been disabled globally." : "AI services have been re-enabled.");
      } else if (pendingAction.kind === "user-status") {
        const updated = await systemAdminApi.updateUserStatus(pendingAction.user.id, { status: pendingAction.nextStatus });
        setUsers((prev) => prev.map((item) => item.id === updated.id ? { ...item, status: updated.status, updatedAt: updated.updatedAt } : item));
        toast.success(updated.status === "LOCKED" ? `Locked account ${updated.email}.` : `Unlocked account ${updated.email}.`);
      } else if (pendingAction.kind === "workspace-freeze") {
        const updated = await systemAdminApi.updateWorkspaceFreeze(pendingAction.workspace.id, { isFrozen: pendingAction.nextFrozen });
        setWorkspaces((prev) => prev.map((item) => item.id === updated.id ? { ...item, isFrozen: updated.isFrozen, updatedAt: updated.updatedAt } : item));
        toast.success(updated.isFrozen ? `Froze workspace "${updated.name}".` : `Unfroze workspace "${updated.name}".`);
      }
    } catch (error) {
      toast.error(getUserFacingApiError(error, "Unable to complete the administrative action."));
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const confirmationCopy = React.useMemo(() => {
    if (!pendingAction) return { title: "", description: "", confirmLabel: "Confirm", variant: "default" as const };
    if (pendingAction.kind === "kill-switch") {
      return pendingAction.nextDisabled
        ? { title: "Disable all AI services?", description: "Activating the emergency kill-switch immediately blocks all RAG queries and AI Agent requests across every workspace.", confirmLabel: "Disable AI", variant: "destructive" as const }
        : { title: "Re-enable AI services?", description: "Deactivating the emergency kill-switch will immediately restore AI Agent and RAG operations platform-wide.", confirmLabel: "Re-enable AI", variant: "default" as const };
    }
    if (pendingAction.kind === "user-status") {
      return pendingAction.nextStatus === "LOCKED"
        ? { title: `Lock ${pendingAction.user.fullName}?`, description: `Locking ${pendingAction.user.email} immediately revokes all active sessions and prevents sign-in until unlocked.`, confirmLabel: "Lock User", variant: "destructive" as const }
        : { title: `Unlock ${pendingAction.user.fullName}?`, description: `Unlocking ${pendingAction.user.email} restores normal account access.`, confirmLabel: "Unlock User", variant: "default" as const };
    }
    return pendingAction.nextFrozen
      ? { title: `Freeze workspace "${pendingAction.workspace.name}"?`, description: "Freezing this workspace puts all its boards into read-only mode and halts AI operations for its members.", confirmLabel: "Freeze Workspace", variant: "destructive" as const }
      : { title: `Unfreeze workspace "${pendingAction.workspace.name}"?`, description: "Unfreezing this workspace restores full editing and AI capabilities for its members.", confirmLabel: "Unfreeze Workspace", variant: "default" as const };
  }, [pendingAction]);

  const isAnyLoading = isLoadingKillSwitch || isLoadingSecurity || isLoadingUsers || isLoadingWorkspaces;

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        eyebrow="Platform Governance"
        title="System Administration"
        description="Manage the global AI emergency kill-switch, platform user accounts, and workspace freeze states."
        actions={
          <Button type="button" variant="outline" size="sm" onClick={handleRefreshAll} disabled={isAnyLoading}>
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh All
          </Button>
        }
      />
      <AiKillSwitchCard
        killSwitch={killSwitch}
        maintenanceMessageInput={maintenanceMessageInput}
        isLoading={isLoadingKillSwitch}
        error={killSwitchError}
        onMaintenanceMessageChange={setMaintenanceMessageInput}
        onRetry={() => void loadKillSwitch()}
        onRequestToggle={(nextDisabled) => setPendingAction({ kind: "kill-switch", nextDisabled })}
      />
      <SecuritySocCard
        securityOverview={securityOverview}
        isLoading={isLoadingSecurity}
        error={securityError}
        isSubmittingAction={isSubmittingAction}
        onRetry={() => void loadSecurityOverview()}
        onPanicRevoke={handlePanicRevoke}
      />
      <AiUsageCostCard />
      <SecurityIncidentsCard
        onLockUser={(user) =>
          setPendingAction({
            kind: "user-status",
            user: {
              id: user.id,
              email: user.email,
              fullName: user.fullName,
              avatarUrl: null,
              systemRole: "USER",
              status: "ACTIVE",
              createdAt: "",
              updatedAt: "",
            },
            nextStatus: "LOCKED",
          })
        }
      />
      <AdminUsersSection
        users={users}
        total={usersTotal}
        page={usersPage}
        pageLimit={PAGE_LIMIT}
        currentUserId={currentUser?.id}
        search={userSearch}
        statusFilter={userStatusFilter}
        isLoading={isLoadingUsers}
        error={usersError}
        onSearchChange={(value) => { setUserSearch(value); setUsersPage(1); }}
        onStatusFilterChange={(value) => { setUserStatusFilter(value); setUsersPage(1); }}
        onPageChange={setUsersPage}
        onRetry={() => void loadUsers()}
        onRequestStatusChange={(user, nextStatus) => setPendingAction({ kind: "user-status", user, nextStatus })}
      />
      <AdminWorkspacesSection
        workspaces={workspaces}
        total={workspacesTotal}
        page={workspacesPage}
        pageLimit={PAGE_LIMIT}
        search={workspaceSearch}
        statusFilter={workspaceStatusFilter}
        isLoading={isLoadingWorkspaces}
        error={workspacesError}
        onSearchChange={(value) => { setWorkspaceSearch(value); setWorkspacesPage(1); }}
        onStatusFilterChange={(value) => { setWorkspaceStatusFilter(value); setWorkspacesPage(1); }}
        onPageChange={setWorkspacesPage}
        onRetry={() => void loadWorkspaces()}
        onRequestFreezeChange={(workspace, nextFrozen) => setPendingAction({ kind: "workspace-freeze", workspace, nextFrozen })}
      />
      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => { if (!open) setPendingAction(null); }}
        title={confirmationCopy.title}
        description={confirmationCopy.description}
        confirmLabel={confirmationCopy.confirmLabel}
        variant={confirmationCopy.variant}
        isLoading={isSubmittingAction}
        onConfirm={handleConfirmAction}
      />
    </div>
  );
};
