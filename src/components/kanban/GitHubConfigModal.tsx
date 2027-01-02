import * as React from "react";
import { format, parseISO } from "date-fns";
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Github,
  KeyRound,
  Loader2,
  Plus,
  RefreshCw,
  Unplug,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { authApi } from "@/apis/auth.api";
import { githubApi } from "@/apis/github.api";
import { profileApi } from "@/apis/profile.api";
import { useAuthStore } from "@/stores/auth.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import { getFullWebhookUrl, saveGitHubConnectState } from "@/utils/oauth-state";
import type { BoardDetail, GitHubConnection, GitHubWebhookStatus } from "@/types";

interface GitHubConfigModalProps {
  board: BoardDetail;
  isOpen: boolean;
  onClose: () => void;
}

const REPO_PATTERN = /^[^/\s]+\/[^/\s]+$/;

function formatSyncTimestamp(value: string | null): string {
  if (!value) return "Never synced";
  try {
    return `Last synced ${format(parseISO(value), "MMM d, yyyy · h:mm a")}`;
  } catch {
    return `Last synced ${value}`;
  }
}

function getWebhookStatusMeta(status: GitHubWebhookStatus): {
  label: string;
  className: string;
  icon: "active" | "local" | "failed" | "pending";
} {
  const normalized = status.toUpperCase();
  if (normalized === "ACTIVE" || normalized === "REGISTERED") {
    return {
      label: "Webhook Active",
      className: "border-emerald-200 bg-emerald-50 text-emerald-700",
      icon: "active",
    };
  }
  if (normalized === "LOCAL_SKIPPED") {
    return {
      label: "Local Mode — Webhook not registered",
      className: "border-amber-200 bg-amber-50 text-amber-800",
      icon: "local",
    };
  }
  if (normalized === "FAILED" || normalized === "REVOKED") {
    return {
      label: normalized === "REVOKED" ? "Webhook Revoked" : "Webhook Failed",
      className: "border-rose-200 bg-rose-50 text-rose-700",
      icon: "failed",
    };
  }
  return {
    label: normalized === "PENDING" ? "Webhook Pending" : status,
    className: "border-neutral-200 bg-neutral-100 text-neutral-700",
    icon: "pending",
  };
}

export const GitHubConfigModal: React.FC<GitHubConfigModalProps> = ({
  board,
  isOpen,
  onClose,
}) => {
  const user = useAuthStore((state) => state.user);
  const setUser = useAuthStore((state) => state.setUser);
  const [connections, setConnections] = React.useState<GitHubConnection[]>([]);
  const [repoFullName, setRepoFullName] = React.useState("");
  const [usePatFallback, setUsePatFallback] = React.useState(false);
  const [personalAccessToken, setPersonalAccessToken] = React.useState("");
  const [isLoading, setIsLoading] = React.useState(false);
  const [isConnectingRepo, setIsConnectingRepo] = React.useState(false);
  const [isStartingOAuth, setIsStartingOAuth] = React.useState(false);
  const [syncingId, setSyncingId] = React.useState<string | null>(null);
  const [pendingDisconnect, setPendingDisconnect] = React.useState<GitHubConnection | null>(null);
  const [isDisconnecting, setIsDisconnecting] = React.useState(false);
  const [errorMessage, setErrorMessage] = React.useState<string | null>(null);

  const hasOAuthSummaryLoaded = Boolean(user?.oauthAccounts);
  const githubAccount = user?.oauthAccounts?.github;
  const isGitHubConnected = Boolean(githubAccount?.connected);
  const hasRepoScope = Boolean(githubAccount?.connected && githubAccount.hasRepoScope);
  const isAttachBlockedByScope = hasOAuthSummaryLoaded && !hasRepoScope && !usePatFallback;
  const isBusy = isConnectingRepo || isStartingOAuth || isDisconnecting || syncingId !== null;

  const loadConnections = React.useCallback(async () => {
    setIsLoading(true);
    setErrorMessage(null);
    try {
      const data = await githubApi.listConnections(board.id);
      setConnections(data);
    } catch (cause) {
      setConnections([]);
      setErrorMessage(
        getUserFacingApiError(cause, "Could not load connected GitHub repositories.")
      );
    } finally {
      setIsLoading(false);
    }
  }, [board.id]);

  React.useEffect(() => {
    if (!isOpen) {
      setPersonalAccessToken("");
      return;
    }
    void loadConnections();
    let active = true;
    const { user: initialUser, accessToken: requestAccessToken } = useAuthStore.getState();
    const requestUserId = initialUser?.id;
    void profileApi
      .getProfile()
      .then((freshProfile) => {
        const current = useAuthStore.getState();
        if (
          active &&
          current.isAuthenticated &&
          current.user?.id === requestUserId &&
          current.accessToken === requestAccessToken
        ) {
          setUser(freshProfile);
        }
      })
      .catch(() => {
        // Keep cached auth store state when offline or unavailable.
      });
    return () => {
      active = false;
    };
  }, [isOpen, loadConnections, setUser]);

  const handleStartGitHubOAuth = async () => {
    setErrorMessage(null);
    setIsStartingOAuth(true);
    try {
      const returnTo = `/boards/${board.id}`;
      const { authorizationUrl, loginToken } = await authApi.startGitHubOAuth({
        mode: "connect_repo",
        boardId: board.id,
        returnTo,
      });
      if (!authorizationUrl.startsWith("https://github.com/")) {
        throw new Error("Invalid GitHub authorization URL returned by the server.");
      }
      saveGitHubConnectState(loginToken, returnTo);
      window.location.assign(authorizationUrl);
    } catch (cause) {
      setIsStartingOAuth(false);
      setErrorMessage(
        getUserFacingApiError(cause, "Could not start GitHub OAuth authorization.")
      );
    }
  };

  const handleAttachRepository = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isAttachBlockedByScope) {
      setErrorMessage(
        "Connect/Reconnect GitHub with repo access or use a Fine-grained PAT below."
      );
      return;
    }
    const trimmedRepo = repoFullName.trim();
    if (!REPO_PATTERN.test(trimmedRepo)) {
      setErrorMessage("Enter a valid repository in owner/repo format (for example, nexora/backend).");
      return;
    }

    const trimmedPat = usePatFallback ? personalAccessToken.trim() : "";
    if (usePatFallback && !trimmedPat) {
      setErrorMessage("Enter a Fine-grained Personal Access Token or switch back to GitHub OAuth.");
      return;
    }

    setIsConnectingRepo(true);
    setErrorMessage(null);
    try {
      const created = await githubApi.connectRepository(board.id, {
        repoFullName: trimmedRepo,
        ...(trimmedPat ? { personalAccessToken: trimmedPat } : {}),
      });
      setConnections((prev) => {
        const withoutExisting = prev.filter((item) => item.id !== created.id);
        return [created, ...withoutExisting];
      });
      setRepoFullName("");
      setPersonalAccessToken("");
      toast.success(`Connected ${created.repoFullName} to this Board.`);
    } catch (cause) {
      setErrorMessage(
        getUserFacingApiError(cause, "Could not connect the repository to this Board.")
      );
    } finally {
      setIsConnectingRepo(false);
    }
  };

  const handleSyncNow = async (connection: GitHubConnection) => {
    setSyncingId(connection.id);
    setErrorMessage(null);
    try {
      const result = await githubApi.syncConnection(board.id, connection.id);
      setConnections((prev) =>
        prev.map((item) =>
          item.id === connection.id
            ? { ...item, lastSyncedAt: result.lastSyncedAt || new Date().toISOString() }
            : item
        )
      );
      toast.success(
        `Synced ${connection.repoFullName}: ${result.commitsSynced} commit(s), ${result.pullRequestsSynced} PR(s) processed.`
      );
    } catch (cause) {
      const message = getUserFacingApiError(
        cause,
        `Could not sync ${connection.repoFullName}.`
      );
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setSyncingId(null);
    }
  };

  const handleConfirmDisconnect = async () => {
    if (!pendingDisconnect) return;
    setIsDisconnecting(true);
    setErrorMessage(null);
    try {
      await githubApi.disconnectConnection(board.id, pendingDisconnect.id);
      setConnections((prev) => prev.filter((item) => item.id !== pendingDisconnect.id));
      toast.success(`Disconnected ${pendingDisconnect.repoFullName}.`);
    } catch (cause) {
      const message = getUserFacingApiError(
        cause,
        `Could not disconnect ${pendingDisconnect.repoFullName}.`
      );
      setErrorMessage(message);
      toast.error(message);
    } finally {
      setIsDisconnecting(false);
    }
  };

  const webhook = getFullWebhookUrl(
    connections.find((item) => item.webhookUrl)?.webhookUrl
  );
  const webhookUrlToDisplay = webhook.url;

  const handleCopyWebhookUrl = async () => {
    try {
      await navigator.clipboard.writeText(webhookUrlToDisplay);
      toast.success("Webhook URL copied.");
    } catch {
      toast.error("Could not copy the webhook URL.");
    }
  };

  if (!isOpen) return null;

  return (
    <>
      <DialogRoot
        open={isOpen}
        onOpenChange={(open) => {
          if (!open && !isBusy) onClose();
        }}
      >
        <DialogContent
          size="lg"
          aria-labelledby="github-config-title"
          onEscapeKeyDown={(event) => {
            if (isBusy) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (isBusy) event.preventDefault();
          }}
        >
          <DialogHeader>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-neutral-900 text-white">
                <Github className="h-5 w-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <DialogTitle
                  id="github-config-title"
                  className="text-base font-bold text-neutral-900"
                >
                  GitHub Repositories
                </DialogTitle>
                <DialogDescription className="mt-0.5 text-xs text-neutral-500">
                  Attach one or more repositories to Board {board.name} to track commits and pull
                  requests on cards.
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                type="button"
                aria-label="Close GitHub connector"
                disabled={isBusy}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </DialogClose>
          </DialogHeader>

          <DialogBody className="max-h-[70vh] space-y-5 overflow-y-auto">
            {/* 1. Connected Repositories List */}
            <section aria-label="Connected repositories" className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-neutral-500">
                  Connected Repositories ({connections.length})
                </h3>
                {!isLoading && (
                  <button
                    type="button"
                    onClick={() => void loadConnections()}
                    disabled={isBusy}
                    className="inline-flex items-center gap-1 text-xs font-medium text-neutral-500 transition-colors hover:text-neutral-900 disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Refresh
                  </button>
                )}
              </div>

              {isLoading ? (
                <div
                  role="status"
                  className="flex items-center justify-center gap-2 rounded-xl border border-neutral-200 bg-neutral-50 py-6 text-xs text-neutral-500"
                >
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  <span>Loading connected repositories...</span>
                </div>
              ) : connections.length === 0 ? (
                <div className="rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 px-4 py-5 text-center text-xs text-neutral-500">
                  No repositories connected yet. Authorize with GitHub OAuth or enter a repository
                  below to get started.
                </div>
              ) : (
                <ul className="space-y-2.5">
                  {connections.map((connection) => {
                    const statusMeta = getWebhookStatusMeta(connection.webhookStatus);
                    const isSyncingThis = syncingId === connection.id;
                    return (
                      <li
                        key={connection.id}
                        className="rounded-xl border border-neutral-200 bg-white p-3.5 shadow-2xs"
                      >
                        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <a
                                href={`https://github.com/${connection.repoFullName}`}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1.5 text-sm font-semibold text-neutral-900 hover:text-primary-700"
                              >
                                <Github className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span className="truncate">{connection.repoFullName}</span>
                                <ExternalLink
                                  className="h-3 w-3 shrink-0 text-neutral-400"
                                  aria-hidden="true"
                                />
                              </a>
                              <span
                                className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium ${statusMeta.className}`}
                              >
                                {statusMeta.icon === "active" && (
                                  <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                {statusMeta.icon === "local" && (
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                {statusMeta.icon === "failed" && (
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                {statusMeta.icon === "pending" && (
                                  <Clock className="h-3 w-3 shrink-0" aria-hidden="true" />
                                )}
                                <span>{statusMeta.label}</span>
                              </span>
                              {connection.hasToken === false && (
                                <span className="inline-flex items-center gap-1 rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[11px] font-medium text-rose-700">
                                  <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                  <span>Token Revoked — Reconnect</span>
                                </span>
                              )}
                            </div>

                            <p className="text-[11px] text-neutral-500">
                              {formatSyncTimestamp(connection.lastSyncedAt)}
                              {connection.authMode ? ` · Auth: ${connection.authMode}` : ""}
                            </p>
                          </div>

                          <div className="flex shrink-0 items-center gap-2">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => void handleSyncNow(connection)}
                              aria-label={`Sync now ${connection.repoFullName}`}
                              className="h-8 gap-1.5 text-xs"
                            >
                              {isSyncingThis ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                              ) : (
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                              )}
                              <span>{isSyncingThis ? "Syncing..." : "Sync Now"}</span>
                            </Button>

                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isBusy}
                              onClick={() => setPendingDisconnect(connection)}
                              aria-label={`Disconnect ${connection.repoFullName}`}
                              className="h-8 gap-1.5 border-rose-200 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800"
                            >
                              <Unplug className="h-3.5 w-3.5" aria-hidden="true" />
                              <span>Disconnect</span>
                            </Button>
                          </div>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>

            {/* 2. Attach Repository Form (OAuth + Fallback Fine-grained PAT) */}
            <section
              aria-label="Attach repository"
              className="space-y-3.5 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4"
            >
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div className="space-y-1">
                  <h3 className="text-xs font-semibold text-neutral-900">Attach a Repository</h3>
                  <p className="text-[11px] text-neutral-500">
                    Connect via GitHub OAuth for automatic access, or provide a Fine-grained PAT as
                    a fallback.
                  </p>
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {isGitHubConnected ? (
                      <>
                        <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-white px-2 py-0.5 font-mono text-[11px] font-medium text-neutral-800">
                          <Github className="h-3 w-3 shrink-0" aria-hidden="true" />
                          <span>
                            {githubAccount?.username
                              ? `@${githubAccount.username}`
                              : "Username unavailable"}
                          </span>
                        </span>
                        {hasRepoScope ? (
                          <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700">
                            <CheckCircle2 className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Connected</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-800">
                            <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                            <span>Scope missing</span>
                          </span>
                        )}
                      </>
                    ) : (
                      <span className="text-[11px] text-neutral-500">
                        No GitHub account linked
                      </span>
                    )}
                  </div>
                </div>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={isBusy}
                  onClick={() => void handleStartGitHubOAuth()}
                  className="h-8 shrink-0 gap-1.5 bg-white text-xs font-semibold"
                >
                  {isStartingOAuth ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Github className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>
                    {isStartingOAuth
                      ? "Redirecting..."
                      : isGitHubConnected
                        ? "Reconnect GitHub"
                        : "Connect GitHub Account"}
                  </span>
                </Button>
              </div>

              <form onSubmit={(event) => void handleAttachRepository(event)} className="space-y-3">
                <label className="block space-y-1.5 text-xs font-semibold text-neutral-700">
                  <span>Repository (owner/repo)</span>
                  <input
                    aria-label="Repository (owner/repo)"
                    required
                    pattern="[^/\s]+/[^/\s]+"
                    placeholder="NEXORA-UIT/be"
                    value={repoFullName}
                    onChange={(event) => setRepoFullName(event.target.value)}
                    disabled={isBusy}
                    className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                  />
                </label>

                <div className="space-y-2">
                  <label className="inline-flex cursor-pointer items-center gap-2 text-xs font-medium text-neutral-700">
                    <input
                      type="checkbox"
                      checked={usePatFallback}
                      onChange={(event) => {
                        setUsePatFallback(event.target.checked);
                        if (!event.target.checked) setPersonalAccessToken("");
                      }}
                      disabled={isBusy}
                      className="h-3.5 w-3.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                    />
                    <KeyRound className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
                    <span>Use Fine-grained Personal Access Token (fallback)</span>
                  </label>

                  {usePatFallback && (
                    <label className="block space-y-1 text-xs font-semibold text-neutral-700">
                      <span>Fine-grained PAT</span>
                      <input
                        aria-label="Fine-grained PAT"
                        type="password"
                        autoComplete="off"
                        placeholder="github_pat_..."
                        value={personalAccessToken}
                        onChange={(event) => setPersonalAccessToken(event.target.value)}
                        disabled={isBusy}
                        className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-3 text-sm font-normal text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                      />
                      <span className="block text-[11px] font-normal text-neutral-500">
                        Encrypted at rest on the server and never displayed again after saving.
                      </span>
                    </label>
                  )}
                </div>

                {isAttachBlockedByScope && (
                  <p className="text-[11px] font-medium text-amber-800">
                    Connect/Reconnect GitHub with repo access or use a Fine-grained PAT below.
                  </p>
                )}

                <Button
                  type="submit"
                  size="sm"
                  disabled={isBusy || isAttachBlockedByScope}
                  className="gap-1.5"
                >
                  {isConnectingRepo ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  ) : (
                    <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                  )}
                  <span>{isConnectingRepo ? "Attaching..." : "Attach Repository"}</span>
                </Button>
              </form>
            </section>

            {/* 3. Webhook URL Reference */}
            <div className="space-y-2 rounded-xl bg-neutral-50 p-3.5">
              <label
                htmlFor="github-webhook-url"
                className="block text-xs font-semibold text-neutral-700"
              >
                Webhook Endpoint URL
              </label>
              <div className="flex flex-col gap-2 sm:flex-row">
                <input
                  id="github-webhook-url"
                  readOnly
                  value={webhookUrlToDisplay}
                  className="h-9 min-w-0 flex-1 rounded-lg border border-neutral-300 bg-white px-3 font-mono text-xs text-neutral-600"
                />
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => void handleCopyWebhookUrl()}
                  className="h-9 shrink-0 gap-1.5 text-xs"
                >
                  <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                  Copy URL
                </Button>
              </div>
              {webhook.isLocal && (
                <p className="text-[11px] text-amber-800">
                  Local URL detected — GitHub cannot deliver live webhooks to localhost. Use Sync
                  Now or expose the server over HTTPS.
                </p>
              )}
            </div>

            {errorMessage && (
              <p
                role="alert"
                className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800"
              >
                {errorMessage}
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isBusy}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>

      {/* Radix ConfirmDialog for repo disconnect */}
      <ConfirmDialog
        open={pendingDisconnect !== null}
        onOpenChange={(open) => {
          if (!open) setPendingDisconnect(null);
        }}
        title={
          pendingDisconnect
            ? `Disconnect "${pendingDisconnect.repoFullName}"?`
            : "Disconnect repository?"
        }
        description={`This repository will be detached from "${board.name}". Previously linked commits and pull requests on cards will remain visible, but new activity will stop syncing.`}
        confirmLabel="Disconnect"
        variant="destructive"
        isLoading={isDisconnecting}
        onConfirm={handleConfirmDisconnect}
      />
    </>
  );
};
