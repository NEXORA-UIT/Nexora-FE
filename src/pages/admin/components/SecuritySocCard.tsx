import * as React from "react";
import { AlertTriangle, KeyRound, Loader2, ShieldCheck } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { SecurityOverviewResponse } from "@/types";

const PANIC_REVOKE_CONFIRM_TEXT = "REVOKE_ALL";

export interface SecuritySocCardProps {
  securityOverview: SecurityOverviewResponse | null;
  isLoading: boolean;
  error: string | null;
  isSubmittingAction: boolean;
  onRetry: () => void;
  onPanicRevoke: () => Promise<boolean>;
}

export const SecuritySocCard: React.FC<SecuritySocCardProps> = ({
  securityOverview,
  isLoading,
  error,
  isSubmittingAction,
  onRetry,
  onPanicRevoke,
}) => {
  const [isPanicDialogOpen, setIsPanicDialogOpen] = React.useState(false);
  const [confirmInput, setConfirmInput] = React.useState("");

  const handleDialogOpenChange = (open: boolean) => {
    if (!open && isSubmittingAction) return;
    setIsPanicDialogOpen(open);
    if (!open) {
      setConfirmInput("");
    }
  };

  const handleConfirmPanicRevoke = async () => {
    if (confirmInput !== PANIC_REVOKE_CONFIRM_TEXT || isSubmittingAction) return;
    const succeeded = await onPanicRevoke();
    if (succeeded) {
      setIsPanicDialogOpen(false);
      setConfirmInput("");
    }
  };

  const firewallConfigured = Boolean(securityOverview?.firewall.configured);
  const firewallReachable = Boolean(securityOverview?.firewall.reachable);
  const metrics = securityOverview?.firewall.metrics ?? null;
  const showFirewallCounters = firewallConfigured && metrics !== null;

  const firewallBadgeLabel = !firewallConfigured
    ? "Not Configured"
    : firewallReachable
      ? "Firewall Online"
      : "Firewall Offline";

  const firewallBadgeVariant = !firewallConfigured
    ? "secondary"
    : firewallReachable
      ? "success"
      : "error";

  const formatMetric = (value: number | undefined): string => {
    if (!showFirewallCounters) return "—";
    return String(Number(value ?? 0));
  };

  return (
    <section
      aria-labelledby="soc-security-heading"
      className="rounded-xl border border-neutral-200/80 bg-white p-6 dark:border-neutral-800/80 dark:bg-neutral-950"
    >
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex items-start gap-3.5">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50 text-neutral-600 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-300">
            <ShieldCheck className="h-4 w-4" strokeWidth={1.75} />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2
                id="soc-security-heading"
                className="text-[15px] font-medium tracking-tight text-neutral-900 dark:text-neutral-50"
              >
                Security &amp; Vault (SOC)
              </h2>
              {!isLoading && !error && securityOverview && (
                <>
                  <Badge
                    variant={firewallBadgeVariant}
                    size="md"
                    data-testid="firewall-status-badge"
                  >
                    {firewallBadgeLabel}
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
            <p className="mt-1 text-sm text-neutral-600 dark:text-neutral-400">
              Live Prompt Firewall telemetry, credential vault health, and emergency
              integration token revocation.
            </p>
            {!isLoading && !error && securityOverview && (
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <Badge
                  variant={securityOverview.vault.configured ? "success" : "secondary"}
                  size="sm"
                  data-testid="vault-configured-badge"
                >
                  Vault: {securityOverview.vault.configured ? "Configured" : "Not Configured"}
                </Badge>
                <Badge
                  variant={securityOverview.vault.healthy ? "success" : "error"}
                  size="sm"
                  data-testid="vault-health-badge"
                >
                  Vault: {securityOverview.vault.healthy ? "Healthy" : "Unhealthy"}
                </Badge>
                <Badge
                  variant={securityOverview.gateway.litellmConfigured ? "success" : "secondary"}
                  size="sm"
                  data-testid="gateway-litellm-badge"
                >
                  LiteLLM: {securityOverview.gateway.litellmConfigured ? "Configured" : "Not Configured"}
                </Badge>
                <Badge
                  variant={
                    securityOverview.gateway.promptFirewallConfigured ? "success" : "secondary"
                  }
                  size="sm"
                  data-testid="gateway-firewall-badge"
                >
                  Gateway Firewall:{" "}
                  {securityOverview.gateway.promptFirewallConfigured
                    ? "Configured"
                    : "Not Configured"}
                </Badge>
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {isLoading ? (
            <div className="flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading telemetry...
            </div>
          ) : error ? (
            <Button type="button" variant="outline" size="sm" onClick={onRetry}>
              Retry
            </Button>
          ) : (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSubmittingAction}
              onClick={() => setIsPanicDialogOpen(true)}
            >
              <KeyRound className="mr-1.5 h-3.5 w-3.5" />
              Panic Revoke All Integration Tokens
            </Button>
          )}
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

      {!isLoading && !error && securityOverview && (
        <div className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-neutral-200/80 bg-neutral-200/80 sm:grid-cols-3 lg:grid-cols-6 dark:border-neutral-800/80 dark:bg-neutral-800/80">
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              Blocked injections
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-blocked-injections"
            >
              {formatMetric(metrics?.blockedInjections)}
            </div>
          </div>
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              Redacted secrets
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-redacted-secrets"
            >
              {formatMetric(metrics?.redactedSecrets)}
            </div>
          </div>
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              Canary alerts
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-canary-alerts"
            >
              {formatMetric(metrics?.canaryAlerts)}
            </div>
          </div>
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              Total scans
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-total-scans"
            >
              {formatMetric(metrics?.totalScans)}
            </div>
          </div>
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              GitHub tokens
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-github-tokens"
            >
              {securityOverview.tokens.activeGithubConnections}
            </div>
          </div>
          <div className="bg-white px-4 py-3.5 dark:bg-neutral-950">
            <div className="text-xs text-neutral-500 dark:text-neutral-400">
              OAuth tokens
            </div>
            <div
              className="mt-1.5 text-xl font-medium tabular-nums tracking-tight text-neutral-900 dark:text-neutral-50"
              data-testid="soc-oauth-tokens"
            >
              {securityOverview.tokens.activeOAuthAccounts}
            </div>
          </div>
        </div>
      )}

      <DialogRoot open={isPanicDialogOpen} onOpenChange={handleDialogOpenChange}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Revoke all integration tokens?</DialogTitle>
            <DialogDescription>
              This immediately clears all active GitHub and OAuth integration tokens across every
              workspace. Users will need to reconnect their accounts to restore access.
            </DialogDescription>
          </DialogHeader>
          <div className="py-2">
            <Input
              label={`Type ${PANIC_REVOKE_CONFIRM_TEXT} to confirm`}
              placeholder={PANIC_REVOKE_CONFIRM_TEXT}
              value={confirmInput}
              disabled={isSubmittingAction}
              onChange={(e) => setConfirmInput(e.target.value)}
              autoComplete="off"
              data-testid="panic-revoke-confirm-input"
            />
          </div>
          <DialogFooter className="gap-2 sm:gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSubmittingAction}
              onClick={() => handleDialogOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={confirmInput !== PANIC_REVOKE_CONFIRM_TEXT || isSubmittingAction}
              onClick={handleConfirmPanicRevoke}
            >
              {isSubmittingAction && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Revoke All Tokens
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </section>
  );
};
