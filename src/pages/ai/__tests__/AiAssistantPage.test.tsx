import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { aiApi } from "@/apis/ai.api";
import { boardApi } from "@/apis/board.api";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import { AiAssistantPage } from "../AiAssistantPage";

describe("AiAssistantPage", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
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
});
