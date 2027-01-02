import { beforeEach, describe, expect, it, vi } from "vitest";
import { apiClient } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import { aiApi, parseAiSseFrames } from "../ai.api";

const BOARD_ID = "board-123";
const CONV_ID = "conv-456";

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe("aiApi", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.getState().clearAuth();
    useAuthStore.setState({
      accessToken: "token-v1",
      refreshToken: "refresh-v1",
      isAuthenticated: true,
      user: {
        id: "u-1",
        email: "alice@nexora.dev",
        fullName: "Alice",
        avatarUrl: null,
      } as never,
    });
  });

  it("calls all conversation and proposal REST endpoints on Express /api/v1", async () => {
    const getSpy = vi
      .spyOn(apiClient, "get")
      .mockResolvedValueOnce({ data: { success: true, data: [{ id: CONV_ID }] } })
      .mockResolvedValueOnce({
        data: { success: true, data: { id: CONV_ID, messages: [], proposals: [] } },
      })
      .mockResolvedValueOnce({ data: { success: true, data: [{ id: "prop-1", status: "PENDING" }] } });
    const postSpy = vi
      .spyOn(apiClient, "post")
      .mockResolvedValueOnce({ data: { success: true, data: { id: CONV_ID, title: "Sprint" } } });
    const deleteSpy = vi
      .spyOn(apiClient, "delete")
      .mockResolvedValueOnce({ data: { success: true, data: { id: CONV_ID, deleted: true } } });

    await aiApi.listConversations(BOARD_ID);
    await aiApi.createConversation(BOARD_ID, "Sprint");
    await aiApi.getConversation(BOARD_ID, CONV_ID);
    await aiApi.deleteConversation(BOARD_ID, CONV_ID);
    await aiApi.listProposals(BOARD_ID, "PENDING");

    expect(getSpy).toHaveBeenNthCalledWith(1, `/boards/${BOARD_ID}/ai/conversations`);
    expect(postSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/ai/conversations`, {
      title: "Sprint",
    });
    expect(getSpy).toHaveBeenNthCalledWith(2, `/boards/${BOARD_ID}/ai/conversations/${CONV_ID}`);
    expect(deleteSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/ai/conversations/${CONV_ID}`);
    expect(getSpy).toHaveBeenNthCalledWith(3, `/boards/${BOARD_ID}/ai/proposals`, {
      params: { status: "PENDING" },
    });
  });

  it("parses chunked CRLF SSE frames cleanly", () => {
    const { frames, rest } = parseAiSseFrames(
      'event: delta\r\ndata: {"text":"Hi "}\r\n\r\nevent: delta\r\ndata: {"te'
    );
    expect(frames).toEqual([{ event: "delta", data: '{"text":"Hi "}' }]);
    expect(rest).toBe('event: delta\ndata: {"te');
  });

  it("streams delta, done, and persisted events with normalized citations and cards", async () => {
    const stream = makeSseStream([
      'event: status\ndata: {"message":"Searching cards..."}\n\n',
      'event: delta\ndata: {"te',
      'xt":"See [C1] and [S1]."}\n\n',
      'event: done\ndata: {"answer":"See [C1] and [S1].","status":"answered","citations":[{"chunk_id":"ck-1","document_id":"doc-1","file_name":"SRS.pdf","page_number":2,"snippet":"Auth flow"}],"referenced_cards":[{"label":"[C1]","card_id":"card-1","title":"Build login"}],"execution_steps":["fetch_cards"],"proposed_actions":[{"action_type":"CREATE_CARD"}]}\n\n',
      'event: persisted\ndata: {"conversationId":"conv-9","messageId":"msg-9","proposalIds":["prop-9"]}\n\n',
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream; charset=utf-8" },
        })
      )
    );

    const onStatus = vi.fn();
    const onDelta = vi.fn();
    const onDone = vi.fn();
    const onPersisted = vi.fn();

    await aiApi.streamAgentChat(
      BOARD_ID,
      { question: "Summarize" },
      { onStatus, onDelta, onDone, onPersisted }
    );

    expect(onStatus).toHaveBeenCalledWith("Searching cards...");
    expect(onDelta).toHaveBeenCalledWith("See [C1] and [S1].");
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        answer: "See [C1] and [S1].",
        status: "answered",
        proposalCount: 1,
        citations: [
          expect.objectContaining({
            chunkId: "ck-1",
            documentId: "doc-1",
            fileName: "SRS.pdf",
            pageNumber: 2,
          }),
        ],
        referencedCards: [
          expect.objectContaining({
            label: "[C1]",
            card_id: "card-1",
            title: "Build login",
          }),
        ],
      })
    );
    expect(onPersisted).toHaveBeenCalledWith({
      conversationId: "conv-9",
      messageId: "msg-9",
      proposalIds: ["prop-9"],
    });
  });

  it("rejects truncated SSE stream missing done or error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(makeSseStream(['event: delta\ndata: {"text":"Partial"}\n\n']), {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );

    await expect(aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {})).rejects.toMatchObject({
      code: "AI_STREAM_INCOMPLETE",
    });
  });

  it("rejects HTTP 200 non-SSE responses", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response("<html>bad</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })
      )
    );

    await expect(aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {})).rejects.toMatchObject({
      code: "AI_STREAM_INVALID",
    });
  });

  it("retries pre-flight 401 once and aborts when session changes", async () => {
    const getSpy = vi.spyOn(apiClient, "get").mockImplementationOnce(async () => {
      useAuthStore.setState({ accessToken: "token-v2" });
      return { data: { success: true } };
    });
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          makeSseStream([
            'event: done\ndata: {"answer":"ok","status":"answered","citations":[],"referenced_cards":[]}\n\n',
          ]),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {});
    expect(getSpy).toHaveBeenCalledWith("/auth/me", { signal: undefined });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer token-v2");

    // Now simulate session change during refresh
    vi.spyOn(apiClient, "get").mockImplementationOnce(async () => {
      useAuthStore.getState().clearAuth();
      useAuthStore.setState({
        accessToken: "other",
        isAuthenticated: true,
        user: { id: "u-2", email: "bob@nexora.dev", fullName: "Bob", avatarUrl: null } as never,
      });
      return { data: { success: true } };
    });
    const fetchMock2 = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock2);

    await expect(aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {})).rejects.toMatchObject({
      code: "AUTH_SESSION_CHANGED",
    });
    expect(fetchMock2).toHaveBeenCalledTimes(1);
  });

  it("throws ApiError on 503 AI_SERVICE_DISABLED", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: "AI_SERVICE_DISABLED", message: "AI maintenance active" },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    await expect(aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {})).rejects.toMatchObject({
      status: 503,
      code: "AI_SERVICE_DISABLED",
      message: "AI maintenance active",
    });
  });

  it("handles SSE tool events, error reason_code, non-JSON done/error, and missing Content-Type", async () => {
    const stream = makeSseStream([
      'event: tool\ndata: {"tool":"fetch_cards","status":"started"}\n\n',
      'event: tool\ndata: {"tool":"fetch_cards","status":"completed"}\n\n',
      'event: error\ndata: {"reason_code":"RATE_LIMITED","detail":"Quota exceeded"}\n\n',
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );

    const onStatus = vi.fn();
    const onError = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, { onStatus, onError });
    expect(onStatus).toHaveBeenNthCalledWith(1, "Running fetch_cards...");
    expect(onStatus).toHaveBeenNthCalledWith(2, "Finished fetch_cards");
    expect(onError).toHaveBeenCalledWith(
      expect.objectContaining({ code: "RATE_LIMITED", message: "Quota exceeded" })
    );

    // Non-JSON done payload should still resolve cleanly
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(makeSseStream(["event: done\ndata: plain completion\n\n"]), {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );
    const onDone = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, { onDone });
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({ answer: "plain completion", status: "answered" })
    );

    // Non-JSON error payload should surface AI_STREAM_ERROR instead of AI_STREAM_INCOMPLETE
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(makeSseStream(["event: error\ndata: Upstream crashed\n\n"]), {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );
    const onPlainError = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, { onError: onPlainError });
    expect(onPlainError).toHaveBeenCalledWith({
      code: "AI_STREAM_ERROR",
      message: "Upstream crashed",
    });

    // Missing Content-Type header must be rejected strictly as AI_STREAM_INVALID
    const emptyCtResponse = {
      ok: true,
      status: 200,
      headers: new Headers(),
      body: makeSseStream(['event: done\ndata: {"answer":"ok"}\n\n']),
    } as unknown as Response;
    vi.stubGlobal("fetch", vi.fn().mockResolvedValueOnce(emptyCtResponse));
    await expect(aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, {})).rejects.toMatchObject({
      code: "AI_STREAM_INVALID",
    });
  });

  it("calls listProposals without status param and decideProposal with Idempotency-Key header", async () => {
    const getSpy = vi
      .spyOn(apiClient, "get")
      .mockResolvedValueOnce({ data: { success: true, data: [] } });
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          proposal: {
            id: "prop-1",
            boardId: BOARD_ID,
            conversationId: CONV_ID,
            requestedBy: "u-1",
            actionType: "CREATE_CARD",
            status: "APPROVED",
            summary: "Create login task",
            createdAt: "2026-12-20T00:00:00.000Z",
          },
          result: { card: { id: "card-9", cardKey: "CARD-009", title: "Login" } },
          idempotentReplay: true,
        },
      },
    });

    await aiApi.listProposals(BOARD_ID);
    expect(getSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/ai/proposals`, undefined);

    const res = await aiApi.decideProposal(
      BOARD_ID,
      "prop-1",
      { decision: "APPROVE", editedPayload: { title: "Login v2" } },
      "idem-key-123"
    );

    expect(postSpy).toHaveBeenCalledWith(
      `/boards/${BOARD_ID}/ai/proposals/prop-1/decide`,
      { decision: "APPROVE", editedPayload: { title: "Login v2" } },
      { headers: { "Idempotency-Key": "idem-key-123" } }
    );
    expect(res.idempotentReplay).toBe(true);
    expect(res.proposal.status).toBe("APPROVED");

    postSpy.mockResolvedValueOnce({
      data: {
        success: true,
        data: {
          proposal: {
            id: "prop-2",
            boardId: BOARD_ID,
            conversationId: null,
            requestedBy: "u-1",
            actionType: "MOVE_CARD",
            status: "REJECTED",
            summary: "Move card",
            createdAt: "2026-12-20T00:00:00.000Z",
          },
          result: { rejected: true },
          idempotentReplay: false,
        },
      },
    });
    await aiApi.decideProposal(BOARD_ID, "prop-2", { decision: "REJECT" }, "idem-key-456");
    expect(postSpy).toHaveBeenLastCalledWith(
      `/boards/${BOARD_ID}/ai/proposals/prop-2/decide`,
      { decision: "REJECT" },
      { headers: { "Idempotency-Key": "idem-key-456" } }
    );
  });

  it("parses github_references with URL safety and handles SSE replace resets", async () => {
    const stream = makeSseStream([
      'event: delta\ndata: {"text":"bad draft [S99]"}\n\n',
      'event: replace\ndata: {"request_id":"req-1","text":""}\n\n',
      'event: delta\ndata: {"text":"clean [G1] [G2]"}\n\n',
      'event: done\ndata: {"answer":"clean [G1] [G2]","status":"answered","github_references":[{"label":"[G1]","repository":"NEXORA-UIT/ai","kind":"file","path":"src/a.py","url":"https://github.com/NEXORA-UIT/ai/blob/main/src/a.py"},{"label":"[G2]","repo":"NEXORA-UIT/ai","kind":"repo","url":"https://evil.example/steal"},{"label":"[G3]","repo":"NEXORA-UIT/ai","kind":"commit","url":"javascript:alert(1)"},{"label":"[G4]","repo":"NEXORA-UIT/ai","kind":"pull_request","url":"https://user:pass@github.com/NEXORA-UIT/ai/pull/1"}]}\n\n',
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );

    const onReplace = vi.fn();
    const onDone = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "repo?" }, { onReplace, onDone });
    expect(onReplace).toHaveBeenCalledWith({ requestId: "req-1", text: "" });
    expect(onDone).toHaveBeenCalledWith(
      expect.objectContaining({
        answer: "clean [G1] [G2]",
        githubReferences: [
          expect.objectContaining({
            label: "[G1]",
            repo: "NEXORA-UIT/ai",
            kind: "file",
            url: "https://github.com/NEXORA-UIT/ai/blob/main/src/a.py",
          }),
          expect.objectContaining({ label: "[G2]", url: null }),
          expect.objectContaining({ label: "[G3]", url: null }),
          expect.objectContaining({ label: "[G4]", url: null }),
        ],
      })
    );
  });

  it("defaults githubReferences to [] when old BE omits it", async () => {
    const stream = makeSseStream([
      'event: done\ndata: {"answer":"ok","status":"answered"}\n\n',
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );
    const onDone = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, { onDone });
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ githubReferences: [] }));
  });

  it("resets accumulated text on empty, non-JSON, and JSON-null SSE replace frames", async () => {
    const stream = makeSseStream([
      'event: delta\ndata: {"text":"stale draft [S99]"}\n\n',
      "event: replace\ndata: \n\n",
      'event: delta\ndata: {"text":"stale 2"}\n\n',
      "event: replace\ndata: not-json\n\n",
      'event: delta\ndata: {"text":"stale 3"}\n\n',
      "event: replace\ndata: null\n\n",
      'event: delta\ndata: {"text":"clean"}\n\n',
      'event: done\ndata: {"status":"answered"}\n\n',
    ]);
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(stream, {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );
    const onReplace = vi.fn();
    const onDone = vi.fn();
    await aiApi.streamAgentChat(BOARD_ID, { question: "hi" }, { onReplace, onDone });
    expect(onReplace).toHaveBeenCalledTimes(3);
    expect(onReplace).toHaveBeenNthCalledWith(1, { requestId: "", text: "" });
    expect(onReplace).toHaveBeenNthCalledWith(2, { requestId: "", text: "" });
    expect(onReplace).toHaveBeenNthCalledWith(3, { requestId: "", text: "" });
    expect(onDone).toHaveBeenCalledWith(expect.objectContaining({ answer: "clean" }));
  });
});
