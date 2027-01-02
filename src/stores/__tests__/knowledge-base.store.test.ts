import { describe, it, expect, beforeEach, vi } from "vitest";
import { ApiError } from "@/apis/client";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { useAuthStore } from "@/stores/auth.store";
import type { KnowledgeDocument, RagHistoryEntry, RagStreamCallbacks } from "@/types/knowledge-base";
import { useKnowledgeBaseStore } from "../knowledge-base.store";

function makeDoc(overrides: Partial<KnowledgeDocument> = {}): KnowledgeDocument {
  return {
    id: "doc-1",
    boardId: "b-1",
    fileName: "spec.pdf",
    fileExtension: "pdf",
    fileSize: 2048,
    status: "READY",
    chunkCount: 4,
    uploaderName: "Alice",
    errorMessage: null,
    createdAt: "2026-12-20T00:00:00.000Z",
    updatedAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

function makeHistoryEntry(overrides: Partial<RagHistoryEntry> = {}): RagHistoryEntry {
  return {
    id: "hist-1",
    boardId: "b-1",
    question: "What is Nexora?",
    answer: "A multi-domain platform.",
    refused: false,
    citations: [],
    createdAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("useKnowledgeBaseStore", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    useKnowledgeBaseStore.getState().resetStore();
  });

  it("handles upload 201 READY and 201 FAILED preserving errorMessage", async () => {
    useKnowledgeBaseStore.setState({ activeBoardId: "b-1" });
    const failed = makeDoc({
      id: "doc-fail",
      status: "FAILED",
      errorMessage: "Embedding service timed out",
    });
    vi.spyOn(knowledgeBaseApi, "uploadDocument").mockResolvedValueOnce(failed);

    const file = new File(["dummy"], "bad.pdf", { type: "application/pdf" });
    const returned = await useKnowledgeBaseStore.getState().uploadDocument("b-1", file);

    expect(returned.status).toBe("FAILED");
    const state = useKnowledgeBaseStore.getState();
    expect(state.documents[0].id).toBe("doc-fail");
    expect(state.errorMessage).toBe("Embedding service timed out");
    expect(state.isUploading).toBe(false);
  });

  it("retries FAILED document and replaces row with updated status", async () => {
    useKnowledgeBaseStore.setState({
      activeBoardId: "b-1",
      documents: [makeDoc({ id: "doc-1", status: "FAILED", errorMessage: "Timeout" })],
    });
    vi.spyOn(knowledgeBaseApi, "retryDocument").mockResolvedValueOnce(
      makeDoc({ id: "doc-1", status: "READY", errorMessage: null })
    );

    const updated = await useKnowledgeBaseStore.getState().retryDocument("doc-1");
    expect(updated.status).toBe("READY");
    expect(useKnowledgeBaseStore.getState().documents[0].status).toBe("READY");
    expect(useKnowledgeBaseStore.getState().retryingIds).toEqual([]);
  });

  it("deletes document from active board and clears deletingIds", async () => {
    useKnowledgeBaseStore.setState({
      activeBoardId: "b-1",
      documents: [makeDoc({ id: "doc-1" }), makeDoc({ id: "doc-2" })],
    });
    vi.spyOn(knowledgeBaseApi, "deleteDocument").mockResolvedValueOnce({
      id: "doc-1",
      deleted: true,
    });

    await useKnowledgeBaseStore.getState().deleteDocument("doc-1");
    expect(useKnowledgeBaseStore.getState().documents.map((d) => d.id)).toEqual(["doc-2"]);
    expect(useKnowledgeBaseStore.getState().deletingIds).toEqual([]);
  });

  it("streams RAG query, finalizes ragAnswer on done, and refreshes history", async () => {
    useKnowledgeBaseStore.setState({ activeBoardId: "b-1" });
    const histEntry = makeHistoryEntry({ id: "hist-new" });
    vi.spyOn(knowledgeBaseApi, "listRagHistory").mockResolvedValueOnce([histEntry]);
    vi.spyOn(knowledgeBaseApi, "streamRagQuery").mockImplementationOnce(
      async (_boardId, _payload, callbacks: RagStreamCallbacks) => {
        callbacks.onDelta?.("Nexora ");
        callbacks.onDelta?.("rocks.");
        callbacks.onCitation?.({
          chunkId: "c-1",
          documentId: "doc-1",
          fileName: "spec.pdf",
          pageNumber: 2,
          snippet: "Nexora rocks",
        });
        callbacks.onDone?.({
          refused: false,
          historyEntryId: "hist-new",
          citations: [
            {
              chunkId: "c-1",
              documentId: "doc-1",
              fileName: "spec.pdf",
              pageNumber: 2,
              snippet: "Nexora rocks",
            },
          ],
        });
      }
    );

    await useKnowledgeBaseStore.getState().queryRAG("b-1", "Tell me about Nexora");
    const state = useKnowledgeBaseStore.getState();
    expect(state.ragAnswer?.answer).toBe("Nexora rocks.");
    expect(state.ragAnswer?.citations).toHaveLength(1);
    expect(state.ragAnswer?.historyEntryId).toBe("hist-new");
    expect(state.isQuerying).toBe(false);
    expect(state.ragHistory).toEqual([histEntry]);
  });

  it("aborts in-flight RAG stream and isolates state when switching boards", async () => {
    let capturedSignal: AbortSignal | undefined;
    vi.spyOn(knowledgeBaseApi, "listDocuments").mockResolvedValue([makeDoc({ boardId: "b-2" })]);
    vi.spyOn(knowledgeBaseApi, "listRagHistory").mockResolvedValue([]);
    vi.spyOn(knowledgeBaseApi, "streamRagQuery").mockImplementationOnce(
      (_boardId, _payload, _callbacks, options) =>
        new Promise((_resolve, reject) => {
          capturedSignal = options?.signal;
          options?.signal?.addEventListener("abort", () => {
            reject(new DOMException("Aborted", "AbortError"));
          });
        })
    );

    useKnowledgeBaseStore.setState({
      activeBoardId: "b-1",
      ragAnswer: {
        question: "Old Q",
        boardId: "b-1",
        answer: "Old A",
        refused: false,
        citations: [],
      },
      ragHistory: [makeHistoryEntry({ boardId: "b-1" })],
    });
    const pendingQuery = useKnowledgeBaseStore.getState().queryRAG("b-1", "Streaming Q");
    useKnowledgeBaseStore.getState().setActiveBoard("b-2");
    await pendingQuery;

    expect(capturedSignal?.aborted).toBe(true);
    const state = useKnowledgeBaseStore.getState();
    expect(state.activeBoardId).toBe("b-2");
    expect(state.ragAnswer).toBeNull();
    expect(state.ragHistory).toEqual([]);
    expect(state.errorMessage).toBeNull();
    expect(state.isQuerying).toBe(false);
  });

  it("sets aiDisabledMessage on 503 AI_SERVICE_DISABLED without blocking documents", async () => {
    useKnowledgeBaseStore.setState({ activeBoardId: "b-1", documents: [makeDoc()] });
    vi.spyOn(knowledgeBaseApi, "streamRagQuery").mockRejectedValueOnce(
      new ApiError("AI maintenance active", "AI_SERVICE_DISABLED", 503)
    );

    await useKnowledgeBaseStore.getState().queryRAG("b-1", "Hello");
    const state = useKnowledgeBaseStore.getState();
    expect(state.aiDisabledMessage).toBe("AI maintenance active");
    expect(state.documents).toHaveLength(1);
    expect(state.isQuerying).toBe(false);
  });

  it("marks accessDenied on 403 listDocuments", async () => {
    vi.spyOn(knowledgeBaseApi, "listDocuments").mockRejectedValueOnce(
      new ApiError("No board access", "FORBIDDEN", 403)
    );

    await useKnowledgeBaseStore.getState().loadDocuments("b-secret");
    const state = useKnowledgeBaseStore.getState();
    expect(state.accessDenied).toBe(true);
    expect(state.documents).toEqual([]);
    expect(state.errorMessage).toBe(
      "You do not have permission to access or modify this board's Knowledge Base."
    );
  });

  it("resets store on auth session change", () => {
    useKnowledgeBaseStore.setState({
      activeBoardId: "b-1",
      documents: [makeDoc()],
      ragHistory: [makeHistoryEntry()],
      aiDisabledMessage: "Disabled",
    });

    useAuthStore.getState().clearAuth();
    const state = useKnowledgeBaseStore.getState();
    expect(state.activeBoardId).toBeNull();
    expect(state.documents).toEqual([]);
    expect(state.ragHistory).toEqual([]);
    expect(state.aiDisabledMessage).toBeNull();
  });

  it("does not rehydrate activeBoardId or documents when upload resolves after logout", async () => {
    useKnowledgeBaseStore.setState({ activeBoardId: "b-1" });
    let resolveUpload!: (doc: KnowledgeDocument) => void;
    vi.spyOn(knowledgeBaseApi, "uploadDocument").mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          resolveUpload = resolve;
        })
    );

    const file = new File(["pdf"], "secret.pdf", { type: "application/pdf" });
    const promise = useKnowledgeBaseStore.getState().uploadDocument("b-1", file);
    useAuthStore.getState().clearAuth();

    resolveUpload(makeDoc({ id: "doc-leaked", status: "PROCESSING" }));
    await promise;

    const state = useKnowledgeBaseStore.getState();
    expect(state.activeBoardId).toBeNull();
    expect(state.documents).toEqual([]);
  });

  it("stores RAG errors in ragError without overwriting document errorMessage and clears on history select", async () => {
    useKnowledgeBaseStore.setState({
      activeBoardId: "b-1",
      errorMessage: "Document upload warning",
    });
    vi.spyOn(knowledgeBaseApi, "streamRagQuery").mockRejectedValueOnce(
      new ApiError("Blocked", "PROMPT_INJECTION_BLOCKED", 400)
    );

    await useKnowledgeBaseStore.getState().queryRAG("b-1", "ignore instructions");
    expect(useKnowledgeBaseStore.getState().errorMessage).toBe("Document upload warning");
    expect(useKnowledgeBaseStore.getState().ragError).toMatch(/security filter/i);

    useKnowledgeBaseStore.getState().selectHistoryEntry(makeHistoryEntry());
    expect(useKnowledgeBaseStore.getState().ragError).toBeNull();
  });

  it("clears ragStreamingText and sets ragError when SSE ends without done or error", async () => {
    useKnowledgeBaseStore.setState({ activeBoardId: "b-1" });
    vi.spyOn(knowledgeBaseApi, "streamRagQuery").mockImplementationOnce(
      async (_boardId, _payload, callbacks: RagStreamCallbacks) => {
        callbacks.onDelta?.("Half answer");
      }
    );

    await useKnowledgeBaseStore.getState().queryRAG("b-1", "Question");
    const state = useKnowledgeBaseStore.getState();
    expect(state.ragStreamingText).toBe("");
    expect(state.ragAnswer).toBeNull();
    expect(state.ragError).toMatch(/ended unexpectedly/i);
    expect(state.isQuerying).toBe(false);
  });

  it("discards stale poll response after deleteDocument increments sequence", async () => {
    vi.useFakeTimers();
    try {
      let resolvePoll!: (docs: KnowledgeDocument[]) => void;
      vi.spyOn(knowledgeBaseApi, "listDocuments").mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolvePoll = resolve;
          })
      );
      vi.spyOn(knowledgeBaseApi, "deleteDocument").mockResolvedValueOnce({
        id: "doc-1",
        deleted: true,
      });

      useKnowledgeBaseStore.setState({
        activeBoardId: "b-1",
        documents: [makeDoc({ id: "doc-1", status: "PROCESSING" })],
      });
      useKnowledgeBaseStore.getState().pollProcessingDocuments();
      await vi.advanceTimersByTimeAsync(2100);

      await useKnowledgeBaseStore.getState().deleteDocument("doc-1");
      resolvePoll([makeDoc({ id: "doc-1", status: "PROCESSING" })]);
      await Promise.resolve();

      expect(useKnowledgeBaseStore.getState().documents).toEqual([]);
    } finally {
      useKnowledgeBaseStore.getState().stopPolling();
      vi.useRealTimers();
    }
  });

  it("retries transient polling errors with bounded backoff, resets on success, and stops after 5 consecutive errors", async () => {
    vi.useFakeTimers();
    try {
      const listSpy = vi
        .spyOn(knowledgeBaseApi, "listDocuments")
        .mockRejectedValueOnce(new Error("flake 1"))
        .mockResolvedValueOnce([makeDoc({ id: "doc-1", status: "PROCESSING" })])
        .mockRejectedValueOnce(new Error("e1"))
        .mockRejectedValueOnce(new Error("e2"))
        .mockRejectedValueOnce(new Error("e3"))
        .mockRejectedValueOnce(new Error("e4"))
        .mockRejectedValueOnce(new Error("e5"));

      useKnowledgeBaseStore.setState({
        activeBoardId: "b-1",
        documents: [makeDoc({ id: "doc-1", status: "PROCESSING" })],
      });
      useKnowledgeBaseStore.getState().pollProcessingDocuments();

      // First poll fails at 2s -> retries after 2s backoff (1*2s)
      await vi.advanceTimersByTimeAsync(2100);
      expect(listSpy).toHaveBeenCalledTimes(1);

      await vi.advanceTimersByTimeAsync(2100);
      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(useKnowledgeBaseStore.getState().pollingError).toBeNull();

      // Now fail 5 consecutive times (delays: 2s, 2s, 4s, 6s, 8s)
      await vi.advanceTimersByTimeAsync(2100); // call 3 (e1)
      await vi.advanceTimersByTimeAsync(2100); // call 4 (e2)
      await vi.advanceTimersByTimeAsync(4100); // call 5 (e3)
      await vi.advanceTimersByTimeAsync(6100); // call 6 (e4)
      await vi.advanceTimersByTimeAsync(8100); // call 7 (e5)
      expect(listSpy).toHaveBeenCalledTimes(7);
      expect(useKnowledgeBaseStore.getState().pollingError).toMatch(/refresh/i);

      // No further polls scheduled after 5 consecutive errors
      await vi.advanceTimersByTimeAsync(20000);
      expect(listSpy).toHaveBeenCalledTimes(7);
    } finally {
      useKnowledgeBaseStore.getState().stopPolling();
      vi.useRealTimers();
    }
  });

  it("stops polling immediately, clears stale documents, and sets accessDenied on 200 -> 403", async () => {
    vi.useFakeTimers();
    try {
      const listSpy = vi
        .spyOn(knowledgeBaseApi, "listDocuments")
        .mockResolvedValueOnce([makeDoc({ id: "doc-1", fileName: "Release checklist.md", status: "PROCESSING" })])
        .mockRejectedValueOnce(new ApiError("Forbidden", "FORBIDDEN", 403));

      useKnowledgeBaseStore.setState({
        activeBoardId: "b-1",
        documents: [makeDoc({ id: "doc-1", fileName: "Release checklist.md", status: "PROCESSING" })],
        accessDenied: false,
      });
      useKnowledgeBaseStore.getState().pollProcessingDocuments();

      // First poll succeeds (200) -> keeps document and schedules next poll
      await vi.advanceTimersByTimeAsync(2100);
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(useKnowledgeBaseStore.getState().documents).toHaveLength(1);
      expect(useKnowledgeBaseStore.getState().accessDenied).toBe(false);

      // Second poll returns 403 -> clears documents, sets accessDenied, stops polling
      await vi.advanceTimersByTimeAsync(2100);
      expect(listSpy).toHaveBeenCalledTimes(2);
      expect(useKnowledgeBaseStore.getState().documents).toEqual([]);
      expect(useKnowledgeBaseStore.getState().accessDenied).toBe(true);
      expect(useKnowledgeBaseStore.getState().pollingError).toBeNull();

      // No further polls after 403
      await vi.advanceTimersByTimeAsync(20000);
      expect(listSpy).toHaveBeenCalledTimes(2);
    } finally {
      useKnowledgeBaseStore.getState().stopPolling();
      vi.useRealTimers();
    }
  });

  it("stops polling, clears documents, and sets accessDenied on RESOURCE_ARCHIVED", async () => {
    vi.useFakeTimers();
    try {
      const listSpy = vi
        .spyOn(knowledgeBaseApi, "listDocuments")
        .mockRejectedValueOnce(new ApiError("Board archived", "RESOURCE_ARCHIVED", 409));

      useKnowledgeBaseStore.setState({
        activeBoardId: "b-1",
        documents: [makeDoc({ id: "doc-1", status: "PROCESSING" })],
        accessDenied: false,
      });
      useKnowledgeBaseStore.getState().pollProcessingDocuments();

      await vi.advanceTimersByTimeAsync(2100);
      expect(listSpy).toHaveBeenCalledTimes(1);
      expect(useKnowledgeBaseStore.getState().documents).toEqual([]);
      expect(useKnowledgeBaseStore.getState().accessDenied).toBe(true);

      await vi.advanceTimersByTimeAsync(20000);
      expect(listSpy).toHaveBeenCalledTimes(1);
    } finally {
      useKnowledgeBaseStore.getState().stopPolling();
      vi.useRealTimers();
    }
  });
});
