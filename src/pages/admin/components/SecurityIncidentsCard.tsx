import { useState } from "react";
import { ChevronLeft, ChevronRight, ShieldAlert, ShieldCheck, Lock, RefreshCw } from "lucide-react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { systemAdminApi } from "@/apis/system-admin.api";
import type { SecurityIncidentItem } from "@/types";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { getUserFacingApiError } from "@/utils/api-error-message";

const PAGE_LIMIT = 20;

interface SecurityIncidentsCardProps {
  onLockUser?: (user: { id: string; email: string; fullName: string }) => void;
}

const SEVERITY_BADGE_CLASSES: Record<string, string> = {
  CRITICAL: "bg-red-50 text-red-700 border-red-200/80 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900/60",
  HIGH: "bg-amber-50 text-amber-800 border-amber-200/80 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900/60",
  MEDIUM: "bg-neutral-100 text-neutral-700 border-neutral-200/80 dark:bg-neutral-800 dark:text-neutral-300 dark:border-neutral-700",
};

const TYPE_OPTIONS = [
  { value: "", label: "All Types" },
  { value: "PROMPT_INJECTION", label: "Prompt Injection" },
  { value: "OUTPUT_DLP", label: "Output DLP" },
  { value: "CANARY_LEAK", label: "Canary Leak" },
  { value: "PANIC_REVOKE", label: "Panic Revoke" },
];

const SEVERITY_OPTIONS = [
  { value: "", label: "All Severities" },
  { value: "CRITICAL", label: "Critical" },
  { value: "HIGH", label: "High" },
  { value: "MEDIUM", label: "Medium" },
];

function isBypassActive(item: SecurityIncidentItem): boolean {
  if (!item.bypassExpiresAt) return false;
  return new Date(item.bypassExpiresAt).getTime() > Date.now();
}

function isBlockedIncident(item: SecurityIncidentItem): boolean {
  const action = item.actionTaken?.toUpperCase() ?? "";
  return action.includes("BLOCK") || item.incidentType === "PROMPT_INJECTION";
}

export function SecurityIncidentsCard({ onLockUser }: SecurityIncidentsCardProps) {
  const [incidentType, setIncidentType] = useState("");
  const [severity, setSeverity] = useState("");
  const [page, setPage] = useState(1);
  const [pendingBypassIncident, setPendingBypassIncident] =
    useState<SecurityIncidentItem | null>(null);
  const queryClient = useQueryClient();

  const { data, isLoading, isFetching, isError, error, refetch } = useQuery({
    queryKey: ["system-admin", "security-incidents", incidentType, severity, page],
    queryFn: () =>
      systemAdminApi.listSecurityIncidents({
        page,
        limit: PAGE_LIMIT,
        incidentType: incidentType || undefined,
        severity: severity || undefined,
      }),
  });

  const approveBypassMutation = useMutation({
    mutationFn: (incidentId: string) =>
      systemAdminApi.approveIncidentBypass(incidentId, { ttlMinutes: 15 }),
    onSuccess: () => {
      toast.success("15-minute bypass approved for this prompt.");
      void queryClient.invalidateQueries({
        queryKey: ["system-admin", "security-incidents"],
      });
    },
    onError: (err) => {
      toast.error(getUserFacingApiError(err, "Failed to approve bypass."));
    },
  });

  const revokeBypassMutation = useMutation({
    mutationFn: (incidentId: string) =>
      systemAdminApi.revokeIncidentBypass(incidentId),
    onSuccess: () => {
      toast.success("Bypass revoked.");
      void queryClient.invalidateQueries({
        queryKey: ["system-admin", "security-incidents"],
      });
    },
    onError: (err) => {
      toast.error(getUserFacingApiError(err, "Failed to revoke bypass."));
    },
  });

  const items: SecurityIncidentItem[] = data?.items ?? [];
  const total = data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <section
      aria-label="Security Incidents"
      className="rounded-xl border border-neutral-200/80 bg-white p-6 dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-start gap-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50">
              SOC Security Incident Log
            </h2>
            <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
              Sanitized audit log of firewall blocks, DLP redactions, canary leaks, and panic revokes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter incident type"
            value={incidentType}
            onChange={(e) => {
              setIncidentType(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-lg border border-neutral-200/80 bg-white px-2.5 text-xs text-neutral-700 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:focus:border-neutral-500"
          >
            {TYPE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter severity"
            value={severity}
            onChange={(e) => {
              setSeverity(e.target.value);
              setPage(1);
            }}
            className="h-8 rounded-lg border border-neutral-200/80 bg-white px-2.5 text-xs text-neutral-700 transition-colors focus:border-neutral-400 focus:outline-none dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200 dark:focus:border-neutral-500"
          >
            {SEVERITY_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw className={`mr-1.5 h-3.5 w-3.5 ${isFetching ? "animate-spin" : ""}`} />
            Refresh
          </Button>
        </div>
      </div>

      {isLoading ? (
        <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">Loading security incidents…</p>
      ) : isError ? (
        <div role="alert" className="py-6 text-center">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getUserFacingApiError(error, "Failed to load security incidents.")}
          </p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void refetch()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : items.length === 0 ? (
        <p className="py-8 text-center text-sm text-neutral-500 dark:text-neutral-400">
          No security incidents match the current filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200/80 text-neutral-500 dark:border-neutral-800/80 dark:text-neutral-400">
                <th className="py-2.5 pr-3 font-medium">Time</th>
                <th className="py-2.5 pr-3 font-medium">Type</th>
                <th className="py-2.5 pr-3 font-medium">Severity</th>
                <th className="py-2.5 pr-3 font-medium">User</th>
                <th className="py-2.5 pr-3 font-medium">Summary</th>
                <th className="py-2.5 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/80">
              {items.map((item) => {
                const canLock =
                  Boolean(onLockUser) &&
                  Boolean(item.user) &&
                  item.user?.status === "ACTIVE";
                const bypassActive = isBypassActive(item);
                const canApproveBypass = isBlockedIncident(item) && !bypassActive;
                const expiryLabel = item.bypassExpiresAt
                  ? new Date(item.bypassExpiresAt).toLocaleTimeString([], {
                      hour: "2-digit",
                      minute: "2-digit",
                    })
                  : null;
                return (
                  <tr key={item.id} className="transition-colors hover:bg-neutral-50/70 dark:hover:bg-neutral-900/50">
                    <td className="whitespace-nowrap py-3 pr-3 tabular-nums text-neutral-500 dark:text-neutral-400">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3 font-medium text-neutral-800 dark:text-neutral-200">
                      {item.incidentType}
                    </td>
                    <td className="whitespace-nowrap py-3 pr-3">
                      <span
                        className={`inline-flex rounded-md border px-2 py-0.5 text-[11px] font-medium ${
                          SEVERITY_BADGE_CLASSES[item.severity] ?? SEVERITY_BADGE_CLASSES.MEDIUM
                        }`}
                      >
                        {item.severity}
                      </span>
                    </td>
                    <td className="py-3 pr-3 text-neutral-700 dark:text-neutral-300">
                      {item.user ? (
                        <div>
                          <div className="font-medium text-neutral-900 dark:text-neutral-100">{item.user.fullName}</div>
                          <div className="text-[11px] text-neutral-500 dark:text-neutral-400">{item.user.email}</div>
                        </div>
                      ) : (
                        <span className="text-neutral-400 dark:text-neutral-500">System</span>
                      )}
                    </td>
                    <td className="max-w-md py-3 pr-3 text-neutral-600 dark:text-neutral-400">
                      {item.summary}
                    </td>
                    <td className="whitespace-nowrap py-3 text-right">
                      <div className="inline-flex flex-wrap items-center justify-end gap-2">
                        {bypassActive ? (
                          <>
                            <span
                              className="inline-flex items-center gap-1 rounded-md border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:border-emerald-900/60 dark:bg-emerald-950/50 dark:text-emerald-300"
                            >
                              <ShieldCheck className="h-3 w-3" />
                              Bypass active
                              {expiryLabel && (
                                <span className="font-normal tabular-nums text-emerald-600 dark:text-emerald-400">
                                  · until {expiryLabel}
                                </span>
                              )}
                            </span>
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={revokeBypassMutation.isPending}
                              onClick={() => revokeBypassMutation.mutate(item.id)}
                            >
                              Revoke
                            </Button>
                          </>
                        ) : canApproveBypass ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-emerald-200/80 text-emerald-700 hover:bg-emerald-50 dark:border-emerald-900/60 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                            onClick={() => setPendingBypassIncident(item)}
                          >
                            <ShieldCheck className="mr-1 h-3 w-3" />
                            Approve Bypass
                          </Button>
                        ) : null}
                        {canLock && item.user ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="border-red-200/80 text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:text-red-400 dark:hover:bg-red-950/50"
                            onClick={() =>
                              onLockUser?.({
                                id: item.user!.id,
                                email: item.user!.email,
                                fullName: item.user!.fullName,
                              })
                            }
                          >
                            <Lock className="mr-1 h-3 w-3" />
                            Lock User
                          </Button>
                        ) : item.user?.status === "LOCKED" ? (
                          <span className="text-[11px] font-medium text-neutral-400 dark:text-neutral-500">Locked</span>
                        ) : !bypassActive && !canApproveBypass ? (
                          <span className="text-[11px] text-neutral-400 dark:text-neutral-500">—</span>
                        ) : null}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {!isLoading && !isError && (
        <div className="mt-4 flex items-center justify-between border-t border-neutral-200/80 pt-3 text-xs text-neutral-500 dark:border-neutral-800/80 dark:text-neutral-400">
          <span className="tabular-nums">
            {total} {total === 1 ? "incident" : "incidents"} · Page {page} of {totalPages}
          </span>
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || isFetching}
              className="h-8 px-2.5"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              Prev
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages || isFetching}
              className="h-8 px-2.5"
            >
              Next
              <ChevronRight className="h-3.5 w-3.5" />
            </Button>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingBypassIncident)}
        onOpenChange={(open) => {
          if (!open) setPendingBypassIncident(null);
        }}
        title="Approve 15-minute false-positive bypass?"
        description="This creates a temporary 15-minute bypass scoped strictly to this exact prompt hash. The user will be able to retry the blocked request until the bypass expires or is revoked."
        confirmLabel="Approve Bypass"
        isLoading={approveBypassMutation.isPending}
        onConfirm={async () => {
          if (!pendingBypassIncident) return;
          await approveBypassMutation.mutateAsync(pendingBypassIncident.id);
        }}
      />
    </section>
  );
}
