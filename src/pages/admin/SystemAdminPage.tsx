import * as React from "react";
import {
  AlertTriangle,
  Building2,
  KeyRound,
  Loader2,
  Lock,
  Power,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Snowflake,
  Unlock,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { systemAdminApi } from "@/apis/system-admin.api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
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

const PAGE_LIMIT = 20;

type PendingConfirmation =
  | {
      kind: "kill-switch";
      nextDisabled: boolean;
    }
  | {
      kind: "user-status";
      user: AdminUserItem;
      nextStatus: AdminUserStatus;
    }
  | {
      kind: "workspace-freeze";
      workspace: AdminWorkspaceItem;
      nextFrozen: boolean;
    }
  | {
      kind: "panic-revoke";
    };

function formatDateTime(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatDate(value?: string | null): string {
  if (!value) return "—";
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return "—";
  return parsed.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
}

export const SystemAdminPage: React.FC = () => {
  const currentUser = useAuthStore((state) => state.user);

  // AI Kill-Switch state
  const [killSwitch, setKillSwitch] = React.useState<AiKillSwitchStatus | null>(null);
  const [maintenanceMessageInput, setMaintenanceMessageInput] = React.useState("");
  const [isLoadingKillSwitch, setIsLoadingKillSwitch] = React.useState(true);
  const [killSwitchError, setKillSwitchError] = React.useState<string | null>(null);

  // Security & Vault (SOC) state
  const [securityOverview, setSecurityOverview] =
    React.useState<SecurityOverviewResponse | null>(null);
  const [isLoadingSecurity, setIsLoadingSecurity] = React.useState(true);
  const [securityError, setSecurityError] = React.useState<string | null>(null);

  // Users state
  const [users, setUsers] = React.useState<AdminUserItem[]>([]);
  const [usersTotal, setUsersTotal] = React.useState(0);
  const [usersPage, setUsersPage] = React.useState(1);
  const [userSearch, setUserSearch] = React.useState("");
  const [userStatusFilter, setUserStatusFilter] = React.useState<"ALL" | AdminUserStatus>("ALL");
  const [isLoadingUsers, setIsLoadingUsers] = React.useState(true);
  const [usersError, setUsersError] = React.useState<string | null>(null);

  // Workspaces state
  const [workspaces, setWorkspaces] = React.useState<AdminWorkspaceItem[]>([]);
  const [workspacesTotal, setWorkspacesTotal] = React.useState(0);
  const [workspacesPage, setWorkspacesPage] = React.useState(1);
  const [workspaceSearch, setWorkspaceSearch] = React.useState("");
  const [workspaceStatusFilter, setWorkspaceStatusFilter] = React.useState<
    "ALL" | AdminWorkspaceFilterStatus
  >("ALL");
  const [isLoadingWorkspaces, setIsLoadingWorkspaces] = React.useState(true);
  const [workspacesError, setWorkspacesError] = React.useState<string | null>(null);

  // Confirmation modal state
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
      setKillSwitchError(
        getUserFacingApiError(error, "Failed to load AI kill-switch status.")
      );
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
      setSecurityError(
        getUserFacingApiError(error, "Failed to load Security & Vault overview.")
      );
    } finally {
      setIsLoadingSecurity(false);
    }
  }, []);

  const loadUsers = React.useCallback(async () => {
    setIsLoadingUsers(true);
    setUsersError(null);
    try {
      const response = await systemAdminApi.listUsers({
        q: userSearch,
        status: userStatusFilter === "ALL" ? undefined : userStatusFilter,
        page: usersPage,
        limit: PAGE_LIMIT,
      });
      setUsers(response.items);
      setUsersTotal(response.total);
    } catch (error) {
      setUsersError(getUserFacingApiError(error, "Failed to load platform users."));
    } finally {
      setIsLoadingUsers(false);
    }
  }, [userSearch, userStatusFilter, usersPage]);

  const loadWorkspaces = React.useCallback(async () => {
    setIsLoadingWorkspaces(true);
    setWorkspacesError(null);
    try {
      const response = await systemAdminApi.listWorkspaces({
        q: workspaceSearch,
        status: workspaceStatusFilter === "ALL" ? undefined : workspaceStatusFilter,
        page: workspacesPage,
        limit: PAGE_LIMIT,
      });
      setWorkspaces(response.items);
      setWorkspacesTotal(response.total);
    } catch (error) {
      setWorkspacesError(
        getUserFacingApiError(error, "Failed to load platform workspaces.")
      );
    } finally {
      setIsLoadingWorkspaces(false);
    }
  }, [workspaceSearch, workspaceStatusFilter, workspacesPage]);

  React.useEffect(() => {
    void loadKillSwitch();
  }, [loadKillSwitch]);

  React.useEffect(() => {
    void loadSecurityOverview();
  }, [loadSecurityOverview]);

  React.useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  React.useEffect(() => {
    void loadWorkspaces();
  }, [loadWorkspaces]);

  const handleRefreshAll = () => {
    void Promise.all([
      loadKillSwitch(),
      loadSecurityOverview(),
      loadUsers(),
      loadWorkspaces(),
    ]);
  };

  const handleConfirmAction = async () => {
    if (!pendingAction) return;
    setIsSubmittingAction(true);

    try {
      if (pendingAction.kind === "kill-switch") {
        const trimmedMessage = maintenanceMessageInput.trim();
        const updated = await systemAdminApi.setAiKillSwitch({
          isAiDisabled: pendingAction.nextDisabled,
          maintenanceMessage: pendingAction.nextDisabled
            ? trimmedMessage || null
            : null,
        });
        setKillSwitch(updated);
        setMaintenanceMessageInput(updated.maintenanceMessage ?? "");
        toast.success(
          updated.isAiDisabled
            ? "AI services have been disabled globally."
            : "AI services have been re-enabled."
        );
      } else if (pendingAction.kind === "user-status") {
        const updated = await systemAdminApi.updateUserStatus(pendingAction.user.id, {
          status: pendingAction.nextStatus,
        });
        setUsers((prev) =>
          prev.map((item) =>
            item.id === updated.id
              ? { ...item, status: updated.status, updatedAt: updated.updatedAt }
              : item
          )
        );
        toast.success(
          updated.status === "LOCKED"
            ? `Locked account ${updated.email}.`
            : `Unlocked account ${updated.email}.`
        );
      } else if (pendingAction.kind === "workspace-freeze") {
        const updated = await systemAdminApi.updateWorkspaceFreeze(
          pendingAction.workspace.id,
          { isFrozen: pendingAction.nextFrozen }
        );
        setWorkspaces((prev) =>
          prev.map((item) =>
            item.id === updated.id
              ? { ...item, isFrozen: updated.isFrozen, updatedAt: updated.updatedAt }
              : item
          )
        );
        toast.success(
          updated.isFrozen
            ? `Froze workspace "${updated.name}".`
            : `Unfroze workspace "${updated.name}".`
        );
      } else if (pendingAction.kind === "panic-revoke") {
        const result = await systemAdminApi.panicRevokeTokens();
        toast.success(
          `Revoked ${result.revokedGithubTokens} GitHub token(s) and ${result.revokedOAuthTokens} OAuth token(s).`
        );
        await loadSecurityOverview();
      }
    } catch (error) {
      toast.error(
        getUserFacingApiError(error, "Unable to complete the administrative action.")
      );
    } finally {
      setIsSubmittingAction(false);
    }
  };

  const confirmationCopy = React.useMemo(() => {
    if (!pendingAction) {
      return {
        title: "",
        description: "",
        confirmLabel: "Confirm",
        variant: "default" as const,
      };
    }

    if (pendingAction.kind === "kill-switch") {
      return pendingAction.nextDisabled
        ? {
            title: "Disable all AI services?",
            description:
              "Activating the emergency kill-switch immediately blocks all RAG queries and AI Agent requests across every workspace.",
            confirmLabel: "Disable AI",
            variant: "destructive" as const,
          }
        : {
            title: "Re-enable AI services?",
            description:
              "Deactivating the emergency kill-switch will immediately restore AI Agent and RAG operations platform-wide.",
            confirmLabel: "Re-enable AI",
            variant: "default" as const,
          };
    }

    if (pendingAction.kind === "user-status") {
      return pendingAction.nextStatus === "LOCKED"
        ? {
            title: `Lock ${pendingAction.user.fullName}?`,
            description: `Locking ${pendingAction.user.email} immediately revokes all active sessions and prevents sign-in until unlocked.`,
            confirmLabel: "Lock User",
            variant: "destructive" as const,
          }
        : {
            title: `Unlock ${pendingAction.user.fullName}?`,
            description: `Unlocking ${pendingAction.user.email} restores normal account access.`,
            confirmLabel: "Unlock User",
            variant: "default" as const,
          };
    }

    if (pendingAction.kind === "panic-revoke") {
      return {
        title: "Revoke all integration tokens?",
        description:
          "This immediately clears all active GitHub and OAuth integration tokens across every workspace. Users will need to reconnect their accounts to restore access.",
        confirmLabel: "Revoke All Tokens",
        variant: "destructive" as const,
      };
    }

    return pendingAction.nextFrozen
      ? {
          title: `Freeze workspace "${pendingAction.workspace.name}"?`,
          description:
            "Freezing this workspace puts all its boards into read-only mode and halts AI operations for its members.",
          confirmLabel: "Freeze Workspace",
          variant: "destructive" as const,
        }
      : {
          title: `Unfreeze workspace "${pendingAction.workspace.name}"?`,
          description:
            "Unfreezing this workspace restores full editing and AI capabilities for its members.",
          confirmLabel: "Unfreeze Workspace",
          variant: "default" as const,
        };
  }, [pendingAction]);

  const usersTotalPages = Math.max(1, Math.ceil(usersTotal / PAGE_LIMIT));
  const workspacesTotalPages = Math.max(1, Math.ceil(workspacesTotal / PAGE_LIMIT));

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        eyebrow="Platform Governance"
        title="System Administration"
        description="Manage the global AI emergency kill-switch, platform user accounts, and workspace freeze states."
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleRefreshAll}
            disabled={
              isLoadingKillSwitch &&
              isLoadingSecurity &&
              isLoadingUsers &&
              isLoadingWorkspaces
            }
          >
            <RefreshCw className="mr-1.5 h-3.5 w-3.5" />
            Refresh All
          </Button>
        }
      />

      {/* AI Emergency Kill-Switch Card */}
      <section
        aria-labelledby="ai-kill-switch-heading"
        className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div
              className={
                killSwitch?.isAiDisabled
                  ? "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-red-50 text-red-600"
                  : "flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600"
              }
            >
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="ai-kill-switch-heading"
                  className="text-base font-semibold text-neutral-900"
                >
                  AI Emergency Kill-Switch
                </h2>
                {!isLoadingKillSwitch && !killSwitchError && killSwitch && (
                  <Badge
                    variant={killSwitch.isAiDisabled ? "error" : "success"}
                    size="md"
                    data-testid="ai-kill-switch-badge"
                  >
                    {killSwitch.isAiDisabled ? "DISABLED" : "ACTIVE"}
                  </Badge>
                )}
              </div>
              <p className="mt-1 text-sm text-neutral-600">
                Immediately halt or restore all outbound AI Agent and Knowledge Base RAG operations
                across the entire platform.
              </p>
              {killSwitch?.updatedAt && (
                <p className="mt-1.5 text-xs text-neutral-500">
                  Last updated: {formatDateTime(killSwitch.updatedAt)}
                </p>
              )}
            </div>
          </div>

          <div className="shrink-0">
            {isLoadingKillSwitch ? (
              <div className="flex items-center gap-2 text-xs text-neutral-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading status...
              </div>
            ) : killSwitchError ? (
              <Button type="button" variant="outline" size="sm" onClick={() => void loadKillSwitch()}>
                Retry
              </Button>
            ) : killSwitch ? (
              <Button
                type="button"
                variant={killSwitch.isAiDisabled ? "primary" : "destructive"}
                size="sm"
                onClick={() =>
                  setPendingAction({
                    kind: "kill-switch",
                    nextDisabled: !killSwitch.isAiDisabled,
                  })
                }
              >
                <Power className="mr-1.5 h-3.5 w-3.5" />
                {killSwitch.isAiDisabled ? "Re-enable AI Services" : "Disable AI Services"}
              </Button>
            ) : null}
          </div>
        </div>

        {killSwitchError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{killSwitchError}</span>
          </div>
        )}

        {!isLoadingKillSwitch && !killSwitchError && killSwitch && (
          <div className="mt-4 border-t border-neutral-100 pt-4">
            <Input
              label="Maintenance notice (optional)"
              placeholder="e.g., AI features temporarily paused due to provider incident"
              value={maintenanceMessageInput}
              onChange={(e) => setMaintenanceMessageInput(e.target.value)}
              helperText="Included in the error message returned to users while AI services are disabled."
            />
          </div>
        )}
      </section>

      {/* Security & Vault (SOC) Card */}
      <section
        aria-labelledby="soc-security-heading"
        className="rounded-xl border border-neutral-200 bg-white p-5 shadow-sm"
      >
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="flex items-start gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2
                  id="soc-security-heading"
                  className="text-base font-semibold text-neutral-900"
                >
                  Security &amp; Vault (SOC)
                </h2>
                {!isLoadingSecurity && !securityError && securityOverview && (
                  <>
                    <Badge
                      variant={securityOverview.firewall.reachable ? "success" : "error"}
                      size="md"
                      data-testid="firewall-status-badge"
                    >
                      {securityOverview.firewall.reachable
                        ? "Firewall Online"
                        : "Firewall Offline"}
                    </Badge>
                    <Badge
                      variant={
                        securityOverview.vault.provider === "infisical"
                          ? "primary"
                          : "secondary"
                      }
                      size="md"
                      data-testid="vault-provider-badge"
                    >
                      {securityOverview.vault.provider === "infisical"
                        ? "Infisical"
                        : "Local AES-256-GCM"}
                    </Badge>
                  </>
                )}
              </div>
              <p className="mt-1 text-sm text-neutral-600">
                Live Prompt Firewall telemetry, credential vault health, and emergency
                integration token revocation.
              </p>
            </div>
          </div>

          <div className="shrink-0">
            {isLoadingSecurity ? (
              <div className="flex items-center gap-2 text-xs text-neutral-500">
                <Loader2 className="h-4 w-4 animate-spin" />
                Loading telemetry...
              </div>
            ) : securityError ? (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadSecurityOverview()}
              >
                Retry
              </Button>
            ) : (
              <Button
                type="button"
                variant="destructive"
                size="sm"
                disabled={isSubmittingAction}
                onClick={() => setPendingAction({ kind: "panic-revoke" })}
              >
                <KeyRound className="mr-1.5 h-3.5 w-3.5" />
                Panic Revoke All Integration Tokens
              </Button>
            )}
          </div>
        </div>

        {securityError && (
          <div
            role="alert"
            className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
          >
            <AlertTriangle className="h-4 w-4 shrink-0" />
            <span>{securityError}</span>
          </div>
        )}

        {!isLoadingSecurity && !securityError && securityOverview && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                Blocked Injections
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-blocked-injections"
              >
                {Number(securityOverview.firewall.metrics?.blockedInjections ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                Redacted Secrets
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-redacted-secrets"
              >
                {Number(securityOverview.firewall.metrics?.redactedSecrets ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                Canary Alerts
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-canary-alerts"
              >
                {Number(securityOverview.firewall.metrics?.canaryAlerts ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                Total Scans
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-total-scans"
              >
                {Number(securityOverview.firewall.metrics?.totalScans ?? 0)}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                GitHub Tokens
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-github-tokens"
              >
                {securityOverview.tokens.activeGithubConnections}
              </div>
            </div>
            <div className="rounded-lg border border-neutral-200 bg-neutral-50/70 p-3">
              <div className="text-xs font-medium text-neutral-500">
                OAuth Tokens
              </div>
              <div
                className="mt-1 text-xl font-semibold text-neutral-900"
                data-testid="soc-oauth-tokens"
              >
                {securityOverview.tokens.activeOAuthAccounts}
              </div>
            </div>
          </div>
        )}
      </section>

      {/* Users Management Table */}
      <section
        aria-labelledby="users-management-heading"
        className="rounded-xl border border-neutral-200 bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-neutral-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Users className="h-5 w-5 text-primary-600" />
            <div>
              <h2
                id="users-management-heading"
                className="text-base font-semibold text-neutral-900"
              >
                Users Management
              </h2>
              <p className="text-xs text-neutral-500">
                {usersTotal} registered {usersTotal === 1 ? "account" : "accounts"}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                aria-label="Search users"
                placeholder="Search name or email..."
                value={userSearch}
                onChange={(e) => {
                  setUserSearch(e.target.value);
                  setUsersPage(1);
                }}
                className="h-8 w-full rounded-md border border-neutral-300 bg-white pl-8 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <select
              aria-label="Filter users by status"
              value={userStatusFilter}
              onChange={(e) => {
                setUserStatusFilter(e.target.value as "ALL" | AdminUserStatus);
                setUsersPage(1);
              }}
              className="h-8 rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-neutral-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="LOCKED">Locked</option>
            </select>
          </div>
        </div>

        {usersError ? (
          <div className="p-5">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {usersError}
              </span>
              <Button type="button" variant="outline" size="sm" onClick={() => void loadUsers()}>
                Retry
              </Button>
            </div>
          </div>
        ) : isLoadingUsers ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading users...
          </div>
        ) : users.length === 0 ? (
          <div className="py-12 text-center text-sm text-neutral-500">
            No users match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium uppercase tracking-wider text-neutral-500">
                  <th className="px-5 py-3">User</th>
                  <th className="px-5 py-3">Role</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {users.map((item) => {
                  const isSelf = item.id === currentUser?.id;
                  const isLocked = item.status === "LOCKED";
                  return (
                    <tr key={item.id} className="hover:bg-neutral-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-neutral-900">
                          {item.fullName}
                          {isSelf && (
                            <span className="ml-1.5 text-xs font-normal text-neutral-400">
                              (You)
                            </span>
                          )}
                        </div>
                        <div className="text-xs text-neutral-500">{item.email}</div>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge
                          variant={item.systemRole === "SYSTEM_ADMIN" ? "primary" : "secondary"}
                          size="sm"
                        >
                          {item.systemRole}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={isLocked ? "error" : "success"} size="sm">
                          {item.status}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-600">
                        {formatDate(item.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant={isLocked ? "outline" : "destructive"}
                          disabled={isSelf && !isLocked}
                          title={
                            isSelf && !isLocked
                              ? "You cannot lock your own account"
                              : undefined
                          }
                          onClick={() =>
                            setPendingAction({
                              kind: "user-status",
                              user: item,
                              nextStatus: isLocked ? "ACTIVE" : "LOCKED",
                            })
                          }
                        >
                          {isLocked ? (
                            <>
                              <Unlock className="mr-1.5 h-3.5 w-3.5" />
                              Unlock
                            </>
                          ) : (
                            <>
                              <Lock className="mr-1.5 h-3.5 w-3.5" />
                              Lock
                            </>
                          )}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {usersTotal > PAGE_LIMIT && (
          <div className="flex items-center justify-between border-t border-neutral-200 px-5 py-3 text-xs text-neutral-600">
            <span>
              Page {usersPage} of {usersTotalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={usersPage <= 1 || isLoadingUsers}
                onClick={() => setUsersPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={usersPage >= usersTotalPages || isLoadingUsers}
                onClick={() => setUsersPage((p) => Math.min(usersTotalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>

      {/* Workspaces Management Table */}
      <section
        aria-labelledby="workspaces-management-heading"
        className="rounded-xl border border-neutral-200 bg-white shadow-sm"
      >
        <div className="flex flex-col gap-3 border-b border-neutral-200 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-2.5">
            <Building2 className="h-5 w-5 text-primary-600" />
            <div>
              <h2
                id="workspaces-management-heading"
                className="text-base font-semibold text-neutral-900"
              >
                Workspaces Management
              </h2>
              <p className="text-xs text-neutral-500">
                {workspacesTotal} platform {workspacesTotal === 1 ? "workspace" : "workspaces"}
              </p>
            </div>
          </div>

          <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
            <div className="relative w-full sm:w-64">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-neutral-400" />
              <input
                type="search"
                aria-label="Search workspaces"
                placeholder="Search workspace name..."
                value={workspaceSearch}
                onChange={(e) => {
                  setWorkspaceSearch(e.target.value);
                  setWorkspacesPage(1);
                }}
                className="h-8 w-full rounded-md border border-neutral-300 bg-white pl-8 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
              />
            </div>

            <select
              aria-label="Filter workspaces by status"
              value={workspaceStatusFilter}
              onChange={(e) => {
                setWorkspaceStatusFilter(
                  e.target.value as "ALL" | AdminWorkspaceFilterStatus
                );
                setWorkspacesPage(1);
              }}
              className="h-8 rounded-md border border-neutral-300 bg-white px-2.5 text-xs text-neutral-700 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
            >
              <option value="ALL">All statuses</option>
              <option value="ACTIVE">Active</option>
              <option value="FROZEN">Frozen</option>
              <option value="ARCHIVED">Archived</option>
            </select>
          </div>
        </div>

        {workspacesError ? (
          <div className="p-5">
            <div
              role="alert"
              className="flex items-center justify-between gap-3 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700"
            >
              <span className="flex items-center gap-2">
                <AlertTriangle className="h-4 w-4 shrink-0" />
                {workspacesError}
              </span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadWorkspaces()}
              >
                Retry
              </Button>
            </div>
          </div>
        ) : isLoadingWorkspaces ? (
          <div className="flex items-center justify-center gap-2 py-12 text-sm text-neutral-500">
            <Loader2 className="h-4 w-4 animate-spin" />
            Loading workspaces...
          </div>
        ) : workspaces.length === 0 ? (
          <div className="py-12 text-center text-sm text-neutral-500">
            No workspaces match your current filters.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-neutral-200 bg-neutral-50 text-xs font-medium uppercase tracking-wider text-neutral-500">
                  <th className="px-5 py-3">Workspace</th>
                  <th className="px-5 py-3">Usage</th>
                  <th className="px-5 py-3">Status</th>
                  <th className="px-5 py-3">Created</th>
                  <th className="px-5 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {workspaces.map((ws) => {
                  const statusLabel = ws.isFrozen
                    ? "Frozen"
                    : ws.archivedAt
                      ? "Archived"
                      : "Active";
                  const statusVariant = ws.isFrozen
                    ? "error"
                    : ws.archivedAt
                      ? "secondary"
                      : "success";

                  return (
                    <tr key={ws.id} className="hover:bg-neutral-50/70">
                      <td className="px-5 py-3.5">
                        <div className="font-medium text-neutral-900">{ws.name}</div>
                        <div className="text-xs text-neutral-500">
                          {ws.domainCategory || "General"}
                          {ws.description ? ` · ${ws.description}` : ""}
                        </div>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-600">
                        <div>
                          {ws.memberCount} {ws.memberCount === 1 ? "member" : "members"}
                        </div>
                        <div className="text-neutral-400">
                          {ws.boardCount} {ws.boardCount === 1 ? "board" : "boards"}
                        </div>
                      </td>
                      <td className="px-5 py-3.5">
                        <Badge variant={statusVariant} size="sm">
                          {statusLabel}
                        </Badge>
                      </td>
                      <td className="px-5 py-3.5 text-xs text-neutral-600">
                        {formatDate(ws.createdAt)}
                      </td>
                      <td className="px-5 py-3.5 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant={ws.isFrozen ? "outline" : "destructive"}
                          onClick={() =>
                            setPendingAction({
                              kind: "workspace-freeze",
                              workspace: ws,
                              nextFrozen: !ws.isFrozen,
                            })
                          }
                        >
                          <Snowflake className="mr-1.5 h-3.5 w-3.5" />
                          {ws.isFrozen ? "Unfreeze" : "Freeze"}
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {workspacesTotal > PAGE_LIMIT && (
          <div className="flex items-center justify-between border-t border-neutral-200 px-5 py-3 text-xs text-neutral-600">
            <span>
              Page {workspacesPage} of {workspacesTotalPages}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={workspacesPage <= 1 || isLoadingWorkspaces}
                onClick={() => setWorkspacesPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={workspacesPage >= workspacesTotalPages || isLoadingWorkspaces}
                onClick={() => setWorkspacesPage((p) => Math.min(workspacesTotalPages, p + 1))}
              >
                Next
              </Button>
            </div>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={pendingAction !== null}
        onOpenChange={(open) => {
          if (!open) {
            setPendingAction(null);
          }
        }}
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
