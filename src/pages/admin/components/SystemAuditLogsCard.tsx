import * as React from "react";
import { ChevronLeft, ChevronRight, RefreshCw, ScrollText, Search } from "lucide-react";
import { systemAdminApi } from "@/apis/system-admin.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { SystemAuditLogItem } from "@/types";

const PAGE_LIMIT = 20;

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
}

function formatActor(item: SystemAuditLogItem): { primary: string; secondary?: string; title?: string } {
  if (!item.actor) {
    const raw = item.actorId || "System";
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(raw);
    return isUuid ? { primary: `${raw.slice(0, 8)}…`, title: raw } : { primary: raw };
  }
  if (typeof item.actor === "string") {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(item.actor);
    return isUuid ? { primary: `${item.actor.slice(0, 8)}…`, title: item.actor } : { primary: item.actor };
  }
  return {
    primary: item.actor.fullName || item.actor.email || item.actor.id,
    secondary: item.actor.fullName ? item.actor.email : undefined,
    title: item.actor.email || item.actor.id,
  };
}

function formatTarget(item: SystemAuditLogItem): string {
  if (item.target && item.target.trim().length > 0) return item.target;
  if (item.targetType && item.targetId) return `${item.targetType}:${item.targetId}`;
  if (item.targetType) return item.targetType;
  if (item.targetId) return item.targetId;
  return "—";
}

function formatDetails(details: SystemAuditLogItem["details"]): string {
  if (!details) return "—";
  if (typeof details === "string") return details;
  try {
    return JSON.stringify(details);
  } catch {
    return "—";
  }
}

export const SystemAuditLogsCard: React.FC = () => {
  const [logs, setLogs] = React.useState<SystemAuditLogItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [actionFilter, setActionFilter] = React.useState("");
  const [debouncedSearch, setDebouncedSearch] = React.useState("");
  const [debouncedAction, setDebouncedAction] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const requestIdRef = React.useRef(0);

  React.useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
      setDebouncedAction(actionFilter.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput, actionFilter]);

  const loadAuditLogs = React.useCallback(async () => {
    const requestId = ++requestIdRef.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await systemAdminApi.listAuditLogs({
        page,
        limit: PAGE_LIMIT,
        q: debouncedSearch || undefined,
        action: debouncedAction || undefined,
      });
      if (requestId !== requestIdRef.current) return;
      setLogs(data.items ?? []);
      setTotal(data.total ?? 0);
    } catch (err) {
      if (requestId !== requestIdRef.current) return;
      setError(getUserFacingApiError(err, "Failed to load system audit logs."));
    } finally {
      if (requestId === requestIdRef.current) {
        setIsLoading(false);
      }
    }
  }, [page, debouncedSearch, debouncedAction]);

  React.useEffect(() => {
    void loadAuditLogs();
  }, [loadAuditLogs]);

  const totalPages = Math.max(1, Math.ceil(total / PAGE_LIMIT));

  return (
    <section
      aria-label="System audit logs"
      className="rounded-xl border border-neutral-200/80 bg-white dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="flex flex-col gap-3 border-b border-neutral-200/80 p-5 sm:flex-row sm:items-center sm:justify-between dark:border-neutral-800/80">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-700 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <ScrollText className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <h2 className="text-base font-medium text-neutral-950 dark:text-neutral-50">
              System audit log
            </h2>
            <p className="text-sm text-neutral-500 dark:text-neutral-400">
              Immutable trail of administrative actions and platform governance events.
            </p>
          </div>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => void loadAuditLogs()}
          disabled={isLoading}
          className="gap-1.5"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${isLoading ? "animate-spin" : ""}`} />
          Refresh
        </Button>
      </div>

      <div className="flex flex-col gap-2 border-b border-neutral-200/80 px-5 py-3 sm:flex-row sm:flex-wrap sm:items-center dark:border-neutral-800/80">
        <div className="relative min-w-[220px] flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <Input
            value={searchInput}
            onChange={(event) => {
              setSearchInput(event.target.value);
              setPage(1);
            }}
            placeholder="Search actor, action, target, or details..."
            aria-label="Search audit logs"
            className="h-9 w-full pl-9"
          />
        </div>
        <Input
          value={actionFilter}
          onChange={(event) => {
            setActionFilter(event.target.value);
            setPage(1);
          }}
          placeholder="Filter by action (e.g. USER_LOCK)"
          aria-label="Filter audit logs by action"
          className="h-9 w-full sm:w-64"
        />
      </div>

      {error ? (
        <div className="p-6 text-center">
          <p className="text-sm text-red-600 dark:text-red-400">{error}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void loadAuditLogs()}
            className="mt-3"
          >
            Retry
          </Button>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200/80 bg-neutral-50/70 text-xs font-medium text-neutral-500 dark:border-neutral-800/80 dark:bg-neutral-900/50 dark:text-neutral-400">
                <th className="px-5 py-2.5">Timestamp</th>
                <th className="px-4 py-2.5">Actor</th>
                <th className="px-4 py-2.5">Action</th>
                <th className="px-4 py-2.5">Target</th>
                <th className="px-5 py-2.5">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-200/70 dark:divide-neutral-800/70">
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-neutral-500">
                    Loading audit logs…
                  </td>
                </tr>
              ) : logs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="px-5 py-10 text-center text-neutral-500">
                    No audit log entries found.
                  </td>
                </tr>
              ) : (
                logs.map((entry) => {
                  const actor = formatActor(entry);
                  const details = formatDetails(entry.details);
                  return (
                    <tr
                      key={entry.id}
                      className="align-top transition-colors hover:bg-neutral-50/60 dark:hover:bg-neutral-900/40"
                    >
                      <td className="whitespace-nowrap px-5 py-3 font-mono text-xs text-neutral-600 tabular-nums dark:text-neutral-400">
                        {formatTimestamp(entry.createdAt)}
                      </td>
                      <td className="px-4 py-3" title={actor.title}>
                        <div className="font-medium text-neutral-900 dark:text-neutral-100">
                          {actor.primary}
                        </div>
                        {actor.secondary ? (
                          <div className="text-xs text-neutral-500 dark:text-neutral-400">
                            {actor.secondary}
                          </div>
                        ) : null}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">
                        <span className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-xs font-medium text-neutral-800 dark:border-neutral-700 dark:bg-neutral-900 dark:text-neutral-200">
                          {entry.action}
                        </span>
                      </td>
                      <td className="px-4 py-3 font-mono text-xs text-neutral-700 dark:text-neutral-300">
                        {formatTarget(entry)}
                      </td>
                      <td
                        className="max-w-xs truncate px-5 py-3 font-mono text-xs text-neutral-600 dark:text-neutral-400"
                        title={details}
                      >
                        {details}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex items-center justify-between border-t border-neutral-200/80 px-5 py-3 text-xs text-neutral-500 dark:border-neutral-800/80 dark:text-neutral-400">
        <span className="tabular-nums">
          {total} {total === 1 ? "entry" : "entries"} · Page {page} of {totalPages}
        </span>
        <div className="flex items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1 || isLoading}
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
            disabled={page >= totalPages || isLoading}
            className="h-8 px-2.5"
          >
            Next
            <ChevronRight className="h-3.5 w-3.5" />
          </Button>
        </div>
      </div>
    </section>
  );
};
