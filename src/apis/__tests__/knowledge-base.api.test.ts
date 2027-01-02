import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { ApiError, apiClient } from "../client";
import { useAuthStore } from "@/stores/auth.store";
import {
  knowledgeBaseApi,
  parseContentDispositionFileName,
  parseSseFrames,
} from "../knowledge-base.api";
import type { KnowledgeDocument, RAGCitation, RagHistoryEntry } from "@/types/knowledge-base";

const BOARD_ID = "00000000-0000-4000-8000-000000000001";
const DOC_ID = "00000000-0000-4000-8000-000000000011";
const ENTRY_ID = "00000000-0000-4000-8000-000000000021";

function mockDoc(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    id: DOC_ID,
    boardId: BOARD_ID,
    uploadedBy: "user-1",
    uploaderName: "Alice",
    fileName: "Báo cáo sprint.pdf",
    fileExtension: "pdf",
    mimeType: "application/pdf",
    fileSize: 1024,
    checksum: "abc",
    status: "READY",
    processingGeneration: "gen-1",
    chunkCount: 5,
    errorMessage: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function makeSseStream(chunks: string[]): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder();
  return new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
}

describe("knowledgeBaseApi helpers", () => {
  it("parses RFC 5987 UTF-8 filename* and falls back safely on malformed escapes", () => {
    expect(
      parseContentDispositionFileName(
        "attachment; filename=\"fallback.pdf\"; filename*=UTF-8''B%C3%A1o%20c%C3%A1o%20ti%E1%BA%BFng%20Vi%E1%BB%87t.pdf",
        "default.pdf"
      )
    ).toBe("Báo cáo tiếng Việt.pdf");

    expect(parseContentDispositionFileName('attachment; filename="notes.md"', "default.md")).toBe(
      "notes.md"
    );

    expect(
      parseContentDispositionFileName("attachment; filename*=UTF-8''%E0%A4%A", "safe-fallback.pdf")
    ).toBe("safe-fallback.pdf");
  });

  it("buffers split SSE frames and handles CRLF line endings", () => {
    const part1 = parseSseFrames('event: answer.delta\r\ndata: {"del');
    expect(part1.frames).toEqual([]);
    const part2 = parseSseFrames(`${part1.rest}ta":"Hello"}\r\n\r\nevent: done\n`);
    expect(part2.frames).toEqual([{ event: "answer.delta", data: '{"delta":"Hello"}' }]);
    const part3 = parseSseFrames(`${part2.rest}data: {"refused":false}\n\n`);
    expect(part3.frames).toEqual([{ event: "done", data: '{"refused":false}' }]);
    expect(part3.rest).toBe("");
  });
});

describe("knowledgeBaseApi REST endpoints", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useAuthStore.setState({
      accessToken: "token-v1",
      refreshToken: "refresh-v1",
      isAuthenticated: true,
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("lists, uploads, retries, and deletes documents via /api/v1 without local fallback", async () => {
    const doc = mockDoc();
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: { success: true, data: [doc] },
    });
    const docs = await knowledgeBaseApi.listDocuments(BOARD_ID);
    expect(getSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/documents`);
    expect(docs).toEqual([doc]);

    const failedDoc = mockDoc({ status: "FAILED", errorMessage: "Embedding quota exceeded" });
    const postSpy = vi.spyOn(apiClient, "post").mockResolvedValueOnce({
      data: { success: true, data: failedDoc },
    });
    const file = new File(["hello"], "spec.pdf", { type: "application/pdf" });
    const {signal} = new AbortController();
    const uploaded = await knowledgeBaseApi.uploadDocument(BOARD_ID, file, undefined, signal);
    expect(postSpy).toHaveBeenCalledWith(
      `/boards/${BOARD_ID}/documents`,
      expect.any(FormData),
      expect.objectContaining({ signal, headers: { "Content-Type": "multipart/form-data" } })
    );
    expect(uploaded.status).toBe("FAILED");
    expect(uploaded.errorMessage).toBe("Embedding quota exceeded");

    postSpy.mockResolvedValueOnce({ data: { success: true, data: doc } });
    const retried = await knowledgeBaseApi.retryDocument(DOC_ID);
    expect(postSpy).toHaveBeenCalledWith(`/documents/${DOC_ID}/retry`);
    expect(retried.status).toBe("READY");

    const delSpy = vi.spyOn(apiClient, "delete").mockResolvedValueOnce({
      data: { success: true, data: { id: DOC_ID, deleted: true } },
    });
    await knowledgeBaseApi.deleteDocument(DOC_ID);
    expect(delSpy).toHaveBeenCalledWith(`/documents/${DOC_ID}`);
  });

  it("propagates API errors instead of returning mock documents", async () => {
    vi.spyOn(apiClient, "get").mockRejectedValueOnce(new ApiError("Forbidden", "FORBIDDEN", 403));
    await expect(knowledgeBaseApi.listDocuments(BOARD_ID)).rejects.toMatchObject({
      status: 403,
      code: "FORBIDDEN",
    });
  });

  it("downloads original binary blob with decoded UTF-8 filename", async () => {
    const rawBlob = new Blob(["PDF-BYTES"], { type: "application/pdf" });
    vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: rawBlob,
      headers: {
        "content-disposition": "attachment; filename*=UTF-8''T%C3%A0i%20li%E1%BB%87u.pdf",
        "content-type": "application/pdf",
      },
    });
    const downloaded = await knowledgeBaseApi.downloadDocument(DOC_ID, "fallback.pdf");
    expect(downloaded.fileName).toBe("Tài liệu.pdf");
    expect(downloaded.mimeType).toBe("application/pdf");
    expect(downloaded.blob).toBe(rawBlob);
  });

  it("manages RAG history endpoints", async () => {
    const entry: RagHistoryEntry = {
      id: ENTRY_ID,
      boardId: BOARD_ID,
      question: "What is Nexora?",
      answer: "A multi-domain PM platform.",
      refused: false,
      citations: [],
      createdAt: "2026-12-20T00:00:00.000Z",
    };
    const getSpy = vi.spyOn(apiClient, "get").mockResolvedValueOnce({
      data: { success: true, data: [entry] },
    });
    const delSpy = vi.spyOn(apiClient, "delete").mockResolvedValue({
      data: { success: true, data: { deleted: true } },
    });

    const history = await knowledgeBaseApi.listRagHistory(BOARD_ID);
    expect(getSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/rag/history`);
    expect(history).toEqual([entry]);

    await knowledgeBaseApi.deleteRagHistoryEntry(BOARD_ID, ENTRY_ID);
    expect(delSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/rag/history/${ENTRY_ID}`);

    await knowledgeBaseApi.clearRagHistory(BOARD_ID);
    expect(delSpy).toHaveBeenCalledWith(`/boards/${BOARD_ID}/rag/history`);
  });

  it("streams answer.delta, citation, and done across split SSE chunks", async () => {
    const citation: RAGCitation = {
      chunkId: "c-1",
      documentId: DOC_ID,
      fileName: "srs.pdf",
      pageNumber: 3,
      snippet: "Multi-domain support",
    };
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        makeSseStream([
          'event: answer.delta\ndata: {"schemaVersion":1,"correlationId":"r1","del',
          'ta":"Nexora supports multi-domain."}\n\nevent: citation\n',
          `data: ${JSON.stringify({ schemaVersion: 1, correlationId: "r1", ...citation })}\n\n`,
          `event: done\ndata: ${JSON.stringify({ schemaVersion: 1, correlationId: "r1", refused: false, historyEntryId: ENTRY_ID, citations: [citation] })}\n\n`,
        ]),
        { status: 200, headers: { "Content-Type": "text/event-stream" } }
      )
    );
    vi.stubGlobal("fetch", fetchMock);

    const deltas: string[] = [];
    const citations: RAGCitation[] = [];
    let doneEvent: { refused: boolean; historyEntryId: string; citations: RAGCitation[] } | null =
      null;

    await knowledgeBaseApi.streamRagQuery(
      BOARD_ID,
      { question: "What is Nexora?" },
      {
        onDelta: (delta) => deltas.push(delta),
        onCitation: (cit) => citations.push(cit),
        onDone: (payload) => {
          doneEvent = payload;
        },
      }
    );

    expect(fetchMock).toHaveBeenCalledWith(
      expect.stringContaining(`/boards/${BOARD_ID}/rag/query`),
      expect.objectContaining({
        method: "POST",
        headers: expect.objectContaining({
          Authorization: "Bearer token-v1",
          Accept: "text/event-stream",
        }),
      })
    );
    expect(deltas).toEqual(["Nexora supports multi-domain."]);
    expect(citations).toEqual([{ ...citation, startOffset: null, endOffset: null }]);
    expect(doneEvent).toMatchObject({ refused: false, historyEntryId: ENTRY_ID });
  });

  it("retries pre-flight 401 once via /auth/me when session generation stays intact", async () => {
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
          makeSseStream(['event: done\ndata: {"refused":false,"historyEntryId":"h1","citations":[]}\n\n']),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      );
    vi.stubGlobal("fetch", fetchMock);

    const onDone = vi.fn();
    await knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, { onDone });

    expect(getSpy).toHaveBeenCalledWith("/auth/me");
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe("Bearer token-v2");
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("throws ApiError with AI_SERVICE_DISABLED on pre-flight 503", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            success: false,
            error: {
              code: "AI_SERVICE_DISABLED",
              message: "AI maintenance in progress",
            },
          }),
          { status: 503, headers: { "Content-Type": "application/json" } }
        )
      )
    );

    await expect(
      knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, {})
    ).rejects.toMatchObject({
      status: 503,
      code: "AI_SERVICE_DISABLED",
      message: "AI maintenance in progress",
    });
  });

  it("aborts pre-flight 401 retry when auth session changes during refresh", async () => {
    vi.spyOn(apiClient, "get").mockImplementationOnce(async () => {
      // Simulate logout + login as a different user (advances AuthSessionTicket)
      useAuthStore.getState().clearAuth();
      useAuthStore.setState({
        accessToken: "other-token",
        refreshToken: "other-refresh",
        isAuthenticated: true,
        user: { id: "u-other", email: "other@nexora.dev", fullName: "Other", avatarUrl: null } as never,
      });
      return { data: { success: true } };
    });
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(JSON.stringify({ error: { code: "UNAUTHORIZED", message: "Expired" } }), {
        status: 401,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    await expect(
      knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, {})
    ).rejects.toMatchObject({ code: "AUTH_SESSION_CHANGED" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("rejects truncated SSE stream when EOF arrives without done or error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(makeSseStream(['event: answer.delta\ndata: {"delta":"Partial"}\n\n']), {
          status: 200,
          headers: { "Content-Type": "text/event-stream" },
        })
      )
    );

    const onDelta = vi.fn();
    await expect(
      knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, { onDelta })
    ).rejects.toMatchObject({ code: "RAG_STREAM_INCOMPLETE" });
    expect(onDelta).toHaveBeenCalledWith("Partial");
  });

  it("rejects HTTP 200 response with non-SSE content type", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response("<html>ok</html>", {
          status: 200,
          headers: { "Content-Type": "text/html" },
        })
      )
    );

    await expect(
      knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, {})
    ).rejects.toMatchObject({ code: "RAG_STREAM_INVALID" });
  });

  it("flushes trailing SSE done frame without final blank line on EOF", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValueOnce(
        new Response(
          makeSseStream(['event: done\ndata: {"refused":false,"historyEntryId":"h-eof","citations":[]}']),
          { status: 200, headers: { "Content-Type": "text/event-stream" } }
        )
      )
    );

    const onDone = vi.fn();
    await knowledgeBaseApi.streamRagQuery(BOARD_ID, { question: "hi" }, { onDone });
    expect(onDone).toHaveBeenCalledWith({
      refused: false,
      historyEntryId: "h-eof",
      citations: [],
    });
  });
});
