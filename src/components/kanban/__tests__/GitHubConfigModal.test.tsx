import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { authApi } from "@/apis/auth.api";
import { profileApi } from "@/apis/profile.api";
import { useAuthStore } from "@/stores/auth.store";
import {
  OAUTH_RETURN_TO_GITHUB_CONNECT,
  OAUTH_STATE_KEY_GITHUB_CONNECT,
} from "@/utils/oauth-state";
import { GitHubConfigModal } from "../GitHubConfigModal";
import type { BoardDetail, GitHubConnection, UserProfile } from "@/types";

const githubApiMockState = vi.hoisted(() => ({
  GITHUB_WEBHOOK_URL: "http://localhost:3000/api/v1/github/webhooks",
}));

vi.mock("@/apis/github.api", () => ({
  githubApi: {
    listConnections: vi.fn(),
    connectRepository: vi.fn(),
    syncConnection: vi.fn(),
    disconnectConnection: vi.fn(),
  },
  get GITHUB_WEBHOOK_URL() {
    return githubApiMockState.GITHUB_WEBHOOK_URL;
  },
}));

vi.mock("@/apis/auth.api", () => ({
  authApi: {
    startGitHubOAuth: vi.fn(),
  },
}));

import { githubApi } from "@/apis/github.api";

const board = { id: "board-1", workspaceId: "workspace-1", name: "Roadmap" } as BoardDetail;

const makeUser = (
  oauthAccounts?: UserProfile["oauthAccounts"]
): UserProfile => ({
  id: "u-1",
  email: "owner@nexora.dev",
  fullName: "Owner",
  avatarUrl: null,
  status: "ACTIVE",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  ...(oauthAccounts !== undefined ? { oauthAccounts } : {}),
});

const existingConnections: GitHubConnection[] = [
  {
    id: "conn-1",
    boardId: "board-1",
    repoOwner: "NEXORA-UIT",
    repoName: "be",
    repoFullName: "NEXORA-UIT/be",
    webhookStatus: "LOCAL_SKIPPED",
    lastSyncedAt: "2026-10-15T09:30:00.000Z",
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-15T09:30:00.000Z",
  },
  {
    id: "conn-2",
    boardId: "board-1",
    repoOwner: "NEXORA-UIT",
    repoName: "Nexora-FE",
    repoFullName: "NEXORA-UIT/Nexora-FE",
    webhookStatus: "ACTIVE",
    lastSyncedAt: null,
    createdAt: "2026-10-02T00:00:00.000Z",
    updatedAt: "2026-10-02T00:00:00.000Z",
  },
];

describe("GitHubConfigModal", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
    githubApiMockState.GITHUB_WEBHOOK_URL = "http://localhost:3000/api/v1/github/webhooks";
    const connectedUser = makeUser({
      google: { connected: false, email: null },
      github: {
        connected: true,
        username: "octocat",
        scopes: ["repo", "admin:repo_hook"],
        hasRepoScope: true,
      },
    });
    useAuthStore.getState().setUser(connectedUser);
    vi.spyOn(profileApi, "getProfile").mockResolvedValue(connectedUser);
    vi.mocked(githubApi.listConnections).mockResolvedValue(existingConnections);
  });

  it("renders multiple connected repositories with webhookStatus badges and lastSyncedAt", async () => {
    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);

    expect(await screen.findByText("NEXORA-UIT/be")).toBeDefined();
    expect(screen.getByText("NEXORA-UIT/Nexora-FE")).toBeDefined();
    expect(screen.getByText("Local Mode — Webhook not registered")).toBeDefined();
    expect(screen.getByText("Webhook Active")).toBeDefined();
    expect(screen.getByText("Never synced")).toBeDefined();
  });

  it("shows linked @username with Connected badge and Reconnect GitHub button", async () => {
    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);

    expect(await screen.findByText("@octocat")).toBeDefined();
    expect(screen.getByText("Connected")).toBeDefined();
    expect(screen.getByRole("button", { name: /Reconnect GitHub/i })).toBeDefined();
  });

  it("shows Scope missing badge and disables Attach Repository until PAT fallback is enabled", async () => {
    const scopeMissingUser = makeUser({
      google: { connected: false, email: null },
      github: {
        connected: true,
        username: "octocat",
        scopes: ["read:user"],
        hasRepoScope: false,
      },
    });
    useAuthStore.getState().setUser(scopeMissingUser);
    vi.spyOn(profileApi, "getProfile").mockResolvedValue(scopeMissingUser);

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);

    expect(await screen.findByText("@octocat")).toBeDefined();
    expect(screen.getByText("Scope missing")).toBeDefined();
    expect(
      screen.getByText(/Connect\/Reconnect GitHub with repo access or use a Fine-grained PAT below/i)
    ).toBeDefined();
    const attachButton = screen.getByRole("button", {
      name: /Attach Repository/i,
    }) as HTMLButtonElement;
    expect(attachButton.disabled).toBe(true);

    fireEvent.click(screen.getByLabelText(/Use Fine-grained Personal Access Token/i));
    expect(attachButton.disabled).toBe(false);
  });

  it("shows No GitHub account linked when disconnected and keeps Attach Repository enabled when oauthAccounts is undefined", async () => {
    const disconnectedUser = makeUser({
      google: { connected: false, email: null },
      github: { connected: false, username: null, scopes: [], hasRepoScope: false },
    });
    useAuthStore.getState().setUser(disconnectedUser);
    vi.spyOn(profileApi, "getProfile").mockResolvedValue(disconnectedUser);

    const { unmount } = render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    expect(await screen.findByText(/No GitHub account linked/i)).toBeDefined();
    expect(screen.getByRole("button", { name: /Connect GitHub Account/i })).toBeDefined();
    expect(
      (screen.getByRole("button", { name: /Attach Repository/i }) as HTMLButtonElement).disabled
    ).toBe(true);
    unmount();

    const unloadedUser = makeUser(undefined);
    useAuthStore.getState().setUser(unloadedUser);
    vi.spyOn(profileApi, "getProfile").mockRejectedValueOnce(new Error("offline"));
    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    await screen.findByText("NEXORA-UIT/be");
    expect(
      (screen.getByRole("button", { name: /Attach Repository/i }) as HTMLButtonElement).disabled
    ).toBe(false);
  });

  it("attaches a new repository with Fine-grained PAT fallback and clears the token input", async () => {
    vi.mocked(githubApi.listConnections).mockResolvedValueOnce([]);
    vi.mocked(githubApi.connectRepository).mockResolvedValueOnce({
      id: "conn-3",
      boardId: "board-1",
      repoOwner: "nexora",
      repoName: "ai",
      repoFullName: "nexora/ai",
      webhookStatus: "LOCAL_SKIPPED",
      lastSyncedAt: null,
      createdAt: "2026-10-16T00:00:00.000Z",
      updatedAt: "2026-10-16T00:00:00.000Z",
    });

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);

    const repoInput = await screen.findByLabelText("Repository (owner/repo)");
    fireEvent.change(repoInput, { target: { value: "nexora/ai" } });
    fireEvent.click(screen.getByLabelText(/Use Fine-grained Personal Access Token/i));

    const patInput = screen.getByLabelText("Fine-grained PAT") as HTMLInputElement;
    expect(patInput.type).toBe("password");
    fireEvent.change(patInput, { target: { value: "github_pat_12345" } });
    fireEvent.click(screen.getByRole("button", { name: /Attach Repository/i }));

    await waitFor(() =>
      expect(githubApi.connectRepository).toHaveBeenCalledWith("board-1", {
        repoFullName: "nexora/ai",
        personalAccessToken: "github_pat_12345",
      })
    );
    expect(await screen.findByText("nexora/ai")).toBeDefined();
    expect(patInput.value).toBe("");
    expect(screen.queryByText("github_pat_12345")).toBeNull();
  });

  it("starts GitHub OAuth in connect_repo mode and stores isolated connect state + returnTo", async () => {
    const assignSpy = vi.fn();
    Object.defineProperty(window, "location", {
      value: { ...window.location, assign: assignSpy },
      writable: true,
    });
    vi.mocked(authApi.startGitHubOAuth).mockResolvedValueOnce({
      authorizationUrl: "https://github.com/login/oauth/authorize?state=tok-123",
      loginToken: "tok-123",
      mode: "connect_repo",
    });

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    await screen.findByText("NEXORA-UIT/be");

    fireEvent.click(screen.getByRole("button", { name: /Reconnect GitHub/i }));

    await waitFor(() =>
      expect(authApi.startGitHubOAuth).toHaveBeenCalledWith({
        mode: "connect_repo",
        boardId: "board-1",
        returnTo: "/boards/board-1",
      })
    );
    expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBe("tok-123");
    expect(sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)).toBe("/boards/board-1");
    expect(assignSpy).toHaveBeenCalledWith(
      "https://github.com/login/oauth/authorize?state=tok-123"
    );
  });

  it("resolves relative webhook URL to full origin URL, copies it, and shows localhost warning only for local URLs", async () => {
    githubApiMockState.GITHUB_WEBHOOK_URL = "/api/v1/github/webhooks";
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });

    const { unmount } = render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    const input = (await screen.findByLabelText("Webhook Endpoint URL")) as HTMLInputElement;
    const expectedFull = `${window.location.origin}/api/v1/github/webhooks`;
    expect(input.value).toBe(expectedFull);
    expect(screen.getByText(/GitHub cannot deliver live webhooks to localhost/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Copy URL/i }));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(expectedFull));
    unmount();

    vi.mocked(githubApi.listConnections).mockResolvedValueOnce([
      {
        ...existingConnections[0]!,
        webhookUrl: "https://api.nexora.dev/api/v1/github/webhooks",
      },
    ]);
    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    const publicInput = (await screen.findByLabelText(
      "Webhook Endpoint URL"
    )) as HTMLInputElement;
    expect(publicInput.value).toBe("https://api.nexora.dev/api/v1/github/webhooks");
    expect(screen.queryByText(/GitHub cannot deliver live webhooks to localhost/i)).toBeNull();
  });

  it("triggers Sync Now for a specific repository and updates lastSyncedAt", async () => {
    vi.mocked(githubApi.syncConnection).mockResolvedValueOnce({
      connectionId: "conn-2",
      commitsSynced: 5,
      pullRequestsSynced: 2,
      lastSyncedAt: "2026-10-16T14:00:00.000Z",
    });

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    await screen.findByText("NEXORA-UIT/Nexora-FE");

    fireEvent.click(screen.getByRole("button", { name: "Sync now NEXORA-UIT/Nexora-FE" }));

    await waitFor(() =>
      expect(githubApi.syncConnection).toHaveBeenCalledWith("board-1", "conn-2")
    );
    await waitFor(() => expect(screen.queryByText("Never synced")).toBeNull());
  });

  it("disconnects a repository only after confirming via Radix ConfirmDialog", async () => {
    vi.mocked(githubApi.disconnectConnection).mockResolvedValueOnce(undefined);

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    await screen.findByText("NEXORA-UIT/be");

    fireEvent.click(screen.getByRole("button", { name: "Disconnect NEXORA-UIT/be" }));

    expect(await screen.findByText('Disconnect "NEXORA-UIT/be"?')).toBeDefined();
    expect(githubApi.disconnectConnection).not.toHaveBeenCalled();

    const confirmButtons = screen.getAllByRole("button", { name: "Disconnect" });
    fireEvent.click(confirmButtons[confirmButtons.length - 1]!);

    await waitFor(() =>
      expect(githubApi.disconnectConnection).toHaveBeenCalledWith("board-1", "conn-1")
    );
    await waitFor(() => expect(screen.queryByText("NEXORA-UIT/be")).toBeNull());
    await waitFor(() => expect(screen.queryByText('Disconnect "NEXORA-UIT/be"?')).toBeNull());
  });

  it("ignores stale background getProfile result after logout or session switch", async () => {
    const initialUser = makeUser({
      google: { connected: false, email: null },
      github: { connected: false, username: null, scopes: [], hasRepoScope: false },
    });
    useAuthStore.getState().setAuth({
      accessToken: "tok-session-1",
      refreshToken: "ref-1",
      expiresIn: 900,
      user: initialUser,
    });

    let resolveProfile!: (user: UserProfile) => void;
    vi.spyOn(profileApi, "getProfile").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveProfile = resolve;
        })
    );

    render(<GitHubConfigModal board={board} isOpen onClose={vi.fn()} />);
    await screen.findByText("NEXORA-UIT/be");

    // Simulate cross-tab logout before in-flight profile response resolves
    useAuthStore.getState().clearAuth();

    resolveProfile(
      makeUser({
        google: { connected: false, email: null },
        github: {
          connected: true,
          username: "stale-user",
          scopes: ["repo"],
          hasRepoScope: true,
        },
      })
    );

    await Promise.resolve();
    await Promise.resolve();

    expect(useAuthStore.getState().user).toBeNull();
    expect(useAuthStore.getState().isAuthenticated).toBe(false);
  });
});
