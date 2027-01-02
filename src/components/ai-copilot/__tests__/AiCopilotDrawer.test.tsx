import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { aiApi } from "@/apis/ai.api";
import { boardApi } from "@/apis/board.api";
import { cardCoreApi } from "@/apis/card";
import { listApi } from "@/apis/list.api";
import { ROUTES } from "@/constants/routes";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { useAuthStore } from "@/stores/auth.store";
import type { RealtimeEvent } from "@/types/realtime";
import { AiCopilotDrawer } from "../AiCopilotDrawer";

let drawerRealtimeHandler: ((event: RealtimeEvent) => void) | null = null;
const mockDrawerClient = {
  onEvent: vi.fn((cb: (event: RealtimeEvent) => void) => {
    drawerRealtimeHandler = cb;
    return () => {
      if (drawerRealtimeHandler === cb) drawerRealtimeHandler = null;
    };
  }),
};

vi.mock("@/providers/realtime-hooks", () => ({
  useRealtime: () => ({ client: mockDrawerClient, status: "connected" }),
}));

const mockNavigate = vi.fn();
vi.mock("react-router-dom", async () => {
  const actual = await vi.importActual<typeof import("react-router-dom")>("react-router-dom");
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  };
});

describe("AiCopilotDrawer", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    drawerRealtimeHandler = null;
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
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    vi.spyOn(listApi, "getBoardLists").mockResolvedValue([]);
    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValue([
      { id: "u-1", name: "Alice", initials: "AL", role: "PM" },
    ]);
    vi.spyOn(cardCoreApi, "getBoardCards").mockResolvedValue([]);
    useAiCopilotStore.getState().resetStore();
    useAiCopilotStore.setState({
      isOpen: true,
      activeBoardId: "b-1",
      messages: [
        {
          id: "m-1",
          sender: "assistant",
          text: "Hello! How can I help with this board?",
          timestamp: "10:00",
          citations: [],
          referencedCards: [{ label: "[C1]", card_id: "c-1", title: "First Card" }],
        },
      ],
    });
  });

  it("renders when open and displays messages and input", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText(/AI Copilot/i)).toBeDefined();
    expect(screen.getByText(/Hello! How can I help with this board\?/i)).toBeDefined();
    expect(screen.getByText("First Card")).toBeDefined();
  });

  it("calls onSelectCard when card chip in message is clicked", () => {
    const onSelectCard = vi.fn();
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={onSelectCard} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByText("First Card"));
    expect(onSelectCard).toHaveBeenCalledWith("c-1");
  });

  it("closes drawer when close button is clicked", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /^Close$/i }));
    expect(useAiCopilotStore.getState().isOpen).toBe(false);
  });

  it("leaves Escape to the topmost dialog", () => {
    const { rerender } = render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
        <div role="dialog" />
      </MemoryRouter>
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAiCopilotStore.getState().isOpen).toBe(true);
    rerender(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );
    fireEvent.keyDown(window, { key: "Escape" });
    expect(useAiCopilotStore.getState().isOpen).toBe(false);
  });

  it("submits message when send button is clicked", () => {
    const sendMessageSpy = vi.spyOn(useAiCopilotStore.getState(), "sendMessage");

    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText("Message AI Assistant"), {
      target: { value: "Summarize progress" },
    });
    fireEvent.click(screen.getByRole("button", { name: /^Send$/i }));

    expect(sendMessageSpy).toHaveBeenCalledWith("Summarize progress", "b-1",{githubEnabled:false});
  });

  it("navigates to ROUTES.AI_ASSISTANT when maximize button is clicked", () => {
    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole("button", { name: /Open full page/i }));
    expect(mockNavigate).toHaveBeenCalledWith(`${ROUTES.AI_ASSISTANT}?boardId=b-1`);
  });

  it("renders ProposalReviewCard for active conversation proposals and listens to AI_PROPOSAL_UPDATED", async () => {
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    useAiCopilotStore.setState({
      activeConversationId: "conv-1",
      proposalsByConversation: {
        "conv-1": [
          {
            id: "prop-drawer-1",
            boardId: "b-1",
            conversationId: "conv-1",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "PENDING",
            summary: "Drawer proposal item",
            payloadJson: { title: "Drawer Task", priority: "LOW" },
            expiresAt: "2099-01-01T00:00:00.000Z",
            createdAt: "2026-12-20T00:00:00.000Z",
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    expect(await screen.findByText("Drawer proposal item")).toBeDefined();
    expect(await screen.findByTestId("proposal-card-prop-drawer-1")).toBeDefined();

    drawerRealtimeHandler?.({
      event: "AI_PROPOSAL_UPDATED",
      data: { boardId: "b-1", proposalId: "prop-drawer-1", status: "APPROVED" },
    });
    expect(listPropSpy).toHaveBeenCalled();
  });

  it("uses z-50 without transition-all and deduplicates inline vs legacy proposals", async () => {
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    useAiCopilotStore.setState({
      activeConversationId: "conv-dedup",
      messages: [
        {
          id: "msg-1",
          sender: "assistant",
          text: "First reply",
          timestamp: "10:00",
          proposalIds: ["prop-approved-inline"],
        },
        {
          id: "msg-2",
          sender: "assistant",
          text: "Second reply",
          timestamp: "10:05",
          proposalIds: ["prop-pending-inline"],
        },
      ],
      proposalsByConversation: {
        "conv-dedup": [
          {
            id: "prop-approved-inline",
            boardId: "b-1",
            conversationId: "conv-dedup",
            messageId: "msg-1",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "APPROVED",
            summary: "Approved inline item",
            createdAt: "2026-12-20T00:00:00.000Z",
          },
          {
            id: "prop-pending-inline",
            boardId: "b-1",
            conversationId: "conv-dedup",
            messageId: "msg-2",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "PENDING",
            summary: "Pending inline item",
            payloadJson: { title: "New Task", priority: "LOW" },
            expiresAt: "2099-01-01T00:00:00.000Z",
            createdAt: "2026-12-20T00:05:00.000Z",
          },
          {
            id: "prop-legacy-null",
            boardId: "b-1",
            conversationId: "conv-dedup",
            messageId: null,
            requestedBy: "u-1",
            actionType: "MOVE_CARD",
            status: "APPROVED",
            summary: "Legacy approved item",
            createdAt: "2026-12-20T00:06:00.000Z",
          },
        ],
      },
    });

    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    const aside = screen.getByLabelText("AI Copilot Drawer");
    expect(aside.className).toContain("z-50");
    expect(aside.className).not.toContain("transition-all");

    // Each proposal appears exactly once (inline or legacy bottom fallback).
    expect(screen.getAllByText(/Approved inline item/i)).toHaveLength(1);
    expect(screen.getAllByText(/Pending inline item/i)).toHaveLength(1);
    expect(screen.getAllByText(/Legacy approved item/i)).toHaveLength(1);
    expect(screen.getAllByTestId("proposal-card-prop-pending-inline")).toHaveLength(1);
    expect(screen.getAllByTestId("proposal-resolved-chip")).toHaveLength(2);
  });

  it("keeps realtime subscribed and calls listProposals(ALL) on Refresh when BoardProposalsPanel opens, resets on boardId change, and resolves streamed proposals from proposalsByBoard", async () => {
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    useAiCopilotStore.setState({
      isOpen: true,
      activeBoardId: "b-1",
      activeConversationId: "conv-live",
      messages: [
        {
          id: "msg-live-1",
          sender: "assistant",
          text: "Streamed reply",
          timestamp: "10:10",
          proposalIds: ["prop-streamed-only"],
        },
        {
          id: "msg-live-2",
          sender: "assistant",
          text: "Resolved reply",
          timestamp: "10:11",
          proposalIds: ["prop-resolved-1"],
        },
      ],
      proposalsByBoard: {
        "b-1": [
          {
            id: "prop-streamed-only",
            boardId: "b-1",
            conversationId: "conv-live",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "PENDING",
            summary: "Fresh streamed proposal",
            payloadJson: { title: "Streamed Card", priority: "LOW" },
            expiresAt: "2099-01-01T00:00:00.000Z",
            createdAt: "2026-12-20T00:10:00.000Z",
          },
        ],
      },
      proposalsByConversation: {
        "conv-live": [
          {
            id: "prop-resolved-1",
            boardId: "b-1",
            conversationId: "conv-live",
            messageId: "msg-live-2",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "APPROVED",
            summary: "Approved summary",
            createdAt: "2026-12-20T00:11:00.000Z",
          },
        ],
      },
      allProposalsByBoard: {
        "b-1": [
          {
            id: "prop-resolved-1",
            boardId: "b-1",
            conversationId: "conv-live",
            messageId: "msg-live-2",
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "APPROVED",
            summary: "Approved summary",
            createdAt: "2026-12-20T00:11:00.000Z",
          },
        ],
      },
    });

    const { rerender } = render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    // 1. Newly streamed proposal in proposalsByBoard resolves inline immediately.
    expect(await screen.findByText("Fresh streamed proposal")).toBeDefined();

    // 2. Open BoardProposalsPanel via chip View -> drawer closes, realtime stays subscribed.
    fireEvent.click(screen.getByRole("button", { name: /^View$/i }));
    expect(await screen.findByText(/Board Proposals/i)).toBeDefined();
    expect(useAiCopilotStore.getState().isOpen).toBe(false);
    expect(drawerRealtimeHandler).not.toBeNull();

    // 3. Reopening the drawer while BoardProposalsPanel is open closes the panel (no z-50 stacking).
    await act(async () => {
      useAiCopilotStore.setState({ isOpen: true });
    });
    expect(screen.getByLabelText("AI Copilot Drawer")).toBeDefined();
    expect(screen.queryByText(/Board Proposals/i)).toBeNull();

    // 4. Reopen panel and verify Refresh reloads ALL proposals.
    fireEvent.click(screen.getByRole("button", { name: /^View$/i }));
    expect(await screen.findByText(/Board Proposals/i)).toBeDefined();
    listPropSpy.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /Refresh/i }));
    expect(listPropSpy).toHaveBeenCalledWith("b-1", undefined);

    // 5. Switching boardId closes panel instead of leaking b-1 proposals on b-2.
    rerender(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-2" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );
    expect(screen.queryByText(/Board Proposals/i)).toBeNull();
    expect(screen.queryByText("Approved summary")).toBeNull();
  });

  it("renders removable wiki context chip when wikiContext is set", () => {
    useAiCopilotStore.setState({
      isOpen: true,
      activeBoardId: "b-1",
      wikiContext: { pageId: "p-1", title: "Architecture & API" },
    });

    render(
      <MemoryRouter>
        <AiCopilotDrawer boardId="b-1" onSelectCard={vi.fn()} />
      </MemoryRouter>
    );

    expect(screen.getByText(/Context: Wiki · Architecture & API/i)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: /Remove wiki context/i }));
    expect(useAiCopilotStore.getState().wikiContext).toBeNull();
    expect(screen.queryByText(/Context: Wiki · Architecture & API/i)).toBeNull();
  });
});
