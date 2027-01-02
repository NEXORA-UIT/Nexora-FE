import * as React from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Info,
  Link2Off,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { GitHubIcon, GoogleIcon } from "@/components/common/Icons";
import { authApi } from "@/apis/auth.api";
import { profileApi } from "@/apis/profile.api";
import { getUserFacingApiError } from "@/utils/api-error-message";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import { saveGitHubConnectState } from "@/utils/oauth-state";
import { ROUTES } from "@/constants/routes";
import type { UserProfile } from "@/types";

export interface ConnectedAccountsCardProps {
  user: UserProfile | null;
  onUserRefresh: (user: UserProfile) => void;
}

export const ConnectedAccountsCard: React.FC<ConnectedAccountsCardProps> = ({
  user,
  onUserRefresh,
}) => {
  const [isConnectingGitHub, setIsConnectingGitHub] = React.useState(false);
  const [isConfirmDisconnectOpen, setIsConfirmDisconnectOpen] = React.useState(false);
  const [isDisconnecting, setIsDisconnecting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const google = user?.oauthAccounts?.google;
  const github = user?.oauthAccounts?.github;
  const isGitHubConnected = Boolean(github?.connected);
  const hasRepoScope = Boolean(github?.connected && github.hasRepoScope);
  const githubScopes = github?.scopes ?? [];

  const handleConnectGitHub = async () => {
    setErrorMessage(null);
    setIsConnectingGitHub(true);
    try {
      const returnTo = `${ROUTES.SETTINGS}?tab=connections`;
      const { authorizationUrl, loginToken } = await authApi.startGitHubOAuth({
        mode: "connect_repo",
        returnTo,
      });
      if (!authorizationUrl.startsWith("https://github.com/")) {
        throw new Error("Invalid GitHub authorization URL returned by the server.");
      }
      saveGitHubConnectState(loginToken, returnTo);
      window.location.assign(authorizationUrl);
    } catch (error) {
      setIsConnectingGitHub(false);
      const message = getUserFacingApiError(
        error,
        "Could not start GitHub account connection."
      );
      setErrorMessage(message);
      toast.error(message);
    }
  };

  const handleConfirmDisconnect = async () => {
    const session = captureAuthSession();
    const actorUser = user;
    const actorId = actorUser?.id ?? null;
    setErrorMessage(null);
    setIsDisconnecting(true);
    try {
      await authApi.unlinkGitHub();
    } catch (error) {
      if (!isCurrentAuthSession(session)) {
        setIsDisconnecting(false);
        return;
      }
      const message = getUserFacingApiError(
        error,
        "Could not disconnect your GitHub account."
      );
      setErrorMessage(message);
      toast.error(message);
      setIsDisconnecting(false);
      return;
    }

    if (!isCurrentAuthSession(session)) {
      setIsDisconnecting(false);
      return;
    }

    setIsConfirmDisconnectOpen(false);
    toast.success("GitHub account disconnected.");
    try {
      const refreshed = await profileApi.getProfile();
      if (!isCurrentAuthSession(session)) return;
      if (actorId && refreshed.id !== actorId) return;
      onUserRefresh(refreshed);
    } catch {
      if (!isCurrentAuthSession(session)) return;
      if (actorUser && (!actorId || actorUser.id === actorId)) {
        onUserRefresh({
          ...actorUser,
          oauthAccounts: {
            google: actorUser.oauthAccounts?.google ?? { connected: false, email: null },
            github: {
              connected: false,
              username: null,
              scopes: [],
              hasRepoScope: false,
            },
          },
        });
      }
      toast.warning("GitHub was disconnected, but profile refresh failed. Refresh the page to sync.");
    } finally {
      setIsDisconnecting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="rounded-2xl border border-neutral-200/80 bg-white p-6 shadow-xs space-y-5">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Connected accounts</h3>
          <p className="mt-1 text-xs text-neutral-500">
            Manage external providers linked to your Nexora account.
          </p>
        </div>

        <div className="flex items-start gap-2.5 rounded-xl border border-primary-100 bg-primary-50/60 p-3.5 text-xs text-primary-900">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-primary-600" aria-hidden="true" />
          <p className="leading-relaxed">
            GitHub sign-in verifies your identity only — reading repositories and managing
            webhooks requires granting{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] font-medium text-primary-800">
              repo
            </code>{" "}
            and{" "}
            <code className="rounded bg-white/80 px-1 py-0.5 font-mono text-[11px] font-medium text-primary-800">
              admin:repo_hook
            </code>{" "}
            permissions.
          </p>
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs font-medium text-rose-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden="true" />
            <span className="leading-snug">{errorMessage}</span>
          </div>
        )}

        <div className="divide-y divide-neutral-200/80 rounded-xl border border-neutral-200/80">
          {/* Google (read-only status) */}
          <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-neutral-200 bg-white">
                <GoogleIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-neutral-900">Google</span>
                  {google?.connected ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      Connected
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                      Not connected
                    </span>
                  )}
                </div>
                <p className="truncate text-xs text-neutral-500">
                  {google?.connected
                    ? google.email || "Linked for Google sign-in."
                    : "Used for Google sign-in when linked."}
                </p>
              </div>
            </div>
            <span className="shrink-0 text-[11px] font-medium text-neutral-400">
              Read-only
            </span>
          </div>

          {/* GitHub (interactive) */}
          <div className="flex flex-col gap-4 p-4 sm:flex-row sm:items-start sm:justify-between">
            <div className="flex min-w-0 items-start gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white">
                <GitHubIcon className="h-5 w-5" />
              </span>
              <div className="min-w-0 space-y-1.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-neutral-900">GitHub</span>
                  {hasRepoScope ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                      <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                      Connected
                    </span>
                  ) : isGitHubConnected ? (
                    <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                      <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                      Scope missing
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                      Not connected
                    </span>
                  )}
                </div>

                <p className="text-xs text-neutral-600">
                  {isGitHubConnected ? (
                    <span className="font-mono font-medium text-neutral-800">
                      {github?.username ? `@${github.username}` : "Username unavailable"}
                    </span>
                  ) : (
                    "Link your GitHub account to connect repositories and sync commits or pull requests."
                  )}
                </p>

                {githubScopes.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
                    {githubScopes.map((scope) => (
                      <span
                        key={scope}
                        className="inline-flex items-center rounded-md border border-neutral-200 bg-neutral-50 px-2 py-0.5 font-mono text-[11px] text-neutral-700 tabular-nums"
                      >
                        {scope}
                      </span>
                    ))}
                  </div>
                )}
              </div>
            </div>

            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant={isGitHubConnected && hasRepoScope ? "outline" : "primary"}
                size="sm"
                disabled={isConnectingGitHub || isDisconnecting}
                onClick={() => void handleConnectGitHub()}
                className="h-8 gap-1.5 text-xs transition-colors"
              >
                {isConnectingGitHub ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : isGitHubConnected ? (
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                ) : (
                  <GitHubIcon className="h-3.5 w-3.5" />
                )}
                <span>
                  {isConnectingGitHub
                    ? "Redirecting..."
                    : !isGitHubConnected
                      ? "Connect GitHub"
                      : hasRepoScope
                        ? "Reconnect"
                        : "Reconnect to grant repo access"}
                </span>
              </Button>

              {isGitHubConnected && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isConnectingGitHub || isDisconnecting}
                  onClick={() => setIsConfirmDisconnectOpen(true)}
                  className="h-8 gap-1.5 border-rose-200 text-xs text-rose-700 transition-colors hover:bg-rose-50 hover:text-rose-800"
                >
                  <Link2Off className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Disconnect</span>
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <ConfirmDialog
        open={isConfirmDisconnectOpen}
        onOpenChange={(open) => {
          if (!isDisconnecting) setIsConfirmDisconnectOpen(open);
        }}
        title="Disconnect GitHub account?"
        description="Board repository connections that rely solely on your GitHub OAuth token (without a Personal Access Token) will be marked REVOKED and stop syncing until reconnected."
        confirmLabel="Disconnect"
        variant="destructive"
        isLoading={isDisconnecting}
        onConfirm={handleConfirmDisconnect}
      />
    </div>
  );
};
