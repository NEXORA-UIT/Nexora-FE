import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes, useLocation } from "react-router-dom";
import { aiApi } from "@/apis/ai.api";
import { boardApi } from "@/apis/board.api";
import { cardCoreApi } from "@/apis/card";
import { listApi } from "@/apis/list.api";
import { workspaceApi } from "@/apis/workspace.api";
import { toast } from "sonner";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { RealtimeEvent } from "@/types/realtime";
import { AiAssistantPage } from "../AiAssistantPage";

let realtimeHandler: ((event: RealtimeEvent) => void) | null = null;
const mockClient = {
  onEvent: vi.fn((cb: (event: RealtimeEvent) => void) => {
    realtimeHandler = cb;
    return () => {
      if (realtimeHandler === cb) realtimeHandler = null;
    };
  }),
};

vi.mock("@/providers/realtime-hooks", () => ({
  useRealtime: () => ({ client: mockClient, status: "connected" }),
}));

describe("AiAssistantPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    realtimeHandler = null;
    useAuthStore.setState({
      isAuthenticated: true,
      accessToken: "tok-1",
      user: {
        id: "u-1",
        email: "alice@nexora.dev",
        fullName: "Alice",
        avatarUrl: null,
      } as never,
    });
    vi.spyOn(listApi, "getBoardLists").mockResolvedValue([]);
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "AL", role: "PM" },
    ]);
    vi.spyOn(cardCoreApi, "getBoardCards").mockResolvedValue([]);
    vi.spyOn(workspaceApi, "listWorkspaceMembers").mockResolvedValue({
      items: [],
      pagination: { page: 1, limit: 50, total: 0, totalPages: 1 },
    } as never);
    useWorkspaceStore.setState({
      workspaces: [
        {
          id: "ws-1",
          name: "Main Workspace",
          slug: "main-ws",
          status: "active",
          description: "",
          teamType: "engineering",
          initials: "MW",
        },
      ],
      activeWorkspaceId: "ws-1",
    });
    useAiCopilotStore.getState().resetStore();

    vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      {
        id: "board-archived",
        workspaceId: "ws-1",
        name: "Old Archived",
        title: "Old Archived",
        status: "archived",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "board-1",
        workspaceId: "ws-1",
        name: "Engineering Kanban",
        title: "Engineering Kanban",
        status: "active",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ]);
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([
      {
        id: "conv-1",
        boardId: "board-1",
        userId: "u-1",
        title: "Sprint Goals",
        createdAt: "2026-12-20T00:00:00.000Z",
        updatedAt: "2026-12-20T00:00:00.000Z",
      },
    ]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
  });

  it("renders sidebar, skips archived boards, and displays messages", async () => {
    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Sprint Goals")).toBeDefined();
    expect(screen.queryByText("Old Archived")).toBeNull();

    act(() => {
      useAiCopilotStore.setState({
        messages: [
          {
            id: "msg-1",
            sender: "assistant",
            text: "Hello! I am your Nexora AI Assistant.",
            timestamp: "10:30",
            isPersisted: true,
          },
        ],
      });
    });

    expect(await screen.findByText(/Hello! I am your Nexora AI Assistant\./i)).toBeDefined();
    expect(screen.getByPlaceholderText(/Ask AI Assistant/i)).toBeDefined();
  });

  it("prefills input and shows seed context banner from Knowledge Base without auto-sending", async () => {
    const streamSpy = vi.spyOn(aiApi, "streamAgentChat");

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/assistant",
            search: "?boardId=board-1",
            state: {
              seedContext: {
                boardId: "board-1",
                question: "Explain the auth architecture",
                citations: [
                  {
                    documentId: "doc-1",
                    fileName: "Architecture.pdf",
                    pageNumber: 2,
                    snippet: "JWT auth",
                  },
                ],
              },
            },
          },
        ]}
      >
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByTestId("seed-context-banner")).toBeDefined();
    expect(screen.getByText(/Architecture\.pdf/i)).toBeDefined();
    const input = screen.getByLabelText("Message AI Assistant") as HTMLTextAreaElement;
    expect(input.value).toBe("Explain the auth architecture");
    expect(streamSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /Dismiss context/i }));
    expect(screen.queryByTestId("seed-context-banner")).toBeNull();
  });

  it("shows 503 AI_SERVICE_DISABLED banner with Try again and disables input", async () => {
    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByLabelText("Message AI Assistant")).toBeDefined();
    });

    act(() => {
      useAiCopilotStore.setState({ aiDisabledMessage: "Maintenance mode enabled" });
    });

    expect(await screen.findByText("Maintenance mode enabled")).toBeDefined();
    expect((screen.getByLabelText("Message AI Assistant") as HTMLTextAreaElement).disabled).toBe(
      true
    );

    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    expect(useAiCopilotStore.getState().aiDisabledMessage).toBeNull();
  });

  it("opens mobile conversations drawer toggle and closes on Escape", async () => {
    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    fireEvent.click(await screen.findByRole("button", { name: /Open conversations menu/i }));
    expect(screen.getByRole("button", { name: /Close conversations menu/i })).toBeDefined();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("button", { name: /Close conversations menu/i })).toBeNull();
  });

  it("clears boardId query when switching to a workspace with 0 active boards", async () => {
    const getBoardsSpy = vi.spyOn(boardApi, "getBoards");
    getBoardsSpy.mockResolvedValueOnce([
      {
        id: "board-1",
        workspaceId: "ws-1",
        name: "Engineering Kanban",
        title: "Engineering Kanban",
        status: "active",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ]);

    const LocationProbe = () => {
      const loc = useLocation();
      return <div data-testid="loc-search">{loc.search}</div>;
    };

    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route
            path="/assistant"
            element={
              <>
                <AiAssistantPage />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Sprint Goals")).toBeDefined();

    getBoardsSpy.mockResolvedValueOnce([]);
    act(() => {
      useWorkspaceStore.setState({
        workspaces: [
          ...useWorkspaceStore.getState().workspaces,
          {
            id: "ws-empty",
            name: "Empty Workspace",
            slug: "empty-ws",
            status: "active",
            description: "",
            teamType: "engineering",
            initials: "EW",
          },
        ],
        activeWorkspaceId: "ws-empty",
      });
    });

    await waitFor(() => {
      expect(screen.getByTestId("loc-search").textContent).toBe("");
      expect(useAiCopilotStore.getState().activeBoardId).toBeNull();
    });
  });

  it("aligns URL boardId to seedContext.boardId when they differ", async () => {
    vi.spyOn(boardApi, "getBoards").mockResolvedValue([
      {
        id: "board-1",
        workspaceId: "ws-1",
        name: "Board One",
        title: "Board One",
        status: "active",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
      {
        id: "board-2",
        workspaceId: "ws-1",
        name: "Board Two",
        title: "Board Two",
        status: "active",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      },
    ]);

    const LocationProbe = () => {
      const loc = useLocation();
      return <div data-testid="loc-search">{loc.search}</div>;
    };

    render(
      <MemoryRouter
        initialEntries={[
          {
            pathname: "/assistant",
            search: "?boardId=board-1",
            state: {
              seedContext: {
                boardId: "board-2",
                question: "From KB board 2",
                citations: [],
              },
            },
          },
        ]}
      >
        <Routes>
          <Route
            path="/assistant"
            element={
              <>
                <AiAssistantPage />
                <LocationProbe />
              </>
            }
          />
        </Routes>
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(screen.getByTestId("loc-search").textContent).toBe("?boardId=board-2");
    });
  });

  it("confirms header delete via dialog, reloads on Try again, and shows conversation proposals", async () => {
    const deleteSpy = vi
      .spyOn(aiApi, "deleteConversation")
      .mockResolvedValueOnce({ id: "conv-1", deleted: true });
    const listConvSpy = vi.spyOn(aiApi, "listConversations");
    const listPropSpy = vi.spyOn(aiApi, "listProposals");

    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Sprint Goals")).toBeDefined();

    act(() => {
      useAiCopilotStore.setState({
        activeConversationId: "conv-1",
        messages: [
          {
            id: "msg-1",
            sender: "assistant",
            text: "Reloaded response",
            timestamp: "10:30",
            isPersisted: true,
            proposalIds: [],
          },
        ],
        proposalsByConversation: {
          "conv-1": [
            {
              id: "prop-conv-1",
              boardId: "board-1",
              conversationId: "conv-1",
              requestedBy: "u-1",
              actionType: "CREATE_CARD",
              status: "PENDING",
              summary: "Conversation proposal item",
              createdAt: "2026-12-20T00:00:00.000Z",
            },
          ],
        },
        aiDisabledMessage: "Temporarily unavailable",
      });
    });

    expect(await screen.findByText("Conversation proposal item")).toBeDefined();

    const prevConvCalls = listConvSpy.mock.calls.length;
    const prevPropCalls = listPropSpy.mock.calls.length;
    fireEvent.click(screen.getByRole("button", { name: /Try again/i }));
    await waitFor(() => {
      expect(listConvSpy.mock.calls.length).toBeGreaterThan(prevConvCalls);
      expect(listPropSpy.mock.calls.length).toBeGreaterThan(prevPropCalls);
    });

    fireEvent.click(screen.getByTitle("Delete active conversation"));
    expect(await screen.findByText("Delete Conversation")).toBeDefined();
    expect(deleteSpy).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: /^Delete$/i }));
    await waitFor(() => {
      expect(deleteSpy).toHaveBeenCalledWith("board-1", "conv-1");
    });
  });

  it("opens BoardProposalsPanel, filters proposals, reacts to AI_PROPOSAL_UPDATED, and stays readable under Kill-Switch", async () => {
    const proposal = {
      id: "prop-panel-1",
      boardId: "board-1",
      conversationId: "conv-1",
      requestedBy: "u-1",
      actionType: "CREATE_CARD",
      status: "PENDING" as const,
      summary: "Panel review proposal",
      payloadJson: { title: "New Task", priority: "HIGH" },
      expiresAt: "2099-01-01T00:00:00.000Z",
      createdAt: "2026-12-20T00:00:00.000Z",
    };
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([proposal]);
    const toastInfoSpy = vi.spyOn(toast, "info");

    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    const openBtn = await screen.findByRole("button", { name: /Proposals/i });
    fireEvent.click(openBtn);

    expect(await screen.findByText("Board Proposals")).toBeDefined();
    expect(await screen.findByText("Panel review proposal")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: /^ALL$/i }));
    await waitFor(() => {
      expect(listPropSpy).toHaveBeenCalledWith("board-1", undefined);
    });

    // External realtime event refreshes and shows info toast
    act(() => {
      realtimeHandler?.({
        event: "AI_PROPOSAL_UPDATED",
        data: { boardId: "board-1", proposalId: "prop-ext", status: "APPROVED" },
      });
    });
    expect(toastInfoSpy).toHaveBeenCalled();

    // Kill-Switch keeps proposals readable but hides Approve
    act(() => {
      useAiCopilotStore.setState({ aiDisabledMessage: "Maintenance mode" });
    });
    expect(await screen.findByText(/Read-only while AI is disabled/i)).toBeDefined();
    expect(screen.getByText("Panel review proposal")).toBeDefined();
    expect(screen.queryByRole("button", { name: /^Approve$/i })).toBeNull();
  });

  it("displays live streaming TTFT progress and allows retrying after chunk streaming error", async () => {
    const streamSpy = vi
      .spyOn(aiApi, "streamAgentChat")
      .mockImplementationOnce(async (_boardId, _payload, callbacks) => {
        callbacks.onStatus?.("Searching board context…");
        callbacks.onDelta?.("Partial chunk");
        callbacks.onError?.({
          code: "AI_SERVICE_UNAVAILABLE",
          message: "Upstream stream interrupted",
        });
      })
      .mockImplementationOnce(async (_boardId, _payload, callbacks) => {
        callbacks.onDelta?.("Recovered live response");
        callbacks.onDone?.({
          answer: "Recovered live response",
          status: "answered",
          citations: [],
          referencedCards: [],
          executionSteps: [],
          proposalCount: 0,
        });
      });

    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Sprint Goals")).toBeDefined();

    // Verify live TTFT progress indicator renders while streaming deltas
    act(() => {
      useAiCopilotStore.setState({
        isThinking: true,
        thinkingStep: "Generating answer…",
        messages: [
          {
            id: "stream-live-1",
            sender: "assistant",
            text: "First token arrived",
            timestamp: "10:31",
            isStreaming: true,
          },
        ],
      });
    });

    const progress = await screen.findByTestId("ai-streaming-progress");
    expect(progress.getAttribute("role")).toBe("status");
    expect(progress.getAttribute("aria-live")).toBe("polite");
    expect(progress.textContent).toMatch(/Streaming live response… \(TTFT:/i);

    act(() => {
      useAiCopilotStore.setState({ isThinking: false, thinkingStep: null, messages: [] });
    });

    // Trigger a real prompt that fails mid-stream, then click Retry
    const input = screen.getByPlaceholderText(/Ask AI Assistant/i);
    fireEvent.change(input, { target: { value: "Summarize sprint blockers" } });
    fireEvent.submit(input.closest("form")!);

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toMatch(/AI service is temporarily unavailable/i);
    const retryBtn = await within(alert).findByRole("button", { name: /^Retry$/i });
    fireEvent.click(retryBtn);

    await waitFor(() => {
      expect(streamSpy).toHaveBeenCalledTimes(2);
    });
    expect(streamSpy).toHaveBeenNthCalledWith(
      2,
      "board-1",
      expect.objectContaining({ question: "Summarize sprint blockers" }),
      expect.anything(),
      expect.anything()
    );
    expect(await screen.findByText("Recovered live response")).toBeDefined();
  });

  it("renders inline and legacy proposals exactly once and opens Proposals panel on chip View", async () => {
    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1"]}>
        <Routes>
          <Route path="/assistant" element={<AiAssistantPage />} />
        </Routes>
      </MemoryRouter>
    );

    expect(await screen.findByText("Sprint Goals")).toBeDefined();

    act(() => {
      useAiCopilotStore.setState({
        activeBoardId: "board-1",
        activeConversationId: "conv-1",
        messages: [
          {
            id: "msg-1",
            sender: "assistant",
            text: "First reply",
            timestamp: "10:00",
            proposalIds: ["prop-ok-1"],
          },
          {
            id: "msg-2",
            sender: "assistant",
            text: "Second reply",
            timestamp: "10:05",
            proposalIds: ["prop-pend-1"],
          },
        ],
        proposalsByConversation: {
          "conv-1": [
            {
              id: "prop-ok-1",
              boardId: "board-1",
              conversationId: "conv-1",
              messageId: "msg-1",
              requestedBy: "u-1",
              actionType: "CREATE_CARD",
              status: "APPROVED",
              summary: "Approved inline summary",
              createdAt: "2026-12-20T00:00:00.000Z",
            },
            {
              id: "prop-pend-1",
              boardId: "board-1",
              conversationId: "conv-1",
              messageId: "msg-2",
              requestedBy: "u-1",
              actionType: "CREATE_CARD",
              status: "PENDING",
              summary: "Pending inline summary",
              payloadJson: { title: "Task", priority: "LOW" },
              expiresAt: "2099-01-01T00:00:00.000Z",
              createdAt: "2026-12-20T00:05:00.000Z",
            },
            {
              id: "prop-leg-1",
              boardId: "board-1",
              conversationId: "conv-1",
              messageId: null,
              requestedBy: "u-1",
              actionType: "MOVE_CARD",
              status: "APPROVED",
              summary: "Legacy approved summary",
              createdAt: "2026-12-20T00:06:00.000Z",
            },
          ],
        },
        allProposalsByBoard: {
          "board-1": [
            {
              id: "prop-ok-1",
              boardId: "board-1",
              conversationId: "conv-1",
              messageId: "msg-1",
              requestedBy: "u-1",
              actionType: "CREATE_CARD",
              status: "APPROVED",
              summary: "Approved inline summary",
              createdAt: "2026-12-20T00:00:00.000Z",
            },
          ],
        },
      });
    });

    expect(screen.getAllByText(/Approved inline summary/i)).toHaveLength(1);
    expect(screen.getAllByText(/Pending inline summary/i)).toHaveLength(1);
    expect(screen.getAllByText(/Legacy approved summary/i)).toHaveLength(1);
    expect(screen.getAllByTestId("proposal-resolved-chip")).toHaveLength(2);

    fireEvent.click(screen.getAllByRole("button", { name: /^View$/i })[0]);
    expect(await screen.findByText(/Board Proposals/i)).toBeDefined();
  });

  it("deep-links to ?conversationId= and copies shareable board+conversation URL", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText },
      configurable: true,
    });
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([
      {
        id: "conv-deep-9",
        boardId: "board-1",
        title: "Deep link chat",
        createdAt: "2026-12-01T00:00:00.000Z",
        updatedAt: "2026-12-01T00:00:00.000Z",
      } as never,
    ]);
    const getMessagesSpy = vi.spyOn(aiApi, "getConversation").mockResolvedValue({
      messages: [
        {
          id: "m-deep-1",
          role: "assistant",
          content: "Loaded from deep link",
          createdAt: "2026-12-01T00:01:00.000Z",
        },
      ],
      proposals: [],
    } as never);

    render(
      <MemoryRouter initialEntries={["/assistant?boardId=board-1&conversationId=conv-deep-9"]}>
        <AiAssistantPage />
      </MemoryRouter>
    );

    await waitFor(() => {
      expect(getMessagesSpy).toHaveBeenCalledWith("board-1", "conv-deep-9");
    });

    fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
    await waitFor(() => {
      expect(writeText).toHaveBeenCalledWith(
        `${window.location.origin}/assistant?boardId=board-1&conversationId=conv-deep-9`
      );
    });
  });
});
