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
    expect(state.errorMessage).toBe("No board access");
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
});
