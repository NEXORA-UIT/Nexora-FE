import * as React from "react";
import { AlertTriangle, Loader2, Power, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AiKillSwitchStatus } from "@/types";
import { formatDateTime } from "./formatters";

export interface AiKillSwitchCardProps {
  killSwitch: AiKillSwitchStatus | null;
  maintenanceMessageInput: string;
  isLoading: boolean;
  error: string | null;
  onMaintenanceMessageChange: (value: string) => void;
  onRetry: () => void;
  onRequestToggle: (nextDisabled: boolean) => void;
}

export const AiKillSwitchCard: React.FC<AiKillSwitchCardProps> = ({
  killSwitch,
  maintenanceMessageInput,
  isLoading,
  error,
  onMaintenanceMessageChange,
  onRetry,
  onRequestToggle,
}) => {
  return (
    <section
      aria-labelledby="ai-kill-switch-heading"
      className="rounded-xl border border-neutral-200/80 bg-white p-6 dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div
            className={
              killSwitch?.isAiDisabled
                ? "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-red-200/80 bg-red-50/70 text-red-600 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-400"
                : "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300"
            }
          >
            <ShieldAlert className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h2
                id="ai-kill-switch-heading"
                className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50"
              >
                AI Emergency Kill-Switch
              </h2>
              {!isLoading && !error && killSwitch && (
                <Badge
                  variant={killSwitch.isAiDisabled ? "error" : "success"}
                  size="md"
                  data-testid="ai-kill-switch-badge"
                >
                  {killSwitch.isAiDisabled ? "DISABLED" : "ACTIVE"}
                </Badge>
              )}
            </div>
            <p className="mt-1 max-w-xl text-sm leading-relaxed text-neutral-500 dark:text-neutral-400">
              Immediately halt or restore all outbound AI Agent and Knowledge Base RAG operations
              across the entire platform.
            </p>
            {killSwitch?.updatedAt && (
              <p className="mt-2 text-xs tabular-nums text-neutral-400 dark:text-neutral-500">
                Last updated {formatDateTime(killSwitch.updatedAt)}
              </p>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {isLoading ? (
            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading status...
            </div>
          ) : error ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : killSwitch ? (
            <Button
              type="button"
              variant={killSwitch.isAiDisabled ? "primary" : "destructive"}
              size="sm"
              onClick={() => onRequestToggle(!killSwitch.isAiDisabled)}
            >
              <Power className="mr-1.5 h-3.5 w-3.5" />
              {killSwitch.isAiDisabled ? "Re-enable AI Services" : "Disable AI Services"}
            </Button>
          ) : null}
        </div>
      </div>

      {error && (
        <div
          role="alert"
          className="mt-4 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
        >
          <AlertTriangle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!isLoading && !error && killSwitch && (
        <div className="mt-4 border-t border-neutral-100 pt-4 dark:border-neutral-800/80">
          <Input
            label="Maintenance notice (optional)"
            placeholder="e.g., AI features temporarily paused due to provider incident"
            value={maintenanceMessageInput}
            maxLength={500}
            onChange={(e) => onMaintenanceMessageChange(e.target.value)}
            helperText="Included in the error message returned to users while AI services are disabled (max 500 characters)."
          />
        </div>
      )}
    </section>
  );
};
