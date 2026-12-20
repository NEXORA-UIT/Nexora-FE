import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { UserMenu } from "../UserMenu";
import { useAuthStore } from "@/stores/auth.store";

function CurrentPath() {
  const location = useLocation();
  return <span data-testid="current-path">{location.pathname}</span>;
}

function renderUserMenu(onLogoutClick = vi.fn()) {
  return render(
    <MemoryRouter initialEntries={["/home"]}>
      <CurrentPath />
      <UserMenu onLogoutClick={onLogoutClick} />
    </MemoryRouter>
  );
}

describe("UserMenu", () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
  });

  it("shows System Admin menu item and navigates to /admin for SYSTEM_ADMIN users", async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: "admin-token",
      refreshToken: "refresh-token",
      user: {
        id: "admin-1",
        email: "admin@nexora.dev",
        fullName: "Admin User",
        avatarUrl: null,
        systemRole: "SYSTEM_ADMIN",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });

    renderUserMenu();

    const trigger = screen.getByRole("button", { name: /account menu/i });
    fireEvent.keyDown(trigger, { key: "Enter" });

    const adminItem = await screen.findByRole("menuitem", { name: /system admin/i });
    expect(adminItem).toBeTruthy();

    fireEvent.click(adminItem);
    expect(screen.getByTestId("current-path").textContent).toBe("/admin");
  });

  it("hides System Admin menu item for non-admin users", async () => {
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: "user-token",
      refreshToken: "refresh-token",
      user: {
        id: "user-1",
        email: "member@nexora.dev",
        fullName: "Member User",
        avatarUrl: null,
        systemRole: "USER",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });

    renderUserMenu();

    const trigger = screen.getByRole("button", { name: /account menu/i });
    fireEvent.keyDown(trigger, { key: "Enter" });

    expect(await screen.findByRole("menuitem", { name: /profile/i })).toBeTruthy();
    expect(screen.queryByRole("menuitem", { name: /system admin/i })).toBeNull();
  });
});
