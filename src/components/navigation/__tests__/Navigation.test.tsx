import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { boardApi } from "@/apis/board.api";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import { Sidebar } from "../Sidebar";
import { Topbar } from "../Topbar";
import { useWorkspaceStore } from "@/stores/workspace.store";

vi.mock("@/apis/notifications.api", () => ({
  notificationsApi: {
    getUnreadCount: vi.fn().mockResolvedValue(0),
    list: vi.fn().mockResolvedValue({ data: [], page: 1, limit: 20, total: 0, totalPages: 0 }),
    markAllRead: vi.fn(),
    markRead: vi.fn(),
    remove: vi.fn(),
  },
}));

function CurrentPath() {
  const location = useLocation();
  return <span data-testid="current-path">{location.pathname}</span>;
}

function renderNavigation() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={["/home"]}>
        <CurrentPath />
        <Topbar />
        <Sidebar />
      </MemoryRouter>
    </QueryClientProvider>
  );
}

describe("app navigation", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(boardApi, "getBoards").mockResolvedValue([]);
    useWorkspaceStore.getState().resetWorkspaceState();
    useWorkspaceStore.setState({
      isInitialized: true,
      isLoading: false,
      workspaces: [
        {
          id: "workspace-1",
          name: "Core Platform",
          slug: "core-platform",
          status: "active",
          description: "",
          teamType: "Software Engineering",
          initials: "CP",
        },
      ],
      activeWorkspaceId: "workspace-1",
    });
  });

  it("opens search and reports sidebar load failures", async () => {
    vi.mocked(boardApi.getBoards).mockRejectedValue(new Error("offline"));
    const open = vi.fn();
    window.addEventListener("nexora:open-palette", open, { once: true });
    renderNavigation();
    fireEvent.click(screen.getByLabelText(/Search and jump/));
    expect(open).toHaveBeenCalled();
    expect(await screen.findByText(/Could not load boards/)).toBeTruthy();
  });
  it("links each product area to its real route including AI Assistant", () => {
    renderNavigation();

    expect(screen.getByRole("link", { name: "Overview" }).getAttribute("href")).toBe("/boards");
    expect(screen.getByRole("link", { name: "My Tasks" }).getAttribute("href")).toBe("/tasks");
    expect(screen.getByRole("link", { name: "Calendar" }).getAttribute("href")).toBe("/calendar");
    expect(screen.getByRole("link", { name: "Quick Notes" }).getAttribute("href")).toBe(
      "/quick-notes"
    );
    expect(screen.getByRole("link", { name: "Knowledge Base" }).getAttribute("href")).toBe(
      "/knowledge"
    );
    expect(screen.getByRole("link", { name: "Help & Docs" }).getAttribute("href")).toBe("/help");
    expect(screen.getByRole("link", { name: "AI Assistant" }).getAttribute("href")).toBe(
      "/assistant"
    );
  });

  it("routes Create to Boards and opens the functional notification center", async () => {
    renderNavigation();

    fireEvent.keyDown(within(screen.getByRole("banner")).getByLabelText("Create menu"), {
      key: "Enter",
    });
    fireEvent.click(await screen.findByRole("menuitem", { name: "New Board" }));
    expect(screen.getByTestId("current-path").textContent).toBe("/boards");
    expect(screen.queryByPlaceholderText(/search projects/i)).toBeNull();
    fireEvent.keyDown(screen.getByRole("button", { name: /notifications/i }), { key: "Enter" });
    expect(await screen.findByRole("heading", { name: /notifications/i })).toBeTruthy();
  });
});
