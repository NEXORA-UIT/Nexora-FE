import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { toast } from "sonner";
import { boardApi } from "@/apis/board.api";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { workspaceApi } from "@/apis/workspace.api";
import { ROUTES } from "@/constants/routes";
import { useAuthStore } from "@/stores/auth.store";
import { useKnowledgeBaseStore } from "@/stores/knowledge-base.store";
import type { KnowledgeDocument, RAGAnswer } from "@/types/knowledge-base";
import { KnowledgeBasePage } from "../KnowledgeBasePage";

vi.mock("@/hooks", () => ({
  useWorkspaceBoards: () => ({
    workspace: { id: "ws-1", name: "Engineering" },
    boards: [
      { id: "b-1", workspaceId: "ws-1", name: "Core Platform", title: "Core Platform" },
      { id: "b-2", workspaceId: "ws-1", name: "Website Redesign", title: "Website Redesign" },
    ],
    isLoading: false,
  }),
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
    <MemoryRouter initialEntries={["/knowledge-base"]}>
      <Routes>
        <Route path="/knowledge-base" element={<KnowledgeBasePage />} />
        <Route path={ROUTES.AI_ASSISTANT} element={<AiAssistantLocationProbe />} />
      </Routes>
    </MemoryRouter>
  );
}

describe("KnowledgeBasePage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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

  it("renders two-column layout and allows PM/OWNER to see Upload Document button", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "A", role: "PM" },
    ]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    const { container } = renderPage();

    expect(screen.getByRole("heading", { name: /Knowledge Base/i })).toBeDefined();
    expect(container.querySelector(".lg\\:grid-cols-12")).not.toBeNull();
    expect(container.querySelector(".lg\\:col-span-7")).not.toBeNull();
    expect(container.querySelector(".lg\\:col-span-5")).not.toBeNull();
    expect(await screen.findByRole("button", { name: /Upload Document/i })).toBeDefined();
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
      expect(screen.getByText("Architecture.pdf")).toBeDefined();
    });
    expect(screen.queryByRole("button", { name: /Upload Document/i })).toBeNull();
  });

  it("shows AI maintenance banner on 503 AI_SERVICE_DISABLED without blocking documents", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Architecture.pdf")).toBeDefined();
    });

    act(() => {
      useKnowledgeBaseStore.setState({
        aiDisabledMessage: "AI services are temporarily disabled for maintenance.",
      });
    });

    expect(
      await screen.findByText(/AI services are temporarily disabled for maintenance\./i)
    ).toBeDefined();
    expect(screen.getByText("Architecture.pdf")).toBeDefined();
  });

  it("opens preview drawer on citation click and shows toast if source document is missing", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    const answer: RAGAnswer = {
      question: "Where is the diagram?",
      boardId: "b-1",
      answer: "On page 2 of Architecture.pdf.",
      refused: false,
      citations: [
        {
          chunkId: "c-1",
          documentId: "doc-1",
          fileName: "Architecture.pdf",
          pageNumber: 2,
          snippet: "System topology",
        },
        {
          chunkId: "c-2",
          documentId: "doc-missing",
          fileName: "Deleted.pdf",
          pageNumber: 1,
          snippet: "Old snippet",
        },
      ],
    };

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Architecture.pdf")).toBeDefined();
    });

    act(() => {
      useKnowledgeBaseStore.setState({ ragAnswer: answer });
    });

    fireEvent.click(await screen.findByRole("button", { name: /Deleted\.pdf/i }));
    expect(toast.error).toHaveBeenCalledWith("Source document is no longer available.");

    fireEvent.click(screen.getByRole("button", { name: /Architecture\.pdf.*Page 2/i }));
    expect(
      await screen.findByRole("dialog", { name: /Document preview: Architecture\.pdf/i })
    ).toBeDefined();
  });

  it("navigates to AI Assistant with seedContext state on Continue in AI Assistant", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    const citations = [
      {
        chunkId: "c-1",
        documentId: "doc-1",
        fileName: "Architecture.pdf",
        pageNumber: 2,
        snippet: "Topology",
      },
    ];

    renderPage();
    await waitFor(() => {
      expect(screen.getByText("Architecture.pdf")).toBeDefined();
    });

    act(() => {
      useKnowledgeBaseStore.setState({
        activeBoardId: "b-1",
        ragAnswer: {
          question: "Summarize architecture",
          boardId: "b-1",
          answer: "Three-tier architecture.",
          refused: false,
          citations,
        },
      });
    });

    fireEvent.click(await screen.findByRole("button", { name: /Continue in AI Assistant/i }));
    expect(await screen.findByTestId("ai-search")).toBeDefined();
    expect(screen.getByTestId("ai-search").textContent).toBe("?boardId=b-1");
    expect(JSON.parse(screen.getByTestId("ai-state").textContent || "{}")).toEqual({
      seedContext: {
        boardId: "b-1",
        question: "Summarize architecture",
        citations,
      },
    });
  });

  it("switches to Playbook & Guides tab clearly labeled as static guides", async () => {
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({ items: [] });

    renderPage();
    fireEvent.click(screen.getByRole("button", { name: /Playbook & Guides/i }));

    expect(screen.getByText(/Static guides/i)).toBeDefined();
    expect(screen.getByLabelText(/Search articles/i)).toBeDefined();
    expect(screen.getByText(/Filter by category/i)).toBeDefined();
    await waitFor(() => {
      expect(boardApi.getBoardMembers).toHaveBeenCalled();
    });
  });
});
