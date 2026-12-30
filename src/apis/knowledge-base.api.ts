import { ApiError, apiClient } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import type { ApiSuccessResponse } from "@/types";
import type {
  DownloadedKnowledgeDocument,
  KnowledgeDocument,
  RAGCitation,
  RagHistoryEntry,
  RagQueryPayload,
  RagStreamCallbacks,
  RagStreamDonePayload,
  RagStreamErrorPayload,
} from "@/types/knowledge-base";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

export function parseContentDispositionFileName(
  header: string | undefined,
  fallbackName: string
): string {
  if (!header) return fallbackName;

  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    const raw = utf8Match[1].trim().replace(/^"(.*)"$/, "$1");
    try {
      const decoded = decodeURIComponent(raw);
      if (decoded.trim()) return decoded;
    } catch {
      return fallbackName;
    }
  }

  const asciiMatch = header.match(/filename\s*=\s*(?:"([^"]+)"|([^;]+))/i);
  const value = (asciiMatch?.[1] ?? asciiMatch?.[2] ?? "").trim();
  return value || fallbackName;
}

export function parseSseFrames(buffer: string): {
  frames: Array<{ event: string; data: string }>;
  rest: string;
} {
  const frames: Array<{ event: string; data: string }> = [];
  const normalized = buffer.replace(/\r\n/g, "\n");
  const parts = normalized.split("\n\n");
  const rest = parts.pop() ?? "";

  for (const part of parts) {
    if (!part.trim()) continue;
    let event = "message";
    const dataLines: string[] = [];
    for (const line of part.split("\n")) {
      if (line.startsWith("event:")) event = line.slice(6).trim();
      else if (line.startsWith("data:")) dataLines.push(line.slice(5).trim());
    }
    if (dataLines.length > 0) {
      frames.push({ event, data: dataLines.join("\n") });
    }
  }

  return { frames, rest };
}

function parseCitation(raw: Record<string, unknown>): RAGCitation {
  return {
    chunkId: typeof raw.chunkId === "string" ? raw.chunkId : "",
    documentId: typeof raw.documentId === "string" ? raw.documentId : "",
    fileName: typeof raw.fileName === "string" ? raw.fileName : "Document",
    pageNumber: typeof raw.pageNumber === "number" ? raw.pageNumber : null,
    startOffset: typeof raw.startOffset === "number" ? raw.startOffset : null,
    endOffset: typeof raw.endOffset === "number" ? raw.endOffset : null,
    snippet: typeof raw.snippet === "string" ? raw.snippet : null,
    ...(typeof raw.score === "number" ? { score: raw.score } : {}),
  };
}

function dispatchSseFrames(
  frames: Array<{ event: string; data: string }>,
  callbacks: RagStreamCallbacks,
  state: { receivedDone: boolean; receivedError: boolean }
) {
  for (const frame of frames) {
    let parsed: Record<string, unknown>;
    try {
      const raw = JSON.parse(frame.data) as unknown;
      if (!raw || typeof raw !== "object" || Array.isArray(raw)) continue;
      parsed = raw as Record<string, unknown>;
    } catch {
      continue;
    }

    if (frame.event === "answer.delta") {
      if (typeof parsed.delta === "string") callbacks.onDelta?.(parsed.delta);
    } else if (frame.event === "citation") {
      callbacks.onCitation?.(parseCitation(parsed));
    } else if (frame.event === "done") {
      state.receivedDone = true;
      const citations = Array.isArray(parsed.citations)
        ? parsed.citations
            .filter((item): item is Record<string, unknown> =>
              Boolean(item && typeof item === "object" && !Array.isArray(item))
            )
            .map(parseCitation)
        : [];
      const donePayload: RagStreamDonePayload = {
        refused: Boolean(parsed.refused),
        historyEntryId: typeof parsed.historyEntryId === "string" ? parsed.historyEntryId : "",
        citations,
      };
      callbacks.onDone?.(donePayload);
    } else if (frame.event === "error") {
      state.receivedError = true;
      const errorPayload: RagStreamErrorPayload = {
        code: typeof parsed.code === "string" ? parsed.code : "RAG_QUERY_FAILED",
        message:
          typeof parsed.message === "string"
            ? parsed.message
            : "Unable to complete Knowledge Base query.",
      };
      callbacks.onError?.(errorPayload);
    }
  }
}

async function readErrorResponse(response: Response): Promise<ApiError> {
  try {
    const parsed = (await response.json()) as {
      error?: { code?: unknown; message?: unknown };
      message?: unknown;
    };
    const code =
      typeof parsed.error?.code === "string" && parsed.error.code.trim()
        ? parsed.error.code
        : "RAG_QUERY_FAILED";
    const message =
      typeof parsed.error?.message === "string" && parsed.error.message.trim()
        ? parsed.error.message
        : typeof parsed.message === "string" && parsed.message.trim()
          ? parsed.message
          : `Request failed with status ${response.status}`;
    return new ApiError(message, code, response.status);
  } catch {
    return new ApiError(
      `Request failed with status ${response.status}`,
      "RAG_QUERY_FAILED",
      response.status
    );
  }
}

export const knowledgeBaseApi = {
  async listDocuments(boardId: string): Promise<KnowledgeDocument[]> {
    const response = await apiClient.get<
      ApiSuccessResponse<
        | KnowledgeDocument[]
        | { items?: KnowledgeDocument[]; documents?: KnowledgeDocument[] }
      >
    >(`/boards/${encodeURIComponent(boardId)}/documents`);
    const raw = response.data?.data;
    if (Array.isArray(raw)) return raw;
    if (raw && typeof raw === "object") {
      if (Array.isArray(raw.items)) return raw.items;
      if (Array.isArray(raw.documents)) return raw.documents;
    }
    return [];
  },

  async uploadDocument(
    boardId: string,
    file: File,
    onProgress?: (pct: number) => void,
    signal?: AbortSignal
  ): Promise<KnowledgeDocument> {
    const formData = new FormData();
    formData.append("file", file);

    const response = await apiClient.post<ApiSuccessResponse<KnowledgeDocument>>(
      `/boards/${encodeURIComponent(boardId)}/documents`,
      formData,
      {
        headers: { "Content-Type": "multipart/form-data" },
        timeout: 120_000,
        signal,
        onUploadProgress: (progressEvent) => {
          if (progressEvent.total && onProgress) {
            onProgress(Math.round((progressEvent.loaded * 100) / progressEvent.total));
          }
        },
      }
    );
    return response.data.data;
  },

  async downloadDocument(
    documentId: string,
    fallbackName: string,
    signal?: AbortSignal
  ): Promise<DownloadedKnowledgeDocument> {
    const response = await apiClient.get<Blob>(
      `/documents/${encodeURIComponent(documentId)}/download`,
      {
        responseType: "blob",
        timeout: 60_000,
        signal,
      }
    );
    const disposition = response.headers?.["content-disposition"] as string | undefined;
    const contentTypeHeader = response.headers?.["content-type"] as string | undefined;
    const mimeType = contentTypeHeader || response.data.type || "application/octet-stream";
    return {
      blob: response.data,
      fileName: parseContentDispositionFileName(disposition, fallbackName),
      mimeType,
    };
  },

  async retryDocument(documentId: string): Promise<KnowledgeDocument> {
    const response = await apiClient.post<ApiSuccessResponse<KnowledgeDocument>>(
      `/documents/${encodeURIComponent(documentId)}/retry`
    );
    return response.data.data;
  },

  async deleteDocument(documentId: string): Promise<{ id: string; deleted: true }> {
    const response = await apiClient.delete<ApiSuccessResponse<{ id: string; deleted: true }>>(
      `/documents/${encodeURIComponent(documentId)}`
    );
    return response.data.data;
  },

  async listRagHistory(boardId: string): Promise<RagHistoryEntry[]> {
    const response = await apiClient.get<ApiSuccessResponse<RagHistoryEntry[]>>(
      `/boards/${encodeURIComponent(boardId)}/rag/history`
    );
    return response.data.data;
  },

  async deleteRagHistoryEntry(
    boardId: string,
    entryId: string
  ): Promise<{ id: string; deleted: true }> {
    const response = await apiClient.delete<ApiSuccessResponse<{ id: string; deleted: true }>>(
      `/boards/${encodeURIComponent(boardId)}/rag/history/${encodeURIComponent(entryId)}`
    );
    return response.data.data;
  },

  async clearRagHistory(boardId: string): Promise<{ cleared: true }> {
    const response = await apiClient.delete<ApiSuccessResponse<{ cleared: true }>>(
      `/boards/${encodeURIComponent(boardId)}/rag/history`
    );
    return response.data.data;
  },

  async streamRagQuery(
    boardId: string,
    payload: RagQueryPayload,
    callbacks: RagStreamCallbacks,
    options?: { signal?: AbortSignal }
  ): Promise<void> {
    const session = captureAuthSession();
    const url = `${API_BASE_URL}/boards/${encodeURIComponent(boardId)}/rag/query`;

    const doFetch = (token: string | null) =>
      fetch(url, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Accept: "text/event-stream",
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify(payload),
        signal: options?.signal,
      });

    let response = await doFetch(useAuthStore.getState().accessToken);

    if (response.status === 401 && !options?.signal?.aborted) {
      void response.body?.cancel?.();
      await apiClient.get("/auth/me");
      if (options?.signal?.aborted) return;
      if (!isCurrentAuthSession(session)) {
        throw new ApiError("Your session changed. Please try again.", "AUTH_SESSION_CHANGED", 409);
      }
      response = await doFetch(useAuthStore.getState().accessToken);
    }

    if (!response.ok) {
      throw await readErrorResponse(response);
    }

    const contentType = response.headers?.get("content-type") ?? "";
    if (contentType && !contentType.toLowerCase().includes("text/event-stream")) {
      void response.body?.cancel?.();
      throw new ApiError(
        "Unexpected response format from Knowledge Base query service.",
        "RAG_STREAM_INVALID",
        502
      );
    }

    if (!response.body) {
      throw new ApiError("Streaming response body is missing.", "RAG_STREAM_EMPTY", 502);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const streamState = { receivedDone: false, receivedError: false };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { frames, rest } = parseSseFrames(buffer);
        buffer = rest;
        dispatchSseFrames(frames, callbacks, streamState);
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        const { frames } = parseSseFrames(`${buffer}\n\n`);
        dispatchSseFrames(frames, callbacks, streamState);
      }

      if (!options?.signal?.aborted && !streamState.receivedDone && !streamState.receivedError) {
        throw new ApiError(
          "Response stream ended unexpectedly before completing. Please try again.",
          "RAG_STREAM_INCOMPLETE",
          502
        );
      }
    } finally {
      reader.releaseLock();
    }
  },
};
