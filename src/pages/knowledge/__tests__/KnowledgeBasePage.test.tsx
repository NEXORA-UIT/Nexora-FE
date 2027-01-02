import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { wikiApi } from "@/apis/wiki.api";
import { workspaceApi } from "@/apis/workspace.api";
import { ROUTES } from "@/constants/routes";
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
    info: vi.fn(),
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

function renderPage(initialEntry: string = ROUTES.KNOWLEDGE_BASE) {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path={ROUTES.KNOWLEDGE_BASE} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_PAGES} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_PAGE_DETAIL} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_SPACES} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_SPACE_DETAIL} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_FILES} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_GRAPH} element={<KnowledgeBasePage />} />
        <Route path={ROUTES.WIKI_TRASH} element={<KnowledgeBasePage />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("KnowledgeBasePage (Horizontal Wiki Shell)", () => {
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
    vi.spyOn(wikiApi, "listWorkspaceFiles").mockResolvedValue({
      items: [
        {
          id: "doc-1",
          fileName: "Architecture.pdf",
          sizeBytes: 2048,
          status: "READY",
          boardId: "b-1",
          boardName: "Core Platform",
          sourceType: "wiki_upload",
        },
      ],
      total: 1,
    });
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });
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

  it("renders zero <aside> elements, no blue hero, and shows calm empty state on /knowledge", async () => {
    const { container } = renderPage(ROUTES.KNOWLEDGE_BASE);

    expect(container.querySelector("aside")).toBeNull();
    expect(screen.queryByText(/AI Knowledge Center/i)).toBeNull();
    expect(screen.queryByText(/VECTOR KNOWLEDGE INDEX/i)).toBeNull();
    expect(await screen.findByText("Keep what the team needs to know")).toBeDefined();
  });

  it("renders compact Files toolbar and DocumentTable directly on /knowledge/files", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "PM" },
    ]);

    renderPage(ROUTES.WIKI_FILES);

    expect(await screen.findByRole("heading", { name: /^Files$/i })).toBeDefined();
    expect(await screen.findByRole("button", { name: /^Upload$/i })).toBeDefined();
    expect(screen.getAllByText("Architecture.pdf").length).toBeGreaterThan(0);
    expect(screen.queryByText(/AI Knowledge Center/i)).toBeNull();
  });

  it("hides Upload button for MEMBER role on /knowledge/files", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "MEMBER" },
    ]);

    renderPage(ROUTES.WIKI_FILES);

    await waitFor(() => {
      expect(screen.getAllByText("Architecture.pdf").length).toBeGreaterThan(0);
    });
    expect(screen.queryByRole("button", { name: /^Upload$/i })).toBeNull();
  });

  it("opens /knowledge/pages/:pageId directly from URL route", async () => {
    vi.spyOn(wikiApi, "getPage").mockResolvedValueOnce({
      id: "page-123",
      workspaceId: "ws-1",
      boardId: null,
      parentId: null,
      slug: "arch-spec",
      title: "Architecture Spec",
      contentMarkdown: "Clean design.",
      visibility: "WORKSPACE",
      allowedUserIds: [],
      allowedFunctionalRoles: [],
      isPinned: false,
      indexStatus: "READY",
      lastIndexedAt: null,
      chunkCount: 2,
      version: 1,
      createdBy: "u-1",
      updatedBy: "u-1",
      deletedAt: null,
      createdAt: "2026-12-20T00:00:00.000Z",
      updatedAt: "2026-12-20T00:00:00.000Z",
      outgoingLinks: [],
      backlinks: [],
    });

    renderPage("/knowledge/pages/page-123");

    expect(
      await screen.findByRole("heading", { name: "Architecture Spec", level: 1 })
    ).toBeDefined();
  });

  it("shows pollingError warning banner and reloads documents on Refresh click", async () => {
    const listSpy = vi.spyOn(knowledgeBaseApi, "listDocuments").mockResolvedValue([makeDoc()]);

    renderPage(ROUTES.WIKI_FILES);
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

    renderPage(ROUTES.WIKI_FILES);
    await waitFor(() => {
      expect(knowledgeBaseApi.listDocuments).toHaveBeenCalledWith("b-active");
    });
    expect(useKnowledgeBaseStore.getState().activeBoardId).toBe("b-active");
  });

  it("seeds starter structure from calm empty state and navigates to Overview page", async () => {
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

    renderPage(ROUTES.KNOWLEDGE_BASE);
    fireEvent.click(await screen.findByRole("button", { name: /Use suggested structure/i }));

    await waitFor(() => {
      expect(seedSpy).toHaveBeenCalledWith("ws-1");
      expect(screen.getByRole("heading", { name: "Overview" })).toBeDefined();
    });
  });
});
