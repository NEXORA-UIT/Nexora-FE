import { beforeEach, describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { SystemAdminRoute } from "../SystemAdminRoute";
import { useAuthStore } from "@/stores/auth.store";

function renderAdminRoute() {
  return render(
    <MemoryRouter initialEntries={["/admin"]}>
      <Routes>
        <Route
          path="/admin"
          element={
            <SystemAdminRoute>
              <div>Admin Dashboard Content</div>
            </SystemAdminRoute>
          }
        />
        <Route path="/home" element={<div>Home Page</div>} />
        <Route path="/login" element={<div>Login Page</div>} />
      </Routes>
    </MemoryRouter>
  );
}

describe("SystemAdminRoute", () => {
  beforeEach(() => {
    useAuthStore.getState().clearAuth();
  });

  it("allows SYSTEM_ADMIN users to access the route", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: "admin-token",
      refreshToken: "refresh-token",
      user: {
        id: "admin-1",
        email: "admin@nexora.dev",
        fullName: "Admin",
        avatarUrl: null,
        systemRole: "SYSTEM_ADMIN",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });

    renderAdminRoute();
    expect(screen.getByText("Admin Dashboard Content")).toBeTruthy();
  });

  it("redirects regular users to /home", () => {
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: "user-token",
      refreshToken: "refresh-token",
      user: {
        id: "user-1",
        email: "user@nexora.dev",
        fullName: "Normal User",
        avatarUrl: null,
        systemRole: "USER",
        status: "ACTIVE",
        createdAt: "2026-01-01T00:00:00.000Z",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    });

    renderAdminRoute();
    expect(screen.getByText("Home Page")).toBeTruthy();
    expect(screen.queryByText("Admin Dashboard Content")).toBeNull();
  });

  it("redirects unauthenticated users to /login", () => {
    renderAdminRoute();
    expect(screen.getByText("Login Page")).toBeTruthy();
    expect(screen.queryByText("Admin Dashboard Content")).toBeNull();
  });
});
