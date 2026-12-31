import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { ConnectedAccountsCard } from "../ConnectedAccountsCard";
import { authApi } from "@/apis/auth.api";
import { profileApi } from "@/apis/profile.api";
import { ApiError } from "@/apis/client";
import {
  OAUTH_RETURN_TO_GITHUB_CONNECT,
  OAUTH_STATE_KEY_GITHUB_CONNECT,
} from "@/utils/oauth-state";
import type { UserProfile } from "@/types";

const baseUser: UserProfile = {
  id: "u-1",
  email: "member@nexora.dev",
  fullName: "Member User",
  avatarUrl: null,
  systemRole: "USER",
  status: "ACTIVE",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  oauthAccounts: {
    google: { connected: false, email: null },
    github: { connected: false, username: null, scopes: [], hasRepoScope: false },
  },
};

describe("ConnectedAccountsCard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sessionStorage.clear();
  });

  it("renders Google read-only status and GitHub Not connected state with explanation", () => {
    render(<ConnectedAccountsCard user={baseUser} onUserRefresh={vi.fn()} />);

    expect(screen.getByText(/sign-in verifies your identity only/i)).toBeDefined();
    expect(screen.getByText("Google")).toBeDefined();
    expect(screen.getByText("GitHub")).toBeDefined();
    expect(screen.getAllByText("Not connected")).toHaveLength(2);
    expect(screen.getByRole("button", { name: /Connect GitHub/i })).toBeDefined();
  });

  it("renders Scope missing state when GitHub is connected without repo scopes", () => {
    const user: UserProfile = {
      ...baseUser,
      oauthAccounts: {
        google: { connected: true, email: "member@gmail.com" },
        github: {
          connected: true,
          username: "octocat",
          scopes: ["read:user", "user:email"],
          hasRepoScope: false,
        },
      },
    };

    render(<ConnectedAccountsCard user={user} onUserRefresh={vi.fn()} />);

    expect(screen.getByText("member@gmail.com")).toBeDefined();
    expect(screen.getByText("@octocat")).toBeDefined();
    expect(screen.getByText("Scope missing")).toBeDefined();
    expect(screen.getByText("read:user")).toBeDefined();
    expect(screen.getByText("user:email")).toBeDefined();
    expect(
      screen.getByRole("button", { name: /Reconnect to grant repo access/i })
    ).toBeDefined();
    expect(screen.getByRole("button", { name: /Disconnect/i })).toBeDefined();
  });

  it("renders Connected state when GitHub has repo scopes", () => {
    const user: UserProfile = {
      ...baseUser,
      oauthAccounts: {
        google: { connected: true, email: "member@gmail.com" },
        github: {
          connected: true,
          username: "octocat",
          scopes: ["repo", "admin:repo_hook"],
          hasRepoScope: true,
        },
      },
    };

    render(<ConnectedAccountsCard user={user} onUserRefresh={vi.fn()} />);

    expect(screen.getAllByText("Connected")).toHaveLength(2);
    expect(screen.getByText("@octocat")).toBeDefined();
    expect(screen.getByText("repo", { selector: "span" })).toBeDefined();
    expect(screen.getByText("admin:repo_hook", { selector: "span" })).toBeDefined();
    expect(screen.getByRole("button", { name: /^Reconnect$/i })).toBeDefined();
  });

  it("starts GitHub OAuth with connect_repo mode and saves isolated state and returnTo", async () => {
    const mockAssign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: mockAssign });

    vi.spyOn(authApi, "startGitHubOAuth").mockResolvedValueOnce({
      authorizationUrl: "https://github.com/login/oauth/authorize?state=gh-connect-1",
      loginToken: "gh-connect-1",
      mode: "connect_repo",
    });

    render(<ConnectedAccountsCard user={baseUser} onUserRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Connect GitHub/i }));

    await waitFor(() => {
      expect(authApi.startGitHubOAuth).toHaveBeenCalledWith({
        mode: "connect_repo",
        returnTo: "/settings?tab=connections",
      });
      expect(sessionStorage.getItem(OAUTH_STATE_KEY_GITHUB_CONNECT)).toBe("gh-connect-1");
      expect(sessionStorage.getItem(OAUTH_RETURN_TO_GITHUB_CONNECT)).toBe(
        "/settings?tab=connections"
      );
      expect(mockAssign).toHaveBeenCalledWith(
        "https://github.com/login/oauth/authorize?state=gh-connect-1"
      );
    });

    vi.unstubAllGlobals();
  });

  it("rejects non-GitHub authorization URLs without redirecting", async () => {
    const mockAssign = vi.fn();
    vi.stubGlobal("location", { ...window.location, assign: mockAssign });

    vi.spyOn(authApi, "startGitHubOAuth").mockResolvedValueOnce({
      authorizationUrl: "https://evil.example/oauth",
      loginToken: "gh-bad",
      mode: "connect_repo",
    });

    render(<ConnectedAccountsCard user={baseUser} onUserRefresh={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Connect GitHub/i }));

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(mockAssign).not.toHaveBeenCalled();

    vi.unstubAllGlobals();
  });

  it("unlinks GitHub only after ConfirmDialog confirmation and refreshes profile", async () => {
    const connectedUser: UserProfile = {
      ...baseUser,
      oauthAccounts: {
        google: { connected: false, email: null },
        github: {
          connected: true,
          username: "octocat",
          scopes: ["repo"],
          hasRepoScope: true,
        },
      },
    };
    const onUserRefresh = vi.fn();
    const unlinkSpy = vi
      .spyOn(authApi, "unlinkGitHub")
      .mockResolvedValueOnce({ unlinked: true, provider: "GITHUB" });
    vi.spyOn(profileApi, "getProfile").mockResolvedValueOnce(baseUser);

    render(<ConnectedAccountsCard user={connectedUser} onUserRefresh={onUserRefresh} />);
    fireEvent.click(screen.getByRole("button", { name: /Disconnect/i }));

    expect(await screen.findByText(/Disconnect GitHub account\?/i)).toBeDefined();
    expect(unlinkSpy).not.toHaveBeenCalled();

    const buttons = screen.getAllByRole("button", { name: "Disconnect" });
    fireEvent.click(buttons[buttons.length - 1]!);

    await waitFor(() => {
      expect(unlinkSpy).toHaveBeenCalledTimes(1);
      expect(profileApi.getProfile).toHaveBeenCalledTimes(1);
      expect(onUserRefresh).toHaveBeenCalledWith(baseUser);
    });
  });

  it("shows inline alert and does not refresh user when unlinking last auth method fails", async () => {
    const connectedUser: UserProfile = {
      ...baseUser,
      oauthAccounts: {
        google: { connected: false, email: null },
        github: {
          connected: true,
          username: "octocat",
          scopes: ["repo"],
          hasRepoScope: true,
        },
      },
    };
    const onUserRefresh = vi.fn();
    vi.spyOn(authApi, "unlinkGitHub").mockRejectedValueOnce(
      new ApiError(
        "Cannot unlink your last sign-in method.",
        "CANNOT_UNLINK_LAST_AUTH_METHOD",
        400
      )
    );
    const getProfileSpy = vi.spyOn(profileApi, "getProfile");

    render(<ConnectedAccountsCard user={connectedUser} onUserRefresh={onUserRefresh} />);
    fireEvent.click(screen.getByRole("button", { name: /Disconnect/i }));
    const buttons = await screen.findAllByRole("button", { name: "Disconnect" });
    fireEvent.click(buttons[buttons.length - 1]!);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/Cannot unlink your last sign-in method/i);
    expect(getProfileSpy).not.toHaveBeenCalled();
    expect(onUserRefresh).not.toHaveBeenCalled();
  });

  it("closes dialog and optimistically clears GitHub state if post-unlink profile refresh fails", async () => {
    const connectedUser: UserProfile = {
      ...baseUser,
      oauthAccounts: {
        google: { connected: true, email: "member@gmail.com" },
        github: {
          connected: true,
          username: "octocat",
          scopes: ["repo"],
          hasRepoScope: true,
        },
      },
    };
    const onUserRefresh = vi.fn();
    vi.spyOn(authApi, "unlinkGitHub").mockResolvedValueOnce({
      unlinked: true,
      provider: "GITHUB",
    });
    vi.spyOn(profileApi, "getProfile").mockRejectedValueOnce(new Error("network down"));

    render(<ConnectedAccountsCard user={connectedUser} onUserRefresh={onUserRefresh} />);
    fireEvent.click(screen.getByRole("button", { name: /Disconnect/i }));
    const buttons = await screen.findAllByRole("button", { name: "Disconnect" });
    fireEvent.click(buttons[buttons.length - 1]!);

    await waitFor(() => {
      expect(onUserRefresh).toHaveBeenCalledWith({
        ...connectedUser,
        oauthAccounts: {
          google: { connected: true, email: "member@gmail.com" },
          github: {
            connected: false,
            username: null,
            scopes: [],
            hasRepoScope: false,
          },
        },
      });
      expect(screen.queryByText(/Disconnect GitHub account\?/i)).toBeNull();
      expect(screen.queryByRole("alert")).toBeNull();
    });
  });
});
