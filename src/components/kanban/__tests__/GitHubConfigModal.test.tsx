import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { authApi } from "@/apis/auth.api";
import { githubApi } from "@/apis/github.api";
import { GitHubConfigModal } from "../GitHubConfigModal";
import type { BoardDetail, GitHubConnection } from "@/types";

vi.mock("@/apis/github.api", () => ({
  githubApi: {
    listConnections: vi.fn(),
    connectRepository: vi.fn(),
    syncConnection: vi.fn(),
    disconnectConnection: vi.fn(),
  },
  GITHUB_WEBHOOK_URL: "http://localhost:3000/api/v1/github/webhooks",
}));

vi.mock("@/apis/auth.api", () => ({
  authApi: {
    startGitHubOAuth: vi.fn(),
  },
}));

const board = { id: "board-1", workspaceId: "workspace-1", name: "Roadmap" } as BoardDetail;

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

  it("starts GitHub OAuth in connect_repo mode and stores anti-CSRF state", async () => {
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

    fireEvent.click(screen.getByRole("button", { name: /Connect GitHub Account/i }));

    await waitFor(() =>
      expect(authApi.startGitHubOAuth).toHaveBeenCalledWith({
        mode: "connect_repo",
        boardId: "board-1",
        returnTo: "/boards/board-1",
      })
    );
    expect(sessionStorage.getItem("nexora_oauth_state_github")).toBe("tok-123");
    expect(assignSpy).toHaveBeenCalledWith(
      "https://github.com/login/oauth/authorize?state=tok-123"
    );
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
});
