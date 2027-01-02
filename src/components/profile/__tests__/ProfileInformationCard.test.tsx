import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/apis/client";
import { profileApi } from "@/apis/profile.api";
import { ProfileInformationCard } from "@/components/profile/ProfileInformationCard";
import type { UserProfile } from "@/types";

describe("ProfileInformationCard", () => {
  beforeEach(() => vi.restoreAllMocks());

  it("keeps the member's name and presents update errors in English", async () => {
    const user: UserProfile = {
      id: "user-1",
      email: "dat@example.com",
      fullName: "Đạt Nguyễn",
      avatarUrl: null,
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    vi.spyOn(profileApi, "updateProfile").mockRejectedValueOnce(
      new ApiError("Không thể cập nhật thông tin", "PROFILE_UPDATE_FAILED", 400)
    );

    render(<ProfileInformationCard user={user} />);
    const nameInput = screen.getByPlaceholderText("e.g. Alex Nguyen");
    expect((nameInput as HTMLInputElement).value).toBe("Đạt Nguyễn");
    fireEvent.change(nameInput, { target: { value: "Dat Nguyen" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(screen.getByText("Failed to update profile information.")).toBeTruthy();
    });
    expect(screen.queryByText("Không thể cập nhật thông tin")).toBeNull();
  });

  it("saves Unicode headline, skills, and bio and resets from server response", async () => {
    const user: UserProfile = {
      id: "user-1",
      email: "dat@example.com",
      fullName: "Đạt Phan",
      avatarUrl: null,
      headline: null,
      skills: undefined,
      bio: null,
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    const updateSpy = vi.spyOn(profileApi, "updateProfile").mockResolvedValueOnce({
      ...user,
      headline: "Kỹ sư Frontend",
      skills: ["React", "Kiểm thử UI"],
      bio: "Xây dựng trải nghiệm người dùng tối giản.",
    });

    render(<ProfileInformationCard user={user} />);

    // Global vs board scope hint is visible
    expect(screen.getByText(/global profile/i)).toBeTruthy();

    fireEvent.change(screen.getByLabelText("Headline"), {
      target: { value: "  Kỹ sư Frontend  " },
    });

    const skillsInput = screen.getByLabelText("Skills");
    fireEvent.change(skillsInput, { target: { value: "React" } });
    fireEvent.keyDown(skillsInput, { key: "Enter" });
    fireEvent.change(skillsInput, { target: { value: "Kiểm thử UI" } });
    fireEvent.keyDown(skillsInput, { key: "Enter" });

    fireEvent.change(screen.getByLabelText("Bio"), {
      target: { value: "  Xây dựng trải nghiệm người dùng tối giản.  " },
    });

    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        fullName: "Đạt Phan",
        avatarUrl: null,
        headline: "Kỹ sư Frontend",
        skills: ["React", "Kiểm thử UI"],
        bio: "Xây dựng trải nghiệm người dùng tối giản.",
      });
    });

    expect(
      screen.getByText("Profile information updated successfully.")
    ).toBeTruthy();
  });

  it("sends null when headline and bio are cleared", async () => {
    const user: UserProfile = {
      id: "user-1",
      email: "dat@example.com",
      fullName: "Đạt Phan",
      avatarUrl: null,
      headline: "Lead Engineer",
      skills: ["React"],
      bio: "Existing bio",
      status: "ACTIVE",
      createdAt: "2026-10-01T00:00:00.000Z",
      updatedAt: "2026-10-01T00:00:00.000Z",
    };
    const updateSpy = vi.spyOn(profileApi, "updateProfile").mockResolvedValueOnce({
      ...user,
      headline: null,
      bio: null,
    });

    render(<ProfileInformationCard user={user} />);

    fireEvent.change(screen.getByLabelText("Headline"), { target: { value: "   " } });
    fireEvent.change(screen.getByLabelText("Bio"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: "Save changes" }));

    await waitFor(() => {
      expect(updateSpy).toHaveBeenCalledWith({
        fullName: "Đạt Phan",
        avatarUrl: null,
        headline: null,
        skills: ["React"],
        bio: null,
      });
    });
  });
});
