import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { authApi } from "@/apis/auth.api";
import { useAuthStore } from "@/stores/auth.store";
import { AvatarSection } from "../AvatarSection";
import type { UserProfile } from "@/types";

describe("AvatarSection dialog", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAuthStore.getState().clearAuth();
  });

  it("closes the image URL dialog with Escape", async () => {
    render(<AvatarSection currentAvatarUrl={null} onAvatarChange={() => undefined} />);

    fireEvent.click(screen.getByRole("button", { name: "Change photo" }));
    const dialog = screen.getByRole("dialog", { name: "Change Profile Photo" });
    fireEvent.keyDown(dialog, { key: "Escape", code: "Escape" });

    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "Change Profile Photo" })).toBeNull();
    });
  });

  it("preserves oauthAccounts when uploadAvatar returns a profile without oauthAccounts", async () => {
    const existing: UserProfile = {
      id: "u-1",
      email: "member@nexora.dev",
      fullName: "Member",
      avatarUrl: null,
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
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
    useAuthStore.getState().setUser(existing);

    const updatedWithoutOAuth: UserProfile = {
      id: "u-1",
      email: "member@nexora.dev",
      fullName: "Member",
      avatarUrl: "/api/v1/auth/avatars/new.png",
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-02T00:00:00.000Z",
    };
    vi.spyOn(authApi, "uploadAvatar").mockResolvedValueOnce(updatedWithoutOAuth);

    const onAvatarChange = vi.fn();
    const { container } = render(
      <AvatarSection currentAvatarUrl={null} onAvatarChange={onAvatarChange} />
    );
    const input = container.querySelector('input[type="file"]') as HTMLInputElement;
    const file = new File(["png-bytes"], "avatar.png", { type: "image/png" });
    fireEvent.change(input, { target: { files: [file] } });

    await waitFor(() => {
      expect(onAvatarChange).toHaveBeenCalledWith("/api/v1/auth/avatars/new.png");
      expect(useAuthStore.getState().user?.oauthAccounts?.github.username).toBe(
        "octocat"
      );
      expect(useAuthStore.getState().user?.oauthAccounts?.google.email).toBe(
        "member@gmail.com"
      );
    });
  });
});
