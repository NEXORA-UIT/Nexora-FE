import { Activity } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { systemAdminApi } from "@/apis/system-admin.api";

function formatNumber(n: number): string {
  return n.toLocaleString();
}

function formatUsd(n: number): string {
  return `$${n.toFixed(4)}`;
}

export function AiUsageCostCard() {
  const { data, isLoading } = useQuery({
    queryKey: ["system-admin", "ai-usage-summary"],
    queryFn: () => systemAdminApi.getAiUsageSummary(),
  });

  return (
    <section
      aria-label="AI Token and Cost Summary"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-800 dark:bg-slate-900"
    >
      <div className="mb-4 flex items-center gap-2.5">
        <Activity className="h-5 w-5 text-indigo-600 dark:text-indigo-400" />
        <div>
          <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            AI Token &amp; Cost Summary
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Aggregated LLM token usage and estimated spend across the platform.
          </p>
        </div>
      </div>

      {isLoading || !data ? (
        <p className="py-4 text-sm text-slate-500">Loading usage metrics…</p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Last 24 Hours
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-500">Requests</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatNumber(data.last24h.requestCount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Tokens</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatNumber(
                    data.last24h.totalPromptTokens + data.last24h.totalCompletionTokens
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Cost</div>
                <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {formatUsd(data.last24h.totalEstimatedCostUsd)}
                </div>
              </div>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 dark:border-slate-800 dark:bg-slate-800/50">
            <div className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Last 7 Days
            </div>
            <div className="grid grid-cols-3 gap-3 text-sm">
              <div>
                <div className="text-xs text-slate-500">Requests</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatNumber(data.last7d.requestCount)}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Tokens</div>
                <div className="font-semibold text-slate-900 dark:text-slate-100">
                  {formatNumber(
                    data.last7d.totalPromptTokens + data.last7d.totalCompletionTokens
                  )}
                </div>
              </div>
              <div>
                <div className="text-xs text-slate-500">Est. Cost</div>
                <div className="font-semibold text-indigo-700 dark:text-indigo-300">
                  {formatUsd(data.last7d.totalEstimatedCostUsd)}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
