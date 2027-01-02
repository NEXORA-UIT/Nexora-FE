import { Activity } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { systemAdminApi } from "@/apis/system-admin.api";
import { Button } from "@/components/ui/button";
import { getUserFacingApiError } from "@/utils/api-error-message";

function formatNumber(n: number): string {
  return n.toLocaleString();
}

function formatUsd(n: number): string {
  return `$${n.toFixed(4)}`;
}

export function AiUsageCostCard() {
  const { data, isLoading, isError, error, refetch } = useQuery({
    queryKey: ["system-admin", "ai-usage-summary"],
    queryFn: () => systemAdminApi.getAiUsageSummary(),
  });

  return (
    <section
      aria-label="AI Token and Cost Summary"
      className="rounded-xl border border-neutral-200/80 bg-white p-6 dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="mb-5 flex items-start gap-3.5">
        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
          <Activity className="h-4 w-4" strokeWidth={1.75} />
        </div>
        <div>
          <h2 className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50">
            AI Token &amp; Cost Summary
          </h2>
          <p className="mt-0.5 text-sm text-neutral-500 dark:text-neutral-400">
            Aggregated LLM token usage and estimated spend across the platform.
          </p>
        </div>
      </div>

      {isLoading ? (
        <p className="py-6 text-sm text-neutral-500 dark:text-neutral-400">Loading usage metrics…</p>
      ) : isError || !data ? (
        <div role="alert" className="py-4">
          <p className="text-sm text-red-600 dark:text-red-400">
            {getUserFacingApiError(error, "Failed to load AI usage metrics.")}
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
      ) : (
        <>
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="rounded-lg border border-neutral-200/80 bg-neutral-50/40 p-5 dark:border-neutral-800/80 dark:bg-neutral-900/50">
              <div className="mb-3.5 flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <span>Last 24 hours</span>
                {(data.last24h.estimatedRequestCount ?? 0) > 0 ? (
                  <span
                    title="Token counts and cost for these requests were estimated because the upstream provider did not return exact usage telemetry."
                    className="cursor-help rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  >
                    Includes {formatNumber(data.last24h.estimatedRequestCount ?? 0)} estimated
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Requests</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatNumber(data.last24h.requestCount)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Tokens</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatNumber(
                      data.last24h.totalPromptTokens + data.last24h.totalCompletionTokens
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Est. cost</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatUsd(data.last24h.totalEstimatedCostUsd)}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-lg border border-neutral-200/80 bg-neutral-50/40 p-5 dark:border-neutral-800/80 dark:bg-neutral-900/50">
              <div className="mb-3.5 flex items-center justify-between text-xs font-medium text-neutral-500 dark:text-neutral-400">
                <span>Last 7 days</span>
                {(data.last7d.estimatedRequestCount ?? 0) > 0 ? (
                  <span
                    title="Token counts and cost for these requests were estimated because the upstream provider did not return exact usage telemetry."
                    className="cursor-help rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300"
                  >
                    Includes {formatNumber(data.last7d.estimatedRequestCount ?? 0)} estimated
                  </span>
                ) : null}
              </div>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Requests</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatNumber(data.last7d.requestCount)}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Tokens</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatNumber(
                      data.last7d.totalPromptTokens + data.last7d.totalCompletionTokens
                    )}
                  </div>
                </div>
                <div>
                  <div className="text-xs text-neutral-500 dark:text-neutral-400">Est. cost</div>
                  <div className="mt-1 text-lg font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50">
                    {formatUsd(data.last7d.totalEstimatedCostUsd)}
                  </div>
                </div>
              </div>
            </div>
          </div>
          {(data.last24h.estimatedRequestCount ?? 0) > 0 ||
          (data.last7d.estimatedRequestCount ?? 0) > 0 ? (
            <p className="mt-3 text-[11px] text-neutral-500 dark:text-neutral-400">
              Estimated requests use fallback token estimation when upstream provider usage metadata
              is unavailable.
            </p>
          ) : null}
        </>
      )}
    </section>
  );
}
