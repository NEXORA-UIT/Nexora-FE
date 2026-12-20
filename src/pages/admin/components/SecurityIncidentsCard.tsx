import { useState } from "react";
import { ShieldAlert, Lock, RefreshCw } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { systemAdminApi } from "@/apis/system-admin.api";
import type { SecurityIncidentItem } from "@/types";
import { Button } from "@/components/ui/button";

interface SecurityIncidentsCardProps {
  onLockUser?: (user: { id: string; email: string; fullName: string }) => void;
}

const SEVERITY_BADGE_CLASSES: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-700 border-red-200 dark:bg-red-950/50 dark:text-red-300 dark:border-red-900",
  HIGH: "bg-amber-100 text-amber-800 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900",
  MEDIUM: "bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700",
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

export function SecurityIncidentsCard({ onLockUser }: SecurityIncidentsCardProps) {
  const [incidentType, setIncidentType] = useState("");
  const [severity, setSeverity] = useState("");

  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ["system-admin", "security-incidents", incidentType, severity],
    queryFn: () =>
      systemAdminApi.listSecurityIncidents({
        page: 1,
        limit: 20,
        incidentType: incidentType || undefined,
        severity: severity || undefined,
      }),
  });

  const items: SecurityIncidentItem[] = data?.items ?? [];

  return (
    <section
      aria-label="Security Incidents"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          <ShieldAlert className="h-5 w-5 text-red-600 dark:text-red-400" />
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              SOC Security Incident Log
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Sanitized audit log of firewall blocks, DLP redactions, canary leaks, and panic revokes.
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            aria-label="Filter incident type"
            value={incidentType}
            onChange={(e) => setIncidentType(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
            onChange={(e) => setSeverity(e.target.value)}
            className="rounded-md border border-slate-200 bg-white px-2.5 py-1.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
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
        <p className="py-6 text-center text-sm text-slate-500">Loading security incidents…</p>
      ) : items.length === 0 ? (
        <p className="py-6 text-center text-sm text-slate-500">
          No security incidents match the current filter.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <th className="py-2 pr-3 font-medium">Time</th>
                <th className="py-2 pr-3 font-medium">Type</th>
                <th className="py-2 pr-3 font-medium">Severity</th>
                <th className="py-2 pr-3 font-medium">User</th>
                <th className="py-2 pr-3 font-medium">Summary</th>
                <th className="py-2 text-right font-medium">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {items.map((item) => {
                const canLock =
                  Boolean(onLockUser) &&
                  Boolean(item.user) &&
                  item.user?.status === "ACTIVE";
                return (
                  <tr key={item.id}>
                    <td className="whitespace-nowrap py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {new Date(item.createdAt).toLocaleString()}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3 font-medium text-slate-800 dark:text-slate-200">
                      {item.incidentType}
                    </td>
                    <td className="whitespace-nowrap py-2.5 pr-3">
                      <span
                        className={`inline-flex rounded-full border px-2 py-0.5 text-[11px] font-medium ${
                          SEVERITY_BADGE_CLASSES[item.severity] ?? SEVERITY_BADGE_CLASSES.MEDIUM
                        }`}
                      >
                        {item.severity}
                      </span>
                    </td>
                    <td className="py-2.5 pr-3 text-slate-700 dark:text-slate-300">
                      {item.user ? (
                        <div>
                          <div className="font-medium">{item.user.fullName}</div>
                          <div className="text-[11px] text-slate-500">{item.user.email}</div>
                        </div>
                      ) : (
                        <span className="text-slate-400">System</span>
                      )}
                    </td>
                    <td className="max-w-md py-2.5 pr-3 text-slate-600 dark:text-slate-300">
                      {item.summary}
                    </td>
                    <td className="whitespace-nowrap py-2.5 text-right">
                      {canLock && item.user ? (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="border-red-200 text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-300"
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
                        <span className="text-[11px] font-medium text-slate-400">Locked</span>
                      ) : (
                        <span className="text-[11px] text-slate-400">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
