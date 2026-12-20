import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/apis/client";
import { aiApi } from "@/apis/ai.api";
import { useAuthStore } from "@/stores/auth.store";
import type { AiChatStreamCallbacks, AiConversationSummary } from "@/types/ai";
import { useAiCopilotStore } from "../ai-copilot.store";

function makeConv(overrides: Partial<AiConversationSummary> = {}): AiConversationSummary {
  return {
    id: "conv-1",
    boardId: "b-1",
    userId: "u-1",
    title: "Sprint Planning",
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("useAiCopilotStore", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAiCopilotStore.getState().resetStore();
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
  });

  it("loads, creates, selects, and deletes conversations for the active board", async () => {
    const conv = makeConv();
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([conv]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([
      {
        id: "prop-1",
        boardId: "b-1",
        conversationId: "conv-1",
        requestedBy: "u-1",
        actionType: "CREATE_CARD",
        status: "PENDING",
        summary: "Add tests",
        createdAt: "2026-12-20T00:00:00.000Z",
      },
    ]);
    vi.spyOn(aiApi, "createConversation").mockResolvedValueOnce(
      makeConv({ id: "conv-2", title: "New chat" })
    );
    vi.spyOn(aiApi, "getConversation").mockResolvedValueOnce({
      ...conv,
      messages: [
        {
          id: "m-1",
          conversationId: "conv-1",
          role: "USER",
          content: "Hi",
          createdAt: "2026-12-20T00:00:00.000Z",
        },
        {
          id: "m-2",
          conversationId: "conv-1",
          role: "ASSISTANT",
          content: "Hello!",
          citations: [],
          createdAt: "2026-12-20T00:00:01.000Z",
        },
      ],
      proposals: [],
    });
    vi.spyOn(aiApi, "deleteConversation").mockResolvedValueOnce({ id: "conv-1", deleted: true });

    useAiCopilotStore.getState().setActiveBoardId("b-1");
    await Promise.resolve();
    await Promise.resolve();

    expect(useAiCopilotStore.getState().conversations).toEqual([conv]);
    expect(useAiCopilotStore.getState().pendingProposalCount).toBe(1);

    await useAiCopilotStore.getState().createConversation("b-1", "New chat");
    expect(useAiCopilotStore.getState().activeConversationId).toBe("conv-2");

    await useAiCopilotStore.getState().selectConversation("conv-1", "b-1");
    expect(useAiCopilotStore.getState().messages).toHaveLength(2);
    expect(useAiCopilotStore.getState().messages[1].id).toBe("m-2");
    expect(useAiCopilotStore.getState().messages[1].isPersisted).toBe(true);

    await useAiCopilotStore.getState().deleteConversation("conv-1", "b-1");
    expect(useAiCopilotStore.getState().activeConversationId).toBeNull();
    expect(useAiCopilotStore.getState().messages).toEqual([]);
  });

  it("replaces temporary streaming message ID with persisted messageId and refreshes proposals", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    const listConvSpy = vi.spyOn(aiApi, "listConversations").mockResolvedValue([makeConv()]);
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    vi.spyOn(aiApi, "streamAgentChat").mockImplementationOnce(
      async (_boardId, _payload, callbacks: AiChatStreamCallbacks) => {
        callbacks.onDelta?.("Hello ");
        callbacks.onDone?.({
          answer: "Hello world!",
          status: "answered",
          citations: [],
          referencedCards: [{ label: "[C1]", card_id: "c-1", title: "Task" }],
          executionSteps: ["fetch_cards"],
          proposalCount: 1,
        });
        callbacks.onPersisted?.({
          conversationId: "conv-new",
          messageId: "msg-real-123",
          proposalIds: ["prop-real-1"],
        });
      }
    );

    await useAiCopilotStore.getState().sendMessage("Summarize", "b-1");

    const state = useAiCopilotStore.getState();
    expect(state.activeConversationId).toBe("conv-new");
    expect(state.messages[1].id).toBe("msg-real-123");
    expect(state.messages[1].isPersisted).toBe(true);
    expect(state.messages[1].isStreaming).toBe(false);
    expect(state.messages[1].proposalIds).toEqual(["prop-real-1"]);
    expect(listConvSpy).toHaveBeenCalledWith("b-1");
    expect(listPropSpy).toHaveBeenCalledWith("b-1", "PENDING");
  });

  it("keeps partial text with stopped badge when user cancels mid-stream", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(aiApi, "streamAgentChat").mockImplementationOnce(
      (_boardId, _payload, callbacks: AiChatStreamCallbacks, options) =>
        new Promise((_resolve, reject) => {
          capturedSignal = options?.signal;
          callbacks.onDelta?.("Partial answer...");
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const pending = useAiCopilotStore.getState().sendMessage("Write essay", "b-1");
    useAiCopilotStore.getState().cancelStream();
    await pending;

    expect(capturedSignal?.aborted).toBe(true);
    const msgs = useAiCopilotStore.getState().messages;
    expect(msgs).toHaveLength(2);
    expect(msgs[1].text).toBe("Partial answer...");
    expect(msgs[1].stopped).toBe(true);
    expect(msgs[1].isPersisted).toBe(false);
    expect(msgs[1].isStreaming).toBe(false);
  });

  it("aborts in-flight stream and isolates state on board switch and auth reset", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(aiApi, "streamAgentChat").mockImplementationOnce(
      (_boardId, _payload, _callbacks, options) =>
        new Promise((_resolve, reject) => {
          capturedSignal = options?.signal;
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    const pending = useAiCopilotStore.getState().sendMessage("Old board Q", "b-1");
    useAiCopilotStore.getState().setActiveBoardId("b-2");
    await pending;

    expect(capturedSignal?.aborted).toBe(true);
    expect(useAiCopilotStore.getState().activeBoardId).toBe("b-2");
    expect(useAiCopilotStore.getState().messages).toEqual([]);

    useAuthStore.getState().clearAuth();
    expect(useAiCopilotStore.getState().activeBoardId).toBeNull();
    expect(useAiCopilotStore.getState().conversations).toEqual([]);
  });

  it("sets aiDisabledMessage on 503 AI_SERVICE_DISABLED and clears via clearAiDisabledMessage", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    vi.spyOn(aiApi, "streamAgentChat").mockRejectedValueOnce(
      new ApiError("AI maintenance active", "AI_SERVICE_DISABLED", 503)
    );

    await useAiCopilotStore.getState().sendMessage("Hello", "b-1");
    expect(useAiCopilotStore.getState().aiDisabledMessage).toBe("AI maintenance active");
    expect(useAiCopilotStore.getState().messages).toHaveLength(1); // placeholder removed

    useAiCopilotStore.getState().clearAiDisabledMessage();
    expect(useAiCopilotStore.getState().aiDisabledMessage).toBeNull();
  });

  it("marks chatError when SSE stream terminates with AI_STREAM_INCOMPLETE", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    vi.spyOn(aiApi, "streamAgentChat").mockRejectedValueOnce(
      new ApiError("Stream ended unexpectedly", "AI_STREAM_INCOMPLETE", 502)
    );

    await useAiCopilotStore.getState().sendMessage("Hello", "b-1");
    const state = useAiCopilotStore.getState();
    expect(state.chatError).toMatch(/Stream ended unexpectedly/i);
    expect(state.messages[1].status).toBe("error");
    expect(state.messages[1].isStreaming).toBe(false);
  });

  it("does not overwrite conversation proposals when loadPendingProposals refreshes", async () => {
    const approvedProposal = {
      id: "prop-approved",
      boardId: "b-1",
      conversationId: "conv-1",
      requestedBy: "u-1",
      actionType: "CREATE_CARD",
      status: "APPROVED" as const,
      summary: "Already approved",
      createdAt: "2026-12-20T00:00:00.000Z",
    };
    const pendingProposal = {
      id: "prop-pending",
      boardId: "b-1",
      conversationId: "conv-1",
      requestedBy: "u-1",
      actionType: "UPDATE_CARD",
      status: "PENDING" as const,
      summary: "Pending action",
      createdAt: "2026-12-20T00:01:00.000Z",
    };
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    vi.spyOn(aiApi, "getConversation").mockResolvedValueOnce({
      ...makeConv(),
      messages: [
        {
          id: "m-1",
          conversationId: "conv-1",
          role: "ASSISTANT",
          content: "Done",
          createdAt: "2026-12-20T00:00:00.000Z",
        },
      ],
      proposals: [approvedProposal],
    });
    vi.spyOn(aiApi, "listProposals").mockResolvedValueOnce([pendingProposal]);

    await useAiCopilotStore.getState().selectConversation("conv-1", "b-1");
    await useAiCopilotStore.getState().loadPendingProposals("b-1");

    const state = useAiCopilotStore.getState();
    expect(state.proposalsByConversation["conv-1"]).toEqual([approvedProposal]);
    expect(state.proposalsByBoard["b-1"]).toEqual([pendingProposal]);
    expect(state.pendingProposalCount).toBe(1);
    expect(state.messages[0].proposalIds).toEqual([]);
  });

  it("resets thinking state on createConversation and resets activeConversationId on cross-board sendMessage", async () => {
    useAiCopilotStore.setState({
      activeBoardId: "b-1",
      activeConversationId: "conv-b1",
      isThinking: true,
      thinkingStep: "Running tool...",
    });
    vi.spyOn(aiApi, "createConversation").mockResolvedValueOnce(
      makeConv({ id: "conv-new", boardId: "b-1", title: "Fresh" })
    );
    await useAiCopilotStore.getState().createConversation("b-1", "Fresh");
    expect(useAiCopilotStore.getState().isThinking).toBe(false);
    expect(useAiCopilotStore.getState().thinkingStep).toBeNull();
    expect(useAiCopilotStore.getState().activeConversationId).toBe("conv-new");

    // Cross-board sendMessage must reset old board's activeConversationId before calling streamAgentChat
    vi.spyOn(aiApi, "listConversations").mockResolvedValue([]);
    vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    const streamSpy = vi.spyOn(aiApi, "streamAgentChat").mockImplementationOnce(
      async (_boardId, _payload, callbacks: AiChatStreamCallbacks) => {
        callbacks.onDone?.({
          answer: "Ok",
          status: "answered",
          citations: [],
          referencedCards: [],
          executionSteps: [],
          proposalCount: 0,
        });
      }
    );

    await useAiCopilotStore.getState().sendMessage("Ask board 2", "b-2");
    expect(useAiCopilotStore.getState().activeBoardId).toBe("b-2");
    expect(streamSpy).toHaveBeenCalledWith(
      "b-2",
      { question: "Ask board 2" },
      expect.any(Object),
      expect.any(Object)
    );
  });
});
