import { ApiError, apiClient } from "@/apis/client";
import { useAuthStore } from "@/stores/auth.store";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";
import type { ApiSuccessResponse } from "@/types";
import type {
  AiAgentStatus,
  AiChatDonePayload,
  AiChatErrorPayload,
  AiChatPersistedPayload,
  AiChatStreamCallbacks,
  AiChatStreamRequest,
  AiCitation,
  AiConversationDetail,
  AiConversationSummary,
  AiProposalStatus,
  AiProposalSummary,
  DecideProposalRequest,
  DecideProposalResponse,
  DownloadedAiDocument,
  GitHubReference,
  GitHubReferenceKind,
  ReferencedCard,
} from "@/types/ai";

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || "/api/v1").replace(/\/+$/, "");

function parseContentDispositionFileName(header: string | undefined, fallbackName: string): string {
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

export function parseAiSseFrames(buffer: string): {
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

export function normalizeAiCitation(raw: unknown, index = 0): AiCitation | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const chunkId =
    typeof record.chunkId === "string"
      ? record.chunkId
      : typeof record.chunk_id === "string"
        ? record.chunk_id
        : `cit-${index + 1}`;
  const documentId =
    typeof record.documentId === "string" && record.documentId.trim()
      ? record.documentId.trim()
      : typeof record.document_id === "string" && record.document_id.trim()
        ? record.document_id.trim()
        : undefined;
  const type =
    typeof record.type === "string" && record.type.trim() ? record.type.trim() : undefined;
  const sourceType =
    typeof record.sourceType === "string" && record.sourceType.trim()
      ? record.sourceType.trim()
      : typeof record.source_type === "string" && record.source_type.trim()
        ? record.source_type.trim()
        : undefined;
  const pageId =
    typeof record.pageId === "string" && record.pageId.trim()
      ? record.pageId.trim()
      : typeof record.page_id === "string" && record.page_id.trim()
        ? record.page_id.trim()
        : undefined;
  const boardId =
    typeof record.boardId === "string" && record.boardId.trim()
      ? record.boardId.trim()
      : typeof record.board_id === "string" && record.board_id.trim()
        ? record.board_id.trim()
        : null;
  const slug =
    typeof record.slug === "string" && record.slug.trim() ? record.slug.trim() : undefined;
  const headingAnchor =
    typeof record.headingAnchor === "string" && record.headingAnchor.trim()
      ? record.headingAnchor.trim()
      : typeof record.heading_anchor === "string" && record.heading_anchor.trim()
        ? record.heading_anchor.trim()
        : null;
  const fileName =
    typeof record.fileName === "string" && record.fileName.trim()
      ? record.fileName.trim()
      : typeof record.file_name === "string" && record.file_name.trim()
        ? record.file_name.trim()
        : typeof record.title === "string" && record.title.trim()
          ? record.title.trim()
          : typeof record.source_title === "string" && record.source_title.trim()
            ? record.source_title.trim()
            : "Document";
  const pageNumber =
    typeof record.pageNumber === "number"
      ? record.pageNumber
      : typeof record.page_number === "number"
        ? record.page_number
        : typeof record.page === "number"
          ? record.page
          : null;
  const snippet = typeof record.snippet === "string" ? record.snippet : "";
  const pageVersion =
    typeof record.pageVersion === "number"
      ? record.pageVersion
      : typeof record.page_version === "number"
        ? record.page_version
        : null;
  const versionMismatch = Boolean(record.versionMismatch ?? record.version_mismatch);
  const rawLabel =
    typeof record.label === "string" && record.label.trim()
      ? record.label.trim()
      : `[S${index + 1}]`;
  const label = /^S\d+$/i.test(rawLabel) ? `[${rawLabel.toUpperCase()}]` : rawLabel;

  return {
    chunkId,
    documentId,
    fileName,
    pageNumber,
    snippet,
    label,
    ...(type ? { type } : {}),
    ...(sourceType ? { sourceType } : {}),
    ...(pageId ? { pageId } : {}),
    ...(boardId !== null ? { boardId } : {}),
    ...(slug ? { slug } : {}),
    ...(headingAnchor !== null ? { headingAnchor } : {}),
    ...(pageVersion !== null ? { pageVersion } : {}),
    ...(versionMismatch ? { versionMismatch: true } : {}),
  };
}

export function normalizeReferencedCard(raw: unknown, index = 0): ReferencedCard | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const cardId =
    typeof record.card_id === "string" && record.card_id.trim()
      ? record.card_id.trim()
      : typeof record.cardId === "string" && record.cardId.trim()
        ? record.cardId.trim()
        : "";
  if (!cardId) return null;

  const label =
    typeof record.label === "string" && record.label.trim()
      ? record.label.trim()
      : `[C${index + 1}]`;
  const title = typeof record.title === "string" && record.title.trim() ? record.title.trim() : cardId;
  const status = typeof record.status === "string" ? record.status : undefined;
  const listName =
    typeof record.list_name === "string"
      ? record.list_name
      : typeof record.listName === "string"
        ? record.listName
        : undefined;

  return {
    label,
    card_id: cardId,
    title,
    status,
    list_name: listName,
  };
}

function normalizeCitationsArray(value: unknown): AiCitation[] {
  if (!Array.isArray(value)) return [];
  const results: AiCitation[] = [];
  value.forEach((item, idx) => {
    const normalized = normalizeAiCitation(item, idx);
    if (normalized) results.push(normalized);
  });
  return results;
}

const VALID_GITHUB_KINDS = new Set<GitHubReferenceKind>([
  "repo",
  "file",
  "commit",
  "pull_request",
]);

export function isSafeGitHubUrl(url: string | null | undefined): boolean {
  if (typeof url !== "string") return false;
  const cleaned = url.trim();
  if (!cleaned || /\s/.test(cleaned) || /[\p{Cc}]/u.test(cleaned)) return false;
  try {
    const parsed = new URL(cleaned);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "github.com" &&
      !parsed.port &&
      !parsed.username &&
      !parsed.password &&
      parsed.pathname.startsWith("/")
    );
  } catch {
    return false;
  }
}

export function normalizeGitHubReference(raw: unknown, index = 0): GitHubReference | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const repoRaw =
    typeof record.repo === "string" && record.repo.trim()
      ? record.repo.trim()
      : typeof record.repository === "string" && record.repository.trim()
        ? record.repository.trim()
        : "";
  if (!repoRaw) return null;
  const label =
    typeof record.label === "string" && record.label.trim()
      ? record.label.trim()
      : `[G${index + 1}]`;
  const kindRaw = typeof record.kind === "string" ? record.kind.trim().toLowerCase() : "repo";
  const kind: GitHubReferenceKind = VALID_GITHUB_KINDS.has(kindRaw as GitHubReferenceKind)
    ? (kindRaw as GitHubReferenceKind)
    : "repo";
  const rawUrl = typeof record.url === "string" ? record.url.trim() : null;
  const url = isSafeGitHubUrl(rawUrl) ? rawUrl : null;
  const path =
    typeof record.path === "string" && record.path.trim() ? record.path.trim() : null;
  const identifier =
    typeof record.identifier === "string" && record.identifier.trim()
      ? record.identifier.trim()
      : null;
  const title =
    typeof record.title === "string" && record.title.trim() ? record.title.trim() : null;
  return {
    label,
    repo: repoRaw,
    kind,
    url,
    ...(path ? { path } : {}),
    ...(identifier ? { identifier } : {}),
    ...(title ? { title } : {}),
  };
}

export function normalizeGitHubReferencesArray(value: unknown): GitHubReference[] {
  if (!Array.isArray(value)) return [];
  const results: GitHubReference[] = [];
  value.forEach((item, idx) => {
    const normalized = normalizeGitHubReference(item, idx);
    if (normalized) results.push(normalized);
  });
  return results;
}

function normalizeCardsArray(value: unknown): ReferencedCard[] {
  if (!Array.isArray(value)) return [];
  const results: ReferencedCard[] = [];
  value.forEach((item, idx) => {
    const normalized = normalizeReferencedCard(item, idx);
    if (normalized) results.push(normalized);
  });
  return results;
}

function normalizeStatus(raw: unknown): AiAgentStatus {
  if (raw === "insufficient_evidence" || raw === "error" || raw === "answered") return raw;
  return "answered";
}

function dispatchAiSseFrames(
  frames: Array<{ event: string; data: string }>,
  callbacks: AiChatStreamCallbacks,
  state: { receivedDone: boolean; receivedError: boolean; accumulatedText: string }
) {
  for (const frame of frames) {
    let parsed: Record<string, unknown> | null = null;
    try {
      const raw = JSON.parse(frame.data) as unknown;
      if (raw && typeof raw === "object" && !Array.isArray(raw)) {
        parsed = raw as Record<string, unknown>;
      }
    } catch {
      if (frame.event === "delta" && frame.data) {
        state.accumulatedText += frame.data;
        callbacks.onDelta?.(frame.data);
      } else if (frame.event === "done") {
        state.receivedDone = true;
        callbacks.onDone?.({
          answer: frame.data || state.accumulatedText,
          status: "answered",
          citations: [],
          referencedCards: [],
          githubReferences: [],
          executionSteps: [],
          proposalCount: 0,
        });
      } else if (frame.event === "replace") {
        state.accumulatedText = "";
        callbacks.onReplace?.({ requestId: "", text: "" });
      } else if (frame.event === "error") {
        state.receivedError = true;
        callbacks.onError?.({
          code: "AI_STREAM_ERROR",
          message: frame.data || "AI response was interrupted. Please try again.",
        });
      }
      continue;
    }

    if (!parsed) {
      if (frame.event === "replace") {
        state.accumulatedText = "";
        callbacks.onReplace?.({ requestId: "", text: "" });
      }
      continue;
    }

    if (
      frame.event === "status" ||
      frame.event === "step" ||
      frame.event === "tool" ||
      frame.event === "tool_call"
    ) {
      const step =
        typeof parsed.message === "string"
          ? parsed.message
          : typeof parsed.step === "string"
            ? parsed.step
            : typeof parsed.tool === "string"
              ? parsed.status === "completed"
                ? `Finished ${parsed.tool}`
                : `Running ${parsed.tool}...`
              : typeof parsed.name === "string"
                ? `Running ${parsed.name}...`
                : null;
      if (step) callbacks.onStatus?.(step);
    } else if (frame.event === "delta") {
      const text =
        typeof parsed.text === "string"
          ? parsed.text
          : typeof parsed.delta === "string"
            ? parsed.delta
            : null;
      if (text !== null) {
        state.accumulatedText += text;
        callbacks.onDelta?.(text);
      }
    } else if (frame.event === "replace") {
      const text = typeof parsed.text === "string" ? parsed.text : "";
      const requestId =
        typeof parsed.requestId === "string"
          ? parsed.requestId
          : typeof parsed.request_id === "string"
            ? parsed.request_id
            : "";
      state.accumulatedText = text;
      callbacks.onReplace?.({ requestId, text });
    } else if (frame.event === "done") {
      state.receivedDone = true;
      const proposalList = Array.isArray(parsed.proposed_actions)
        ? parsed.proposed_actions
        : Array.isArray(parsed.proposals)
          ? parsed.proposals
          : [];
      const donePayload: AiChatDonePayload = {
        answer: typeof parsed.answer === "string" ? parsed.answer : state.accumulatedText,
        status: normalizeStatus(parsed.status),
        citations: normalizeCitationsArray(parsed.citations),
        referencedCards: normalizeCardsArray(parsed.referenced_cards ?? parsed.referencedCards),
        githubReferences: normalizeGitHubReferencesArray(
          parsed.githubReferences ?? parsed.github_references
        ),
        executionSteps: Array.isArray(parsed.execution_steps)
          ? parsed.execution_steps.filter((s): s is string => typeof s === "string")
          : [],
        proposalCount: proposalList.length,
      };
      callbacks.onDone?.(donePayload);
    } else if (frame.event === "persisted") {
      const persistedPayload: AiChatPersistedPayload = {
        conversationId: typeof parsed.conversationId === "string" ? parsed.conversationId : "",
        messageId: typeof parsed.messageId === "string" ? parsed.messageId : "",
        proposalIds: Array.isArray(parsed.proposalIds)
          ? parsed.proposalIds.filter((id): id is string => typeof id === "string")
          : [],
      };
      callbacks.onPersisted?.(persistedPayload);
    } else if (frame.event === "error") {
      state.receivedError = true;
      const errorCode =
        typeof parsed.code === "string" && parsed.code.trim()
          ? parsed.code
          : typeof parsed.reason_code === "string" && parsed.reason_code.trim()
            ? parsed.reason_code
            : typeof parsed.status === "string" && parsed.status.trim()
              ? parsed.status
              : "AI_STREAM_ERROR";
      const errorPayload: AiChatErrorPayload = {
        code: errorCode,
        message:
          typeof parsed.message === "string" && parsed.message.trim()
            ? parsed.message
            : typeof parsed.detail === "string" && parsed.detail.trim()
              ? parsed.detail
              : "AI response was interrupted. Please try again.",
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
        : "AI_CHAT_FAILED";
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
      "AI_CHAT_FAILED",
      response.status
    );
  }
}

export const aiApi = {
  async listConversations(boardId: string): Promise<AiConversationSummary[]> {
    const response = await apiClient.get<ApiSuccessResponse<AiConversationSummary[]>>(
      `/boards/${encodeURIComponent(boardId)}/ai/conversations`
    );
    return response.data.data;
  },

  async createConversation(boardId: string, title?: string): Promise<AiConversationSummary> {
    const response = await apiClient.post<ApiSuccessResponse<AiConversationSummary>>(
      `/boards/${encodeURIComponent(boardId)}/ai/conversations`,
      title?.trim() ? { title: title.trim() } : {}
    );
    return response.data.data;
  },

  async getConversation(boardId: string, conversationId: string): Promise<AiConversationDetail> {
    const response = await apiClient.get<ApiSuccessResponse<AiConversationDetail>>(
      `/boards/${encodeURIComponent(boardId)}/ai/conversations/${encodeURIComponent(conversationId)}`
    );
    return response.data.data;
  },

  async deleteConversation(
    boardId: string,
    conversationId: string
  ): Promise<{ id: string; deleted: true }> {
    const response = await apiClient.delete<ApiSuccessResponse<{ id: string; deleted: true }>>(
      `/boards/${encodeURIComponent(boardId)}/ai/conversations/${encodeURIComponent(conversationId)}`
    );
    return response.data.data;
  },

  async listProposals(boardId: string, status?: AiProposalStatus): Promise<AiProposalSummary[]> {
    const response = await apiClient.get<ApiSuccessResponse<AiProposalSummary[]>>(
      `/boards/${encodeURIComponent(boardId)}/ai/proposals`,
      status ? { params: { status } } : undefined
    );
    return response.data.data;
  },

  async decideProposal(
    boardId: string,
    proposalId: string,
    payload: DecideProposalRequest,
    idempotencyKey: string
  ): Promise<DecideProposalResponse> {
    const body: DecideProposalRequest = {
      decision: payload.decision,
      ...(payload.editedPayload !== undefined ? { editedPayload: payload.editedPayload } : {}),
    };
    const response = await apiClient.post<ApiSuccessResponse<DecideProposalResponse>>(
      `/boards/${encodeURIComponent(boardId)}/ai/proposals/${encodeURIComponent(proposalId)}/decide`,
      body,
      { headers: { "Idempotency-Key": idempotencyKey } }
    );
    return response.data.data;
  },

  async downloadDocument(
    documentId: string,
    fallbackName: string,
    signal?: AbortSignal
  ): Promise<DownloadedAiDocument> {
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

  async streamAgentChat(
    boardId: string,
    payload: AiChatStreamRequest,
    callbacks: AiChatStreamCallbacks,
    options?: { signal?: AbortSignal }
  ): Promise<void> {
    const session = captureAuthSession();
    const url = `${API_BASE_URL}/boards/${encodeURIComponent(boardId)}/ai/chat`;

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
      await apiClient.get("/auth/me", { signal: options?.signal });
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
    if (!contentType.toLowerCase().includes("text/event-stream")) {
      void response.body?.cancel?.();
      throw new ApiError(
        "Unexpected response format from AI Assistant.",
        "AI_STREAM_INVALID",
        502
      );
    }

    if (!response.body) {
      throw new ApiError("Streaming response body is missing.", "AI_STREAM_EMPTY", 502);
    }

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    const streamState = { receivedDone: false, receivedError: false, accumulatedText: "" };

    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const { frames, rest } = parseAiSseFrames(buffer);
        buffer = rest;
        dispatchAiSseFrames(frames, callbacks, streamState);
      }

      buffer += decoder.decode();
      if (buffer.trim()) {
        const { frames } = parseAiSseFrames(`${buffer}\n\n`);
        dispatchAiSseFrames(frames, callbacks, streamState);
      }

      if (!options?.signal?.aborted && !streamState.receivedDone && !streamState.receivedError) {
        throw new ApiError(
          "Response stream ended unexpectedly before completing. Please try again.",
          "AI_STREAM_INCOMPLETE",
          502
        );
      }
    } finally {
      reader.releaseLock();
    }
  },
};
