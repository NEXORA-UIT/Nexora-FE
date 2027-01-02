import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { wikiApi } from "@/apis/wiki.api";
import { workspaceApi } from "@/apis/workspace.api";
import { ROUTES } from "@/constants/routes";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import { useKnowledgeBaseStore } from "@/stores/knowledge-base.store";
import type { KnowledgeDocument } from "@/types/knowledge-base";
import { KnowledgeBasePage } from "../KnowledgeBasePage";

const mockUseWorkspaceBoards = vi.fn();

vi.mock("@/hooks", () => ({
  useWorkspaceBoards: () => mockUseWorkspaceBoards(),
}));

vi.mock("sonner", () => ({
  toast: {
    success: vi.fn(),
    error: vi.fn(),
  },
}));

function makeDoc(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    id: "doc-1",
    boardId: "b-1",
    fileName: "Architecture.pdf",
    fileExtension: "pdf",
    fileSize: 2048,
    status: "READY",
    chunkCount: 6,
    uploaderName: "Alice",
    errorMessage: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function AiAssistantLocationProbe() {
  const location = useLocation();
  return (
    <div>
      <div data-testid="ai-search">{location.search}</div>
      <div data-testid="ai-state">{JSON.stringify(location.state)}</div>
    </div>
  );
}

function renderPage() {
  return render(
    <MemoryRouter initialEntries={[ROUTES.KNOWLEDGE_BASE]}>
      <Routes>
        <Route path={ROUTES.KNOWLEDGE_BASE} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.AI_ASSISTANT} element={<AiAssistantLocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("KnowledgeBasePage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockUseWorkspaceBoards.mockReturnValue({
      workspace: { id: "ws-1", name: "Engineering" },
      boards: [
        {
          id: "b-1",
          workspaceId: "ws-1",
          name: "Core Platform",
          title: "Core Platform",
          status: "active",
        },
        {
          id: "b-2",
          workspaceId: "ws-1",
          name: "Website Redesign",
          title: "Website Redesign",
          status: "active",
        },
      ],
      isLoading: false,
    });
    useKnowledgeBaseStore.getState().resetStore();
    useAuthStore.setState({
      user: {
        id: "u-1",
        email: "alice@nexora.dev",
        fullName: "Alice",
        avatarUrl: null,
      },
      isAuthenticated: true,
    } as never);
    vi.spyOn(knowledgeBaseApi, "listDocuments").mockResolvedValue([makeDoc()]);
    vi.spyOn(knowledgeBaseApi, "listRagHistory").mockResolvedValue([]);
    vi.spyOn(wikiApi, "getTree").mockResolvedValue({
      workspacePages: [],
      boardSpaces: [],
    });
    vi.spyOn(knowledgeBaseApi, "downloadDocument").mockResolvedValue({
      blob: new Blob(["%PDF-1.4"], { type: "application/pdf" }),
      fileName: "Architecture.pdf",
      mimeType: "application/pdf",
    });
    Object.defineProperty(URL, "createObjectURL", {
      value: vi.fn(() => "blob:http://localhost/kb-preview"),
      configurable: true,
      writable: true,
    });
    Object.defineProperty(URL, "revokeObjectURL", {
      value: vi.fn(),
      configurable: true,
      writable: true,
    });
  });

  it("renders unified DocumentTable without duplicate Ask RAG panel and opens Copilot drawer", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "PM" },
    ]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });
    useAiCopilotStore.getState().resetStore();

    renderPage();

    expect(screen.getByRole("heading", { name: /Knowledge Base/i })).toBeDefined();
    expect(screen.queryByRole("heading", { name: /Ask RAG/i })).toBeNull();
    expect(await screen.findByRole("button", { name: /Upload Document/i })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Ask AI Copilot/i }));
    expect(useAiCopilotStore.getState().isOpen).toBe(true);
    expect(useAiCopilotStore.getState().activeBoardId).toBe("b-1");
  });

  it("hides Upload Document button for MEMBER role", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "MEMBER" },
    ]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({
      items: [
        {
          id: "wm-1",
          workspaceId: "ws-1",
          userId: "u-1",
          role: "MEMBER",
          createdAt: "2026-12-20T00:00:00.000Z",
          updatedAt: "2026-12-20T00:00:00.000Z",
          endedAt: null,
          user: { id: "u-1", email: "alice@nexora.dev", fullName: "Alice", status: "ACTIVE" },
        },
      ],
    });

    renderPage();

    await waitFor(() => {
      expect(screen.getAllByText("Architecture.pdf").length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole("button", { name: /Upload Document/i })).toBeNull();
  });

  it("switches to Playbook & Guides tab clearly labeled as static guides", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: /Playbook & Guides/i }));
    expect(screen.getByText(/Static guides/i)).toBeDefined();
    expect(screen.getByLabelText(/Search articles/i)).toBeDefined();
    expect(screen.getByText(/Filter by category/i)).toBeDefined();
    await waitFor(() => {
      expect(boardApi.getBoardMembers).toHaveBeenCalled();
    });
  });

  it("opens delete confirmation dialog instead of deleting immediately from preview drawer", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "PM" },
    ]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });
    const deleteSpy = vi.spyOn(knowledgeBaseApi, "deleteDocument").mockResolvedValue({
      id: "doc-1",
      deleted: true,
    });

    renderPage();
    fireEvent.click((await screen.findAllByLabelText(/Preview Architecture\.pdf/i))[0]!);
    const drawer = await screen.findByRole("dialog", { name: /Architecture\.pdf/i });
    expect(drawer).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    expect(deleteSpy).not.toHaveBeenCalled();
    expect(await screen.findByText(/Delete Knowledge Document/i)).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /Delete Document/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("doc-1");
    });
  });

  it("skips archived boards and selects the first active board", async () => {
    mockUseWorkspaceBoards.mockReturnValue({
      workspace: { id: "ws-1", name: "Engineering" },
      boards: [
        {
          id: "b-archived",
          workspaceId: "ws-1",
          name: "Old Board",
          title: "Old Board",
          status: "archived",
        },
        {
          id: "b-active",
          workspaceId: "ws-1",
          name: "Active Board",
          title: "Active Board",
          status: "active",
        },
      ],
      isLoading: false,
    });
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    renderPage();
    await waitFor(() => {
      expect(knowledgeBaseApi.listDocuments).toHaveBeenCalledWith("b-active");
    });
    expect(useKnowledgeBaseStore.getState().activeBoardId).toBe("b-active");
  });

  it("clears previous board state when switching to a workspace with zero boards", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    const { rerender } = renderPage();
    await waitFor(() => {
      expect(screen.getAllByText("Architecture.pdf").length).toBeGreaterThan(0);
    });

    mockUseWorkspaceBoards.mockReturnValue({
      workspace: { id: "ws-empty", name: "Empty" },
      boards: [],
      isLoading: false,
    });
    rerender(
      <MemoryRouter initialEntries={[ROUTES.KNOWLEDGE_BASE]}>
        <Routes>
          <Route path={ROUTES.KNOWLEDGE_BASE} element={<KnowledgeBasePage />} />
          <Route path={ROUTES.AI_ASSISTANT} element={<AiAssistantLocationProbe />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(useKnowledgeBaseStore.getState().activeBoardId).toBeNull();
      expect(useKnowledgeBaseStore.getState().documents).toEqual([]);
    });
  });

  it("renders Living Wiki smart empty state and seeds starter structure opening Overview", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    const overviewSummary = {
      id: "wiki-overview",
      workspaceId: "ws-1",
      boardId: null,
      parentId: null,
      slug: "overview",
      title: "Overview",
      visibility: "WORKSPACE" as const,
      allowedUserIds: [],
      allowedFunctionalRoles: [],
      isPinned: true,
      indexStatus: "READY" as const,
      lastIndexedAt: null,
      chunkCount: 1,
      version: 1,
      createdBy: "u-1",
      updatedBy: "u-1",
      deletedAt: null,
      createdAt: "2026-12-20T00:00:00.000Z",
      updatedAt: "2026-12-20T00:00:00.000Z",
    };

    const seedSpy = vi.spyOn(wikiApi, "seedStructure").mockResolvedValueOnce({
      created: 5,
      existing: 0,
      pages: [overviewSummary],
    });
    vi.spyOn(wikiApi, "getPage").mockResolvedValueOnce({
      ...overviewSummary,
      contentMarkdown: "# Workspace Overview\nWelcome.",
      outgoingLinks: [],
      backlinks: [],
    });

    renderPage();
    fireEvent.click(await screen.findByRole("button", { name: /Use suggested structure/i }));

    await waitFor(() => {
      expect(seedSpy).toHaveBeenCalledWith("ws-1");
      expect(screen.getByRole("heading", { name: "Overview" })).toBeDefined();
    });
  });

  it("shows pollingError warning banner and reloads documents on Refresh click", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });
    const listSpy = vi.spyOn(knowledgeBaseApi, "listDocuments").mockResolvedValue([makeDoc()]);

    renderPage();
    await waitFor(() => expect(screen.getAllByText("Architecture.pdf").length).toBeGreaterThan(0));
    const baselineCalls = listSpy.mock.calls.length;

    act(() => {
      useKnowledgeBaseStore.setState({
        pollingError:
          "Could not refresh document status automatically. Please refresh to check progress.",
      });
    });

    const banner = await screen.findByRole("status");
    expect(banner.textContent).toContain("Could not refresh document status automatically");
    fireEvent.click(screen.getByRole("button", { name: /^Refresh$/i }));

    await waitFor(() => {
      expect(listSpy.mock.calls.length).toBeGreaterThan(baselineCalls);
      expect(useKnowledgeBaseStore.getState().pollingError).toBeNull();
    });
  });
});
