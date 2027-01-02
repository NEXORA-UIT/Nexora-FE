import * as React from "react";
import { Link } from "react-router-dom";
import { ArrowRight, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { systemAdminApi } from "@/apis/system-admin.api";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { PageHeader } from "@/components/ui/PageHeader";
import { ROUTES } from "@/constants/routes";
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
import { SystemAuditLogsCard } from "./components/SystemAuditLogsCard";
import { WorkspaceLlmVaultSection } from "@/components/workspaces/WorkspaceLlmVaultSection";

const PAGE_LIMIT = 20;
const SEARCH_DEBOUNCE_MS = 250;

export type AdminSection =
  | "all"
  | "overview"
  | "users"
  | "workspaces"
  | "security"
  | "ai-usage"
  | "audit-logs";

export interface SystemAdminPageProps {
  section?: AdminSection;
}

type PendingConfirmation =
  | { kind: "kill-switch"; nextDisabled: boolean }
  | { kind: "user-status"; user: Pick<AdminUserItem, "id" | "email" | "fullName">; nextStatus: AdminUserStatus }
  | { kind: "workspace-freeze"; workspace: AdminWorkspaceItem; nextFrozen: boolean };

function useDebouncedValue<T>(value: T, delayMs: number): T {
  const [debounced, setDebounced] = React.useState(value);
  React.useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [value, delayMs]);
  return debounced;
}

const SECTION_META: Record<
  AdminSection,
  { eyebrow: string; title: string; description: string }
> = {
  all: {
    eyebrow: "Platform governance",
    title: "System administration",
    description:
      "Manage the global AI emergency kill-switch, platform user accounts, and workspace freeze states.",
  },
  overview: {
    eyebrow: "Platform governance",
    title: "Overview",
    description:
      "Live operational summary of AI services, platform accounts, workspaces, and security telemetry.",
  },
  users: {
    eyebrow: "Access control",
    title: "Users",
    description: "Search platform accounts, review statuses, and lock or unlock user access.",
  },
  workspaces: {
    eyebrow: "Access control",
    title: "Workspaces",
    description: "Inspect active workspaces and freeze or unfreeze access when required.",
  },
  security: {
    eyebrow: "Security operations",
    title: "Security & SOC",
    description:
      "Monitor prompt firewall telemetry, vault health, active integration tokens, and SOC incidents.",
  },
  "ai-usage": {
    eyebrow: "AI governance",
    title: "AI governance & usage",
    description:
      "Control the global AI emergency kill-switch and track token usage and estimated costs.",
  },
  "audit-logs": {
    eyebrow: "Compliance",
    title: "Audit logs",
    description: "Review recorded security events and administrative incident logs across the platform.",
  },
};

export const SystemAdminPage: React.FC<SystemAdminPageProps> = ({ section = "all" }) => {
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
  const [selectedByokWorkspaceId, setSelectedByokWorkspaceId] = React.useState<string>("");
  const [byokWorkspaces, setByokWorkspaces] = React.useState<AdminWorkspaceItem[]>([]);
  const [byokWorkspacesTotal, setByokWorkspacesTotal] = React.useState(0);
  const [byokWorkspaceSearch, setByokWorkspaceSearch] = React.useState("");
  const [isLoadingByokWorkspaces, setIsLoadingByokWorkspaces] = React.useState(false);
  const [byokWorkspacesError, setByokWorkspacesError] = React.useState<string | null>(null);
  const debouncedWorkspaceSearch = useDebouncedValue(workspaceSearch, SEARCH_DEBOUNCE_MS);
  const debouncedByokWorkspaceSearch = useDebouncedValue(byokWorkspaceSearch, SEARCH_DEBOUNCE_MS);
  const workspacesRequestIdRef = React.useRef(0);
  const byokWorkspacesRequestIdRef = React.useRef(0);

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

  React.useEffect(() => {
    if (section === "all" || section === "overview" || section === "ai-usage") {
      void loadKillSwitch();
    }
  }, [loadKillSwitch, section]);

  React.useEffect(() => {
    if (section === "all" || section === "overview" || section === "security") {
      void loadSecurityOverview();
    }
  }, [loadSecurityOverview, section]);

  React.useEffect(() => {
    if (section === "all" || section === "overview" || section === "users") {
      void loadUsers();
    }
  }, [loadUsers, section]);

  const loadByokWorkspaces = React.useCallback(async () => {
    const requestId = ++byokWorkspacesRequestIdRef.current;
    setIsLoadingByokWorkspaces(true);
    setByokWorkspacesError(null);
    try {
      const response = await systemAdminApi.listWorkspaces({
        q: debouncedByokWorkspaceSearch,
        page: 1,
        limit: PAGE_LIMIT,
      });
      if (requestId !== byokWorkspacesRequestIdRef.current) return;
      setByokWorkspaces(response.items);
      setByokWorkspacesTotal(response.total);
    } catch (error) {
      if (requestId !== byokWorkspacesRequestIdRef.current) return;
      const message = getUserFacingApiError(
        error,
        "Failed to load workspaces for BYOK configuration.",
      );
      setByokWorkspaces([]);
      setByokWorkspacesTotal(0);
      setByokWorkspacesError(message);
    } finally {
      if (requestId === byokWorkspacesRequestIdRef.current) {
        setIsLoadingByokWorkspaces(false);
      }
    }
  }, [debouncedByokWorkspaceSearch]);

  React.useEffect(() => {
    if (section === "all" || section === "overview" || section === "workspaces") {
      void loadWorkspaces();
    }
  }, [loadWorkspaces, section]);

  React.useEffect(() => {
    if (section === "ai-usage") {
      void loadByokWorkspaces();
    }
  }, [loadByokWorkspaces, section]);

  const isByokWorkspaceSearchPending =
    isLoadingByokWorkspaces || byokWorkspaceSearch !== debouncedByokWorkspaceSearch;

  const effectiveByokWorkspaceId = React.useMemo(() => {
    if (byokWorkspacesError || byokWorkspaces.length === 0) return "";
    return byokWorkspaces.some((ws) => ws.id === selectedByokWorkspaceId)
      ? selectedByokWorkspaceId
      : byokWorkspaces[0].id;
  }, [byokWorkspaces, byokWorkspacesError, selectedByokWorkspaceId]);

  React.useEffect(() => {
    if (isLoadingByokWorkspaces || byokWorkspacesError) return;
    if (selectedByokWorkspaceId !== effectiveByokWorkspaceId) {
      setSelectedByokWorkspaceId(effectiveByokWorkspaceId);
    }
  }, [
    byokWorkspacesError,
    effectiveByokWorkspaceId,
    isLoadingByokWorkspaces,
    selectedByokWorkspaceId,
  ]);

  const handleRefreshAll = () => {
    const tasks: Array<Promise<void>> = [];
    if (section === "all" || section === "overview" || section === "ai-usage") {
      tasks.push(loadKillSwitch());
    }
    if (section === "all" || section === "overview" || section === "security") {
      tasks.push(loadSecurityOverview());
    }
    if (section === "all" || section === "overview" || section === "users") {
      tasks.push(loadUsers());
    }
    if (section === "all" || section === "overview" || section === "workspaces") {
      tasks.push(loadWorkspaces());
    }
    if (section === "ai-usage") {
      tasks.push(loadByokWorkspaces());
    }
    void Promise.all(tasks);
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

  const isAnyLoading =
    ((section === "all" || section === "overview" || section === "ai-usage") && isLoadingKillSwitch) ||
    ((section === "all" || section === "overview" || section === "security") && isLoadingSecurity) ||
    ((section === "all" || section === "overview" || section === "users") && isLoadingUsers) ||
    ((section === "all" || section === "overview" || section === "workspaces") && isLoadingWorkspaces) ||
    (section === "ai-usage" && isLoadingByokWorkspaces);

  const meta = SECTION_META[section];

  const handleLockIncidentUser = (user: { id: string; email: string; fullName: string }) => {
    setPendingAction({
      kind: "user-status",
      user,
      nextStatus: "LOCKED",
    });
  };

  const overviewStats = [
    {
      label: "AI services",
      value: isLoadingKillSwitch ? "—" : killSwitch?.isAiDisabled ? "Disabled" : "Active",
      meta: killSwitch?.isAiDisabled ? "Kill-switch engaged" : "Accepting requests",
      statusColor: killSwitch?.isAiDisabled ? "bg-red-600" : "bg-emerald-600",
      to: ROUTES.SYSTEM_ADMIN_AI_USAGE,
      linkLabel: "Open AI governance",
    },
    {
      label: "Users",
      value: isLoadingUsers ? "—" : String(usersTotal),
      meta: "Platform accounts",
      statusColor: null,
      to: ROUTES.SYSTEM_ADMIN_USERS,
      linkLabel: "Manage users",
    },
    {
      label: "Workspaces",
      value: isLoadingWorkspaces ? "—" : String(workspacesTotal),
      meta: "Registered workspaces",
      statusColor: null,
      to: ROUTES.SYSTEM_ADMIN_WORKSPACES,
      linkLabel: "Manage workspaces",
    },
    {
      label: "Prompt firewall",
      value: isLoadingSecurity
        ? "—"
        : securityOverview?.firewall.reachable
          ? "Online"
          : securityOverview?.firewall.configured
            ? "Unreachable"
            : "Not configured",
      meta:
        securityOverview?.firewall.metrics != null
          ? `${securityOverview.firewall.metrics.blockedInjections} blocked injections`
          : "No telemetry",
      statusColor: securityOverview?.firewall.reachable ? "bg-emerald-600" : "bg-amber-500",
      to: ROUTES.SYSTEM_ADMIN_SECURITY,
      linkLabel: "Open Security & SOC",
    },
  ];

  return (
    <div className="mx-auto max-w-6xl space-y-6 pb-12">
      <PageHeader
        eyebrow={meta.eyebrow}
        title={meta.title}
        description={meta.description}
        actions={
          section !== "audit-logs" && section !== "security" ? (
            <Button type="button" variant="outline" size="sm" onClick={handleRefreshAll} disabled={isAnyLoading}>
              <RefreshCw className="mr-1.5 h-3.5 w-3.5" strokeWidth={1.5} />
              Refresh
            </Button>
          ) : undefined
        }
      />

      {section === "overview" && (
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {overviewStats.map((stat) => (
              <div
                key={stat.label}
                className="flex flex-col justify-between rounded-xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800/80 dark:bg-neutral-950"
              >
                <div>
                  <div className="flex items-center justify-between">
                    <p className="text-sm text-neutral-500 dark:text-neutral-400">{stat.label}</p>
                    {stat.statusColor && (
                      <span className={`h-1.5 w-1.5 rounded-full ${stat.statusColor}`} aria-hidden="true" />
                    )}
                  </div>
                  <p className="mt-2 text-2xl font-medium tracking-tight text-neutral-950 tabular-nums dark:text-neutral-50">
                    {stat.value}
                  </p>
                  <p className="mt-1 text-xs text-neutral-500 tabular-nums dark:text-neutral-400">
                    {stat.meta}
                  </p>
                </div>
                <Link
                  to={stat.to}
                  className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-neutral-600 transition-colors hover:text-neutral-950 dark:text-neutral-400 dark:hover:text-neutral-50"
                >
                  {stat.linkLabel}
                  <ArrowRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                </Link>
              </div>
            ))}
          </div>

          <AiUsageCostCard />
        </div>
      )}

      {(section === "all" || section === "ai-usage") && (
        <AiKillSwitchCard
          killSwitch={killSwitch}
          maintenanceMessageInput={maintenanceMessageInput}
          isLoading={isLoadingKillSwitch}
          error={killSwitchError}
          onMaintenanceMessageChange={setMaintenanceMessageInput}
          onRetry={() => void loadKillSwitch()}
          onRequestToggle={(nextDisabled) => setPendingAction({ kind: "kill-switch", nextDisabled })}
        />
      )}

      {(section === "all" || section === "security") && (
        <SecuritySocCard
          securityOverview={securityOverview}
          isLoading={isLoadingSecurity}
          error={securityError}
          isSubmittingAction={isSubmittingAction}
          onRetry={() => void loadSecurityOverview()}
          onPanicRevoke={handlePanicRevoke}
        />
      )}

      {(section === "all" || section === "ai-usage") && <AiUsageCostCard />}

      {section === "ai-usage" && (
        <section className="space-y-4 rounded-xl border border-neutral-200/80 bg-white p-5 dark:border-neutral-800/80 dark:bg-neutral-950">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="min-w-0">
              <h2 className="text-base font-medium text-neutral-950 dark:text-neutral-50">
                Workspace BYOK LLM keys
              </h2>
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                Select a workspace to configure, test, or remove its Bring-Your-Own-Key LLM credentials.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center lg:shrink-0">
              <input
                type="search"
                aria-label="Filter BYOK workspaces"
                value={byokWorkspaceSearch}
                onChange={(event) => setByokWorkspaceSearch(event.target.value)}
                placeholder="Search workspaces…"
                className="h-9 w-full rounded-md border border-neutral-200/80 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-400 sm:w-48 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
              />
              <select
                aria-label="Select workspace for BYOK LLM configuration"
                value={effectiveByokWorkspaceId}
                onChange={(event) => setSelectedByokWorkspaceId(event.target.value)}
                disabled={isByokWorkspaceSearchPending || byokWorkspaces.length === 0}
                className="h-9 w-full max-w-full rounded-md border border-neutral-200/80 bg-white px-3 text-sm text-neutral-900 focus:outline-none focus:ring-2 focus:ring-neutral-400 sm:w-56 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100"
              >
                {byokWorkspaces.length === 0 ? (
                  <option value="">
                    {isLoadingByokWorkspaces
                      ? "Loading workspaces…"
                      : byokWorkspacesError
                        ? "Unable to load workspaces"
                        : "No workspaces available"}
                  </option>
                ) : (
                  byokWorkspaces.map((ws) => (
                    <option key={ws.id} value={ws.id}>
                      {ws.name}
                    </option>
                  ))
                )}
              </select>
            </div>
          </div>
          {!byokWorkspacesError && byokWorkspacesTotal > byokWorkspaces.length ? (
            <p className="text-xs text-neutral-500 dark:text-neutral-400">
              Showing {byokWorkspaces.length} of {byokWorkspacesTotal} workspaces — refine search to narrow results.
            </p>
          ) : null}
          {byokWorkspacesError ? (
            <div
              role="alert"
              className="flex flex-col gap-3 rounded-lg border border-red-200/80 bg-red-50/70 p-4 text-xs text-red-700 sm:flex-row sm:items-center sm:justify-between dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              <span>{byokWorkspacesError}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void loadByokWorkspaces()}
              >
                Retry
              </Button>
            </div>
          ) : isByokWorkspaceSearchPending ? (
            <p
              role="status"
              aria-live="polite"
              className="rounded-lg border border-neutral-200/80 bg-neutral-50/70 p-4 text-xs text-neutral-500 dark:border-neutral-800 dark:bg-neutral-900/50 dark:text-neutral-400"
            >
              Updating workspace selection…
            </p>
          ) : effectiveByokWorkspaceId ? (
            <WorkspaceLlmVaultSection
              key={effectiveByokWorkspaceId}
              workspaceId={effectiveByokWorkspaceId}
            />
          ) : null}
        </section>
      )}

      {(section === "all" || section === "security") && (
        <SecurityIncidentsCard onLockUser={handleLockIncidentUser} />
      )}

      {section === "audit-logs" && <SystemAuditLogsCard />}

      {(section === "all" || section === "users") && (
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
      )}

      {(section === "all" || section === "workspaces") && (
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
      )}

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
