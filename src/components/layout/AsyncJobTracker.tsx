import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Loader2,
  XCircle,
  Ban,
  ArrowRight,
} from "lucide-react";
import { toast } from "sonner";
import { jobsApi, type AsyncJobItem } from "@/apis/jobs.api";
import { ROUTES } from "@/constants/routes";
import { useRealtime } from "@/providers/realtime-hooks";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { getUserFacingApiError } from "@/utils/api-error-message";

const JOB_LABELS: Record<string, string> = {
  WIKI_CONVERT: "Converting file to Wiki",
  AUTO_WIKI_DIFF: "Generating Wiki update",
  WIKI_REINDEX: "Indexing Wiki page",
  WIKI_STALE_CHECK: "Checking outdated docs",
  SRS_TO_SPRINT_PLAN: "Generating Sprint plan",
};

function getJobLabel(type: string): string {
  return JOB_LABELS[type] ?? "Background task";
}

function isActiveStatus(status: AsyncJobItem["status"]): boolean {
  return status === "QUEUED" || status === "RUNNING";
}

export const AsyncJobTracker: React.FC = () => {
  const navigate = useNavigate();
  const { client } = useRealtime();
  const activeWorkspaceId = useWorkspaceStore((state) => state.activeWorkspaceId);
  const currentUserId = useAuthStore((state) => state.user?.id ?? null);
  const reqSeqRef = React.useRef(0);

  const [jobs, setJobs] = React.useState<AsyncJobItem[]>([]);
  const [isOpen, setIsOpen] = React.useState(false);
  const [cancellingIds, setCancellingIds] = React.useState<string[]>([]);

  const loadJobs = React.useCallback(async () => {
    if (!activeWorkspaceId) {
      setJobs([]);
      return;
    }
    const seq = ++reqSeqRef.current;
    try {
      const items = await jobsApi.listJobs({
        workspaceId: activeWorkspaceId,
        limit: 10,
      });
      if (seq !== reqSeqRef.current) return;
      setJobs(items);
    } catch {
      // Quietly ignore background tracker fetch failures
    }
  }, [activeWorkspaceId]);

  React.useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  React.useEffect(() => {
    if (!client || !activeWorkspaceId) return;
    const unsubscribeWorkspace = client.subscribeWorkspace(activeWorkspaceId);
    const unsubscribe = client.onEvent((event) => {
      if (event.event !== "AI_JOB_UPDATED") return;
      void loadJobs();
    });
    return () => {
      unsubscribe();
      unsubscribeWorkspace();
    };
  }, [client, activeWorkspaceId, loadJobs]);

  const hasActiveJobs = jobs.some((j) => isActiveStatus(j.status));
  React.useEffect(() => {
    if (!hasActiveJobs || !activeWorkspaceId) return;
    const timer = window.setInterval(() => {
      void loadJobs();
    }, 5000);
    return () => window.clearInterval(timer);
  }, [hasActiveJobs, activeWorkspaceId, loadJobs]);

  const handleCancel = async (jobId: string) => {
    setCancellingIds((prev) => (prev.includes(jobId) ? prev : [...prev, jobId]));
    try {
      const updated = await jobsApi.cancelJob(jobId);
      setJobs((prev) =>
        prev.map((j) => (j.id === jobId ? { ...j, ...updated, status: "CANCELLED" } : j))
      );
      toast.success("Task cancelled.");
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Could not cancel task."));
      void loadJobs();
    } finally {
      setCancellingIds((prev) => prev.filter((id) => id !== jobId));
    }
  };

  if (jobs.length === 0) return null;

  const activeCount = jobs.filter((j) => isActiveStatus(j.status)).length;
  const pillLabel =
    activeCount > 0
      ? `${activeCount} job${activeCount === 1 ? "" : "s"} running`
      : "Tasks";

  return (
    <div className="fixed bottom-16 right-4 z-40 sm:bottom-5 sm:right-5">
      {isOpen && (
        <div
          role="region"
          aria-label="Background jobs"
          className="mb-2 w-80 overflow-hidden rounded-2xl border border-neutral-200 bg-white shadow-xl"
        >
          <div className="flex items-center justify-between border-b border-neutral-100 px-3.5 py-2.5">
            <span className="text-xs font-bold text-neutral-900">Background tasks</span>
            <button
              type="button"
              onClick={() => setIsOpen(false)}
              className="rounded p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              aria-label="Collapse tasks"
            >
              <ChevronDown className="h-3.5 w-3.5" />
            </button>
          </div>

          <ul className="max-h-72 divide-y divide-neutral-100 overflow-y-auto">
            {jobs.map((job) => {
              const active = isActiveStatus(job.status);
              const pct = Math.max(0, Math.min(100, Math.round(job.progress ?? 0)));
              const isCancelling = cancellingIds.includes(job.id);
              const pageId = job.resultJson?.pageId;

              return (
                <li key={job.id} className="space-y-2 px-3.5 py-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-2">
                      {active ? (
                        <Loader2
                          className="h-3.5 w-3.5 shrink-0 animate-spin text-primary-600"
                          aria-hidden="true"
                        />
                      ) : job.status === "COMPLETED" ? (
                        <CheckCircle2
                          className="h-3.5 w-3.5 shrink-0 text-emerald-600"
                          aria-hidden="true"
                        />
                      ) : job.status === "CANCELLED" ? (
                        <Ban
                          className="h-3.5 w-3.5 shrink-0 text-neutral-400"
                          aria-hidden="true"
                        />
                      ) : (
                        <XCircle
                          className="h-3.5 w-3.5 shrink-0 text-error-600"
                          aria-hidden="true"
                        />
                      )}
                      <span className="truncate text-xs font-medium text-neutral-800">
                        {getJobLabel(job.type)}
                      </span>
                    </div>

                    {active ? (
                      <span className="shrink-0 text-[11px] font-semibold tabular-nums text-primary-700">
                        {pct}%
                      </span>
                    ) : (
                      <span className="shrink-0 text-[10px] font-medium capitalize text-neutral-500">
                        {job.status.toLowerCase()}
                      </span>
                    )}
                  </div>

                  {active && (
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-primary-600 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}

                  {active && (!job.createdBy || job.createdBy === currentUserId) && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        disabled={isCancelling}
                        onClick={() => void handleCancel(job.id)}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-neutral-500 hover:text-error-600 disabled:opacity-50"
                      >
                        {isCancelling && <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />}
                        Cancel
                      </button>
                    </div>
                  )}

                  {job.status === "COMPLETED" && (pageId || job.resultJson?.proposalId) && (
                    <div className="flex justify-end">
                      <button
                        type="button"
                        onClick={() => {
                          setIsOpen(false);
                          if (pageId) {
                            const params = new URLSearchParams();
                            if (job.resultJson?.proposalId) {
                              params.set("proposalId", job.resultJson.proposalId);
                            }
                            const qs = params.toString();
                            navigate(
                              `${ROUTES.WIKI_PAGES}/${encodeURIComponent(pageId)}${qs ? `?${qs}` : ""}`
                            );
                          } else {
                            navigate(ROUTES.KNOWLEDGE_BASE);
                          }
                        }}
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-primary-700 hover:text-primary-800"
                      >
                        View result
                        <ArrowRight className="h-3 w-3" aria-hidden="true" />
                      </button>
                    </div>
                  )}
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <button
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        className="inline-flex items-center gap-2 rounded-full border border-neutral-200 bg-white px-3.5 py-2 text-xs font-semibold text-neutral-800 shadow-lg transition hover:border-primary-300 hover:bg-neutral-50"
      >
        {activeCount > 0 ? (
          <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-600" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
        )}
        <span className="tabular-nums">{pillLabel}</span>
        {isOpen ? (
          <ChevronDown className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
        ) : (
          <ChevronUp className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
        )}
      </button>
    </div>
  );
};
