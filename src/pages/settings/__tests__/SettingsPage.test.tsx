import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { toast } from "sonner";
import { SettingsPage } from "../SettingsPage";
import { useAuthStore } from "@/stores/auth.store";
import { profileApi } from "@/apis/profile.api";
import type { UserProfile } from "@/types";

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

const memberWithGitHub: UserProfile = {
  id: "u-member",
  email: "member@nexora.dev",
  fullName: "Member One",
  avatarUrl: null,
  systemRole: "USER",
  status: "ACTIVE",
  createdAt: "2026-10-01T00:00:00.000Z",
  updatedAt: "2026-10-01T00:00:00.000Z",
  oauthAccounts: {
    google: { connected: false, email: null },
    github: {
      connected: true,
      username: "octocat",
      scopes: ["repo", "admin:repo_hook"],
      hasRepoScope: true,
    },
  },
};

function renderSettings(initialEntry: string | { pathname: string; search?: string; state?: unknown } = "/settings") {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/settings" element={<SettingsPage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("SettingsPage Connected Accounts tab", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().setUser(memberWithGitHub);
    vi.spyOn(profileApi, "getProfile").mockResolvedValue(memberWithGitHub);
  });

  it("opens Connected Accounts directly from ?tab=connections for MEMBER users", async () => {
    renderSettings("/settings?tab=connections");

    const tab = await screen.findByRole("tab", { name: /Connected Accounts/i });
    expect(tab.getAttribute("aria-selected")).toBe("true");
    expect(await screen.findByText("@octocat")).toBeDefined();
    expect(screen.getByText("repo", { selector: "span" })).toBeDefined();
  });

  it("updates aria-selected when switching between tabs", async () => {
    renderSettings("/settings");

    const profileTab = screen.getByRole("tab", { name: /^Profile$/i });
    const connectionsTab = screen.getByRole("tab", { name: /Connected Accounts/i });
    expect(profileTab.getAttribute("aria-selected")).toBe("true");
    expect(connectionsTab.getAttribute("aria-selected")).toBe("false");

    fireEvent.click(connectionsTab);
    expect(connectionsTab.getAttribute("aria-selected")).toBe("true");
    expect(profileTab.getAttribute("aria-selected")).toBe("false");
    expect(await screen.findByText("@octocat")).toBeDefined();
  });

  it("shows a success toast when returning with githubConnected state", async () => {
    renderSettings({
      pathname: "/settings",
      search: "?tab=connections",
      state: { githubConnected: true, providerUsername: "octocat" },
    });

    await waitFor(() => {
      expect(toast.success).toHaveBeenCalledWith(
        expect.stringContaining("@octocat")
      );
    });
  });

  it("preserves oauthAccounts when PATCH /auth/me returns a user without oauthAccounts", async () => {
    const updatedWithoutOAuth: UserProfile = {
      id: "u-member",
      email: "member@nexora.dev",
      fullName: "Member Renamed",
      avatarUrl: null,
      systemRole: "USER",
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-02T00:00:00.000Z",
    };
    vi.spyOn(profileApi, "updateProfile").mockResolvedValueOnce(updatedWithoutOAuth);

    renderSettings("/settings");

    const nameInput = await screen.findByLabelText(/Full name/i);
    fireEvent.change(nameInput, { target: { value: "Member Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: /Save changes/i }));

    await waitFor(() => {
      expect(profileApi.updateProfile).toHaveBeenCalled();
      expect(useAuthStore.getState().user?.fullName).toBe("Member Renamed");
      expect(useAuthStore.getState().user?.oauthAccounts?.github.username).toBe(
        "octocat"
      );
    });

    fireEvent.click(screen.getByRole("tab", { name: /Connected Accounts/i }));
    expect(await screen.findByText("@octocat")).toBeDefined();
    expect(screen.getByText("repo", { selector: "span" })).toBeDefined();
  });
});
