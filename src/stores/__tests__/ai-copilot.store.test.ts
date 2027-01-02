import { beforeEach, describe, expect, it, vi } from "vitest";
import { ApiError } from "@/apis/client";
import { aiApi, normalizeAiCitation } from "@/apis/ai.api";
import { wikiApi } from "@/apis/wiki.api";
import { boardApi } from "@/apis/board.api";
import { cardCoreApi } from "@/apis/card";
import { listApi } from "@/apis/list.api";
import { useAuthStore } from "@/stores/auth.store";
import { useWorkspaceStore } from "@/stores/workspace.store";
import type { AiChatStreamCallbacks, AiConversationSummary, AiProposalSummary } from "@/types/ai";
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

  it("preserves Idempotency-Key across transient errors, rotates on edit/decision change, and blocks double-click", async () => {
    const proposal: AiProposalSummary = {
      id: "prop-1",
      boardId: "b-1",
      conversationId: "conv-1",
      requestedBy: "u-1",
      actionType: "CREATE_CARD",
      status: "PENDING",
      summary: "Create card",
      createdAt: "2026-12-20T00:00:00.000Z",
    };
    useAiCopilotStore.setState({
      activeBoardId: "b-1",
      proposalsByBoard: { "b-1": [proposal] },
      allProposalsByBoard: { "b-1": [proposal] },
      proposalsByConversation: { "conv-1": [proposal] },
      pendingProposalCount: 1,
    });

    const decideSpy = vi.spyOn(aiApi, "decideProposal");
    decideSpy.mockRejectedValueOnce(new ApiError("Network down", "NETWORK_ERROR", 0));
    const first = await useAiCopilotStore.getState().decideProposal("b-1", "prop-1", "APPROVE");
    expect(first.ok).toBe(false);
    expect(first.error?.preserveIdempotencyKey).toBe(true);
    const key1 = decideSpy.mock.calls[0][3];

    // Same decision + payload reuses the exact same Idempotency-Key
    decideSpy.mockRejectedValueOnce(new ApiError("Still down", "INTERNAL_ERROR", 500));
    await useAiCopilotStore.getState().decideProposal("b-1", "prop-1", "APPROVE");
    const key2 = decideSpy.mock.calls[1][3];
    expect(key2).toBe(key1);

    // Changing editedPayload rotates to a new Idempotency-Key
    decideSpy.mockRejectedValueOnce(new ApiError("Still down", "INTERNAL_ERROR", 500));
    await useAiCopilotStore
      .getState()
      .decideProposal("b-1", "prop-1", "APPROVE", { title: "Edited" });
    const key3 = decideSpy.mock.calls[2][3];
    expect(key3).not.toBe(key1);

    // Double-click lock blocks concurrent calls for the same proposalId
    const deferred: {
      resolve?: (val: Awaited<ReturnType<typeof aiApi.decideProposal>>) => void;
    } = {};
    decideSpy.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          deferred.resolve = resolve;
        })
    );
    const p1 = useAiCopilotStore
      .getState()
      .decideProposal("b-1", "prop-1", "APPROVE", { title: "Edited" });
    const p2 = await useAiCopilotStore
      .getState()
      .decideProposal("b-1", "prop-1", "APPROVE", { title: "Edited" });
    expect(p2.ok).toBe(false);
    expect(decideSpy).toHaveBeenCalledTimes(4);

    deferred.resolve?.({
      proposal: { ...proposal, status: "APPROVED" },
      result: { card: { id: "c-9", cardKey: "CARD-009", title: "Edited" } },
      idempotentReplay: true,
    });
    const res1 = await p1;
    expect(res1.ok).toBe(true);
    expect(useAiCopilotStore.getState().proposalReplays["prop-1"]).toBe(true);
    expect(useAiCopilotStore.getState().pendingProposalCount).toBe(0);
    expect(useAiCopilotStore.getState().proposalsByConversation["conv-1"][0].status).toBe(
      "APPROVED"
    );
    expect(useAiCopilotStore.getState().idempotencyKeys["prop-1"]).toBeUndefined();
  });

  it("handles conflict, expired, forbidden, and AI_SERVICE_DISABLED errors properly", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1", activeConversationId: "conv-1" });
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);
    vi.spyOn(aiApi, "getConversation").mockResolvedValue({
      ...makeConv(),
      messages: [],
      proposals: [],
    });

    vi.spyOn(aiApi, "decideProposal")
      .mockRejectedValueOnce(new ApiError("Conflict", "OCC_CONFLICT", 409))
      .mockRejectedValueOnce(new ApiError("Expired", "PROPOSAL_EXPIRED", 410))
      .mockRejectedValueOnce(new ApiError("Denied", "FORBIDDEN", 403))
      .mockRejectedValueOnce(new ApiError("Kill switch", "AI_SERVICE_DISABLED", 503));

    const r1 = await useAiCopilotStore.getState().decideProposal("b-1", "prop-a", "APPROVE");
    expect(r1.error?.kind).toBe("OCC_CONFLICT");

    const r2 = await useAiCopilotStore.getState().decideProposal("b-1", "prop-b", "APPROVE");
    expect(r2.error?.kind).toBe("PROPOSAL_EXPIRED");
    expect(listPropSpy).toHaveBeenCalled();

    const r3 = await useAiCopilotStore.getState().decideProposal("b-1", "prop-c", "REJECT");
    expect(r3.error?.lockActions).toBe(true);

    const r4 = await useAiCopilotStore.getState().decideProposal("b-1", "prop-d", "APPROVE");
    expect(r4.error?.disableAi).toBe(true);
    expect(useAiCopilotStore.getState().aiDisabledMessage).toBe("Kill switch");
  });

  it("fails closed in loadBoardProposalMeta when members lookup fails and resolves OWNER/PM when ok", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    useWorkspaceStore.setState({ workspaces: [], activeWorkspaceId: null });
    vi.spyOn(listApi, "getBoardLists").mockResolvedValue([]);
    vi.spyOn(cardCoreApi, "getBoardCards").mockResolvedValue([]);
    vi.spyOn(boardApi, "getBoardMembers").mockRejectedValueOnce(new Error("Boom"));

    await useAiCopilotStore.getState().loadBoardProposalMeta("b-1", { force: true });
    expect(useAiCopilotStore.getState().boardMetaByBoard["b-1"]).toMatchObject({
      canDecide: false,
      roleResolved: false,
    });

    vi.spyOn(boardApi, "getBoardMembers").mockResolvedValueOnce([
      { id: "u-1", name: "Alice", initials: "AL", role: "PM" },
    ]);
    await useAiCopilotStore.getState().loadBoardProposalMeta("b-1", { force: true });
    expect(useAiCopilotStore.getState().boardMetaByBoard["b-1"]).toMatchObject({
      canDecide: true,
      roleResolved: true,
    });
  });

  it("handles AI_PROPOSAL_UPDATED realtime events and suppresses toast for self-submitted decisions", async () => {
    useAiCopilotStore.setState({
      activeBoardId: "b-1",
      decidingProposalIds: ["prop-self"],
    });
    const listPropSpy = vi.spyOn(aiApi, "listProposals").mockResolvedValue([]);

    const unrelated = useAiCopilotStore
      .getState()
      .handleProposalUpdatedEvent({ boardId: "b-other", proposalId: "p-1", status: "APPROVED" });
    expect(unrelated.shouldNotify).toBe(false);
    expect(listPropSpy).not.toHaveBeenCalled();

    const selfEv = useAiCopilotStore
      .getState()
      .handleProposalUpdatedEvent({ boardId: "b-1", proposalId: "prop-self", status: "APPROVED" });
    expect(selfEv.shouldNotify).toBe(false);
    expect(listPropSpy).toHaveBeenCalled();

    const extEv = useAiCopilotStore
      .getState()
      .handleProposalUpdatedEvent({ boardId: "b-1", proposalId: "prop-ext", status: "EXPIRED" });
    expect(extEv.shouldNotify).toBe(true);
    expect(extEv.message).toMatch(/EXPIRED/i);
  });

  it("discards stale decideProposal response if auth session or active board changes mid-flight", async () => {
    useAiCopilotStore.setState({ activeBoardId: "b-1" });
    const deferred: {
      resolve?: (val: Awaited<ReturnType<typeof aiApi.decideProposal>>) => void;
    } = {};
    vi.spyOn(aiApi, "decideProposal").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          deferred.resolve = resolve;
        })
    );
    const pending = useAiCopilotStore.getState().decideProposal("b-1", "prop-race", "APPROVE");
    useAiCopilotStore.getState().resetStore();
    deferred.resolve?.({
      proposal: {
        id: "prop-race",
        boardId: "b-1",
        conversationId: null,
        requestedBy: "u-1",
        actionType: "CREATE_CARD",
        status: "APPROVED",
        summary: "Race",
        createdAt: "2026-12-20T00:00:00.000Z",
      },
      result: null,
      idempotentReplay: true,
    });
    const out = await pending;
    expect(out.ok).toBe(false);
    expect(useAiCopilotStore.getState().proposalReplays["prop-race"]).toBeUndefined();
  });

  it("clears draft on SSE replace even when followed by error, and maps messageId fallback + githubReferences", async () => {
    vi.spyOn(aiApi, "streamAgentChat").mockImplementationOnce(async (_b, _r, cbs) => {
      cbs.onDelta?.("bad draft [S99]");
      cbs.onReplace?.({ requestId: "req-r", text: "" });
      cbs.onError?.({ code: "invalid_citation", message: "Citation failed" });
    });
    useAiCopilotStore.setState({ activeBoardId: "b-1", messages: [] });
    await useAiCopilotStore.getState().sendMessage("check");
    const assistant = useAiCopilotStore.getState().messages[1];
    expect(assistant.text).not.toContain("bad draft");

    vi.spyOn(aiApi, "getConversation").mockResolvedValueOnce({
      ...makeConv(),
      messages: [
        {
          id: "msg-1",
          conversationId: "conv-1",
          role: "ASSISTANT",
          content: "See [G1]",
          githubReferences: [
            {
              label: "[G1]",
              repository: "NEXORA-UIT/ai",
              kind: "repo",
              url: "https://github.com/NEXORA-UIT/ai",
            },
          ],
          createdAt: "2026-12-20T00:00:00.000Z",
        },
      ],
      proposals: [
        {
          id: "prop-linked",
          boardId: "b-1",
          conversationId: "conv-1",
          messageId: "msg-1",
          requestedBy: "u-1",
          actionType: "CREATE_CARD",
          status: "APPROVED",
          summary: "Linked proposal",
          createdAt: "2026-12-20T00:00:00.000Z",
        },
      ],
    });
    await useAiCopilotStore.getState().selectConversation("conv-1", "b-1");
    const loaded = useAiCopilotStore.getState().messages[0];
    expect(loaded.proposalIds).toEqual(["prop-linked"]);
    expect(loaded.githubReferences?.[0]?.url).toBe("https://github.com/NEXORA-UIT/ai");
  });

  it("normalizeAiCitation preserves Wiki metadata fields", () => {
    const cit = normalizeAiCitation({
      type: "WIKI_PAGE",
      source_type: "wiki_page",
      pageId: "page-42",
      boardId: "b-9",
      title: "Auth Spec",
      slug: "auth-spec",
      headingAnchor: "jwt-rotation",
      snippet: "Rotate tokens daily",
    });
    expect(cit).toMatchObject({
      type: "WIKI_PAGE",
      sourceType: "wiki_page",
      pageId: "page-42",
      boardId: "b-9",
      fileName: "Auth Spec",
      slug: "auth-spec",
      headingAnchor: "jwt-rotation",
      snippet: "Rotate tokens daily",
    });
  });

  it("routes sendMessage to wikiApi.queryRag when wikiContext is set", async () => {
    useWorkspaceStore.setState({ activeWorkspaceId: "ws-1" } as never);
    useAiCopilotStore.getState().setWikiContext({
      pageId: "p-1",
      title: "Architecture",
      snippet: "CQRS pattern",
    });
    const ragSpy = vi.spyOn(wikiApi, "queryRag").mockResolvedValueOnce({
      answer: "CQRS separates reads and writes [S1].",
      citations: [
        {
          type: "WIKI_PAGE",
          pageId: "p-1",
          title: "Architecture",
          slug: "architecture",
          headingAnchor: "cqrs",
          snippet: "CQRS separates reads and writes",
        },
      ],
    });

    await useAiCopilotStore.getState().sendMessage("Explain CQRS");
    expect(ragSpy).toHaveBeenCalledWith("ws-1", {
      question: expect.stringContaining("CQRS pattern"),
      scopeMode: "selected_text",
      selectedText: "CQRS pattern",
      pageId: "p-1",
    });
    const lastMsg = useAiCopilotStore.getState().messages.at(-1);
    expect(lastMsg?.text).toContain("CQRS separates reads and writes");
    expect(lastMsg?.citations?.[0]?.pageId).toBe("p-1");
    expect(lastMsg?.citations?.[0]?.type).toBe("WIKI_PAGE");
  });

  it("sets chatError instead of silently dropping sendMessage when workspace and board are missing", async () => {
    useWorkspaceStore.setState({ activeWorkspaceId: null } as never);
    useAiCopilotStore.getState().resetStore();

    await useAiCopilotStore.getState().sendMessage("Hello?");
    expect(useAiCopilotStore.getState().chatError).toContain("Select a workspace or board");
  });
});
