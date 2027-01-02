import { create } from "zustand";
import { ApiError } from "@/apis/client";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import {
  captureAuthSession,
  isCurrentAuthSession,
  subscribeAuthSessionChange,
} from "@/utils/auth-session-generation";
import type {
  DocumentStatus,
  KnowledgeDocument,
  RAGAnswer,
  RAGCitation,
  RagHistoryEntry,
} from "@/types/knowledge-base";

export interface KnowledgeBaseState {
  documents: KnowledgeDocument[];
  isLoading: boolean;
  isUploading: boolean;
  uploadProgress: number;
  retryingIds: string[];
  deletingIds: string[];
  ragAnswer: RAGAnswer | null;
  ragStreamingText: string;
  ragStreamingCitations: RAGCitation[];
  isQuerying: boolean;
  ragError: string | null;
  aiDisabledMessage: string | null;
  ragHistory: RagHistoryEntry[];
  isHistoryLoading: boolean;
  historyError: string | null;
  deletingHistoryIds: string[];
  isClearingHistory: boolean;
  activeBoardId: string | null;
  searchQuery: string;
  selectedFilterStatus: DocumentStatus | "ALL";
  errorMessage: string | null;
  pollingError: string | null;
  accessDenied: boolean;

  setActiveBoard: (boardId: string) => void;
  clearActiveBoard: () => void;
  loadDocuments: (boardId: string) => Promise<void>;
  uploadDocument: (boardId: string, file: File, signal?: AbortSignal) => Promise<KnowledgeDocument>;
  retryDocument: (documentId: string) => Promise<KnowledgeDocument>;
  deleteDocument: (documentId: string) => Promise<void>;
  queryRAG: (boardId: string, question: string) => Promise<void>;
  cancelRAGQuery: () => void;
  selectHistoryEntry: (entry: RagHistoryEntry) => void;
  loadHistory: (boardId: string) => Promise<void>;
  deleteHistoryEntry: (entryId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  clearRAGAnswer: () => void;
  clearAiDisabledMessage: () => void;
  setSearchQuery: (query: string) => void;
  setStatusFilter: (status: DocumentStatus | "ALL") => void;
  pollProcessingDocuments: () => void;
  stopPolling: () => void;
  resetStore: () => void;
}

const initialState = {
  documents: [] as KnowledgeDocument[],
  isLoading: false,
  isUploading: false,
  uploadProgress: 0,
  retryingIds: [] as string[],
  deletingIds: [] as string[],
  ragAnswer: null as RAGAnswer | null,
  ragStreamingText: "",
  ragStreamingCitations: [] as RAGCitation[],
  isQuerying: false,
  ragError: null as string | null,
  aiDisabledMessage: null as string | null,
  ragHistory: [] as RagHistoryEntry[],
  isHistoryLoading: false,
  historyError: null as string | null,
  deletingHistoryIds: [] as string[],
  isClearingHistory: false,
  activeBoardId: null as string | null,
  searchQuery: "",
  selectedFilterStatus: "ALL" as DocumentStatus | "ALL",
  errorMessage: null as string | null,
  pollingError: null as string | null,
  accessDenied: false,
};

const POLL_INTERVAL_MS = 2000;
const MAX_POLL_ERRORS = 5;

let activePollingTimer: ReturnType<typeof setTimeout> | null = null;
let pollToken = 0;
let ragAbortController: AbortController | null = null;
let documentsRequestSeq = 0;
let historyRequestSeq = 0;
let ragRequestSeq = 0;

export function formatKbErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) {
    switch (error.code) {
      case "FORBIDDEN":
        return "You do not have permission to access or modify this board's Knowledge Base.";
      case "RESOURCE_ARCHIVED":
        return "This board or workspace is archived. Knowledge Base actions are unavailable.";
      case "WORKSPACE_FROZEN":
        return "This workspace is frozen. Knowledge Base actions are temporarily disabled.";
      case "PROMPT_INJECTION_BLOCKED":
        return "Your question was blocked by the security filter. Please rephrase and try again.";
      case "AI_SERVICE_UNREACHABLE":
        return "AI service is temporarily unreachable. Please try again in a moment.";
      case "NOT_FOUND":
        return "The requested resource could not be found.";
      default:
        break;
    }
    if (error.message.trim()) return error.message;
  }
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}

function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === "AbortError") ||
    (error instanceof Error && error.name === "AbortError")
  );
}

function clearPolling() {
  pollToken += 1;
  if (activePollingTimer) {
    clearTimeout(activePollingTimer);
    activePollingTimer = null;
  }
}

function abortActiveRag() {
  ragRequestSeq += 1;
  if (ragAbortController) {
    ragAbortController.abort();
    ragAbortController = null;
  }
}

export const useKnowledgeBaseStore = create<KnowledgeBaseState>((set, get) => ({
  ...initialState,

  setActiveBoard: (boardId: string) => {
    const changed = get().activeBoardId !== boardId;
    if (changed) {
      clearPolling();
      abortActiveRag();
      documentsRequestSeq += 1;
      historyRequestSeq += 1;
      set({
        activeBoardId: boardId,
        documents: [],
        ragAnswer: null,
        ragStreamingText: "",
        ragStreamingCitations: [],
        isQuerying: false,
        ragError: null,
        aiDisabledMessage: null,
        ragHistory: [],
        historyError: null,
        deletingHistoryIds: [],
        isClearingHistory: false,
        errorMessage: null,
        pollingError: null,
        accessDenied: false,
        retryingIds: [],
        deletingIds: [],
        isUploading: false,
        uploadProgress: 0,
      });
    } else {
      set({ activeBoardId: boardId });
    }
    void get().loadDocuments(boardId);
    void get().loadHistory(boardId);
  },

  clearActiveBoard: () => {
    clearPolling();
    abortActiveRag();
    documentsRequestSeq += 1;
    historyRequestSeq += 1;
    set({ ...initialState });
  },

  loadDocuments: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++documentsRequestSeq;
    set({ isLoading: true, errorMessage: null, pollingError: null, accessDenied: false, activeBoardId: boardId });
    try {
      const rawDocs = await knowledgeBaseApi.listDocuments(boardId);
      const docs = Array.isArray(rawDocs) ? rawDocs : [];
      if (
        !isCurrentAuthSession(session) ||
        reqId !== documentsRequestSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set({ documents: docs, isLoading: false, accessDenied: false });
      if (docs.some((d) => d.status === "PENDING" || d.status === "PROCESSING")) {
        get().pollProcessingDocuments();
      }
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== documentsRequestSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      const denied =
        err instanceof ApiError && (err.status === 403 || err.code === "RESOURCE_ARCHIVED");
      set({
        documents: denied ? [] : get().documents,
        accessDenied: denied,
        errorMessage: formatKbErrorMessage(err, "Failed to load documents."),
        isLoading: false,
      });
    }
  },

  uploadDocument: async (boardId: string, file: File, signal?: AbortSignal) => {
    const session = captureAuthSession();
    const isStillActive = () => isCurrentAuthSession(session) && get().activeBoardId === boardId;

    set({ isUploading: true, uploadProgress: 10, errorMessage: null });
    try {
      const newDoc = await knowledgeBaseApi.uploadDocument(boardId, file, (pct) => {
        if (isStillActive()) {
          set({ uploadProgress: pct });
        }
      }, signal);
      if (isStillActive()) {
        documentsRequestSeq += 1;
        const current = get().documents;
        set({
          documents: [newDoc, ...current.filter((d) => d.id !== newDoc.id)],
          isUploading: false,
          uploadProgress: 100,
          errorMessage:
            newDoc.status === "FAILED"
              ? newDoc.errorMessage || "Document ingestion failed."
              : null,
        });
        if (newDoc.status === "PENDING" || newDoc.status === "PROCESSING") {
          get().pollProcessingDocuments();
        }
      }
      return newDoc;
    } catch (err) {
      if (isStillActive()) {
        set({
          errorMessage: signal?.aborted ? null : formatKbErrorMessage(err, "Failed to upload document."),
          isUploading: false,
          uploadProgress: 0,
        });
      }
      throw err;
    }
  },

  retryDocument: async (documentId: string) => {
    const session = captureAuthSession();
    const boardId = get().activeBoardId;
    const isStillActive = () =>
      Boolean(boardId) && isCurrentAuthSession(session) && get().activeBoardId === boardId;

    set((state) => ({
      retryingIds: state.retryingIds.includes(documentId)
        ? state.retryingIds
        : [...state.retryingIds, documentId],
      errorMessage: null,
    }));
    try {
      const updated = await knowledgeBaseApi.retryDocument(documentId);
      if (isStillActive()) {
        documentsRequestSeq += 1;
        set((state) => ({
          documents: state.documents.map((doc) => (doc.id === documentId ? updated : doc)),
          errorMessage:
            updated.status === "FAILED"
              ? updated.errorMessage || "Document ingestion failed."
              : null,
        }));
        if (updated.status === "PENDING" || updated.status === "PROCESSING") {
          get().pollProcessingDocuments();
        }
      }
      return updated;
    } catch (err) {
      if (isStillActive()) {
        set({ errorMessage: formatKbErrorMessage(err, "Failed to retry document ingestion.") });
      }
      throw err;
    } finally {
      if (isStillActive()) {
        set((state) => ({
          retryingIds: state.retryingIds.filter((id) => id !== documentId),
        }));
      }
    }
  },

  deleteDocument: async (documentId: string) => {
    const session = captureAuthSession();
    const boardId = get().activeBoardId;
    const isStillActive = () =>
      Boolean(boardId) && isCurrentAuthSession(session) && get().activeBoardId === boardId;

    set((state) => ({
      deletingIds: state.deletingIds.includes(documentId)
        ? state.deletingIds
        : [...state.deletingIds, documentId],
      errorMessage: null,
    }));
    try {
      await knowledgeBaseApi.deleteDocument(documentId);
      if (isStillActive()) {
        documentsRequestSeq += 1;
        set((state) => ({
          documents: state.documents.filter((d) => d.id !== documentId),
        }));
      }
    } catch (err) {
      if (isStillActive()) {
        set({ errorMessage: formatKbErrorMessage(err, "Failed to delete document.") });
      }
      throw err;
    } finally {
      if (isStillActive()) {
        set((state) => ({
          deletingIds: state.deletingIds.filter((id) => id !== documentId),
        }));
      }
    }
  },

  queryRAG: async (boardId: string, question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    const session = captureAuthSession();
    abortActiveRag();
    const reqId = ragRequestSeq;
    const controller = new AbortController();
    ragAbortController = controller;

    const isCurrentQuery = () =>
      isCurrentAuthSession(session) &&
      reqId === ragRequestSeq &&
      get().activeBoardId === boardId;

    let streamedText = "";
    let streamedCitations: RAGCitation[] = [];
    let receivedDone = false;
    let receivedError = false;

    set({
      isQuerying: true,
      ragError: null,
      aiDisabledMessage: null,
      ragAnswer: null,
      ragStreamingText: "",
      ragStreamingCitations: [],
    });

    try {
      await knowledgeBaseApi.streamRagQuery(
        boardId,
        { question: trimmed },
        {
          onDelta: (delta) => {
            if (!isCurrentQuery()) return;
            streamedText += delta;
            set({ ragStreamingText: streamedText });
          },
          onCitation: (citation) => {
            if (!isCurrentQuery()) return;
            streamedCitations = [...streamedCitations, citation];
            set({ ragStreamingCitations: streamedCitations });
          },
          onDone: (payload) => {
            if (!isCurrentQuery()) return;
            receivedDone = true;
            set({
              ragAnswer: {
                question: trimmed,
                boardId,
                answer: streamedText,
                refused: payload.refused,
                citations: payload.citations.length > 0 ? payload.citations : streamedCitations,
                historyEntryId: payload.historyEntryId || undefined,
              },
              ragStreamingText: "",
              ragStreamingCitations: [],
              ragError: null,
              isQuerying: false,
            });
            void get().loadHistory(boardId);
          },
          onError: (payload) => {
            if (!isCurrentQuery()) return;
            receivedError = true;
            if (payload.code === "AI_SERVICE_DISABLED") {
              set({
                aiDisabledMessage: payload.message,
                ragError: null,
                isQuerying: false,
                ragStreamingText: "",
                ragStreamingCitations: [],
              });
              return;
            }
            set({
              ragError: formatKbErrorMessage(
                new ApiError(payload.message, payload.code, 502),
                payload.message
              ),
              isQuerying: false,
              ragStreamingText: "",
              ragStreamingCitations: [],
            });
          },
        },
        { signal: controller.signal }
      );

      if (isCurrentQuery() && !receivedDone && !receivedError) {
        set({
          ragError: "Response stream ended unexpectedly before completing. Please try again.",
          isQuerying: false,
          ragStreamingText: "",
          ragStreamingCitations: [],
        });
      }
    } catch (err) {
      if (isAbortError(err) || !isCurrentQuery()) {
        if (isCurrentAuthSession(session) && reqId === ragRequestSeq) {
          set({ isQuerying: false, ragStreamingText: "", ragStreamingCitations: [] });
        }
        return;
      }
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set({
          aiDisabledMessage: err.message,
          ragError: null,
          isQuerying: false,
          ragStreamingText: "",
          ragStreamingCitations: [],
        });
        return;
      }
      set({
        ragError: formatKbErrorMessage(err, "Failed to query Knowledge Base."),
        isQuerying: false,
        ragStreamingText: "",
        ragStreamingCitations: [],
      });
    } finally {
      if (ragAbortController === controller) {
        ragAbortController = null;
      }
    }
  },

  cancelRAGQuery: () => {
    abortActiveRag();
    set({ isQuerying: false, ragStreamingText: "", ragStreamingCitations: [] });
  },

  selectHistoryEntry: (entry: RagHistoryEntry) => {
    abortActiveRag();
    set({
      isQuerying: false,
      ragError: null,
      ragStreamingText: "",
      ragStreamingCitations: [],
      ragAnswer: {
        question: entry.question,
        boardId: entry.boardId,
        answer: entry.answer,
        refused: entry.refused,
        citations: entry.citations,
        historyEntryId: entry.id,
      },
    });
  },

  loadHistory: async (boardId: string) => {
    const session = captureAuthSession();
    const reqId = ++historyRequestSeq;
    set({ isHistoryLoading: true, historyError: null });
    try {
      const items = await knowledgeBaseApi.listRagHistory(boardId);
      if (
        !isCurrentAuthSession(session) ||
        reqId !== historyRequestSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set({ ragHistory: items, isHistoryLoading: false, historyError: null });
    } catch (err) {
      if (
        !isCurrentAuthSession(session) ||
        reqId !== historyRequestSeq ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      set({
        historyError: formatKbErrorMessage(err, "Failed to load query history."),
        isHistoryLoading: false,
      });
    }
  },

  deleteHistoryEntry: async (entryId: string) => {
    const session = captureAuthSession();
    const boardId = get().activeBoardId;
    if (!boardId) return;
    if (get().deletingHistoryIds.includes(entryId)) return;

    const isStillActive = () =>
      isCurrentAuthSession(session) && get().activeBoardId === boardId;

    set((state) => ({ deletingHistoryIds: [...state.deletingHistoryIds, entryId] }));
    try {
      await knowledgeBaseApi.deleteRagHistoryEntry(boardId, entryId);
      if (isStillActive()) {
        historyRequestSeq += 1;
        set((state) => ({
          ragHistory: state.ragHistory.filter((entry) => entry.id !== entryId),
        }));
      }
    } finally {
      if (isStillActive()) {
        set((state) => ({
          deletingHistoryIds: state.deletingHistoryIds.filter((id) => id !== entryId),
        }));
      }
    }
  },

  clearHistory: async () => {
    const session = captureAuthSession();
    const boardId = get().activeBoardId;
    if (!boardId || get().isClearingHistory) return;

    const isStillActive = () =>
      isCurrentAuthSession(session) && get().activeBoardId === boardId;

    set({ isClearingHistory: true });
    try {
      await knowledgeBaseApi.clearRagHistory(boardId);
      if (isStillActive()) {
        historyRequestSeq += 1;
        set({ ragHistory: [] });
      }
    } finally {
      if (isStillActive()) {
        set({ isClearingHistory: false });
      }
    }
  },

  clearRAGAnswer: () =>
    set({
      ragAnswer: null,
      ragError: null,
      ragStreamingText: "",
      ragStreamingCitations: [],
    }),

  clearAiDisabledMessage: () => set({ aiDisabledMessage: null }),

  setSearchQuery: (searchQuery: string) => set({ searchQuery }),

  setStatusFilter: (selectedFilterStatus: DocumentStatus | "ALL") =>
    set({ selectedFilterStatus }),

  pollProcessingDocuments: () => {
    const boardId = get().activeBoardId;
    if (!boardId) return;

    const session = captureAuthSession();
    clearPolling();
    const token = pollToken;
    let consecutiveErrors = 0;
    set({ pollingError: null });

    const scheduleNext = (delayMs = POLL_INTERVAL_MS) => {
      if (
        token !== pollToken ||
        !isCurrentAuthSession(session) ||
        get().activeBoardId !== boardId
      ) {
        return;
      }
      const hasProcessing = get().documents.some(
        (d) => d.status === "PENDING" || d.status === "PROCESSING"
      );
      if (!hasProcessing) {
        clearPolling();
        return;
      }
      activePollingTimer = setTimeout(() => {
        void (async () => {
          if (
            token !== pollToken ||
            !isCurrentAuthSession(session) ||
            get().activeBoardId !== boardId
          ) {
            return;
          }
          const reqId = documentsRequestSeq;
          try {
            const refreshed = await knowledgeBaseApi.listDocuments(boardId);
            if (
              token !== pollToken ||
              !isCurrentAuthSession(session) ||
              get().activeBoardId !== boardId
            ) {
              return;
            }
            if (reqId !== documentsRequestSeq) {
              scheduleNext();
              return;
            }
            consecutiveErrors = 0;
            set({ documents: refreshed, pollingError: null });
            if (refreshed.some((d) => d.status === "PENDING" || d.status === "PROCESSING")) {
              scheduleNext();
            } else {
              clearPolling();
            }
          } catch (err) {
            if (
              token !== pollToken ||
              !isCurrentAuthSession(session) ||
              get().activeBoardId !== boardId
            ) {
              return;
            }
            if (reqId !== documentsRequestSeq) {
              scheduleNext();
              return;
            }
            const denied =
              err instanceof ApiError && (err.status === 403 || err.code === "RESOURCE_ARCHIVED");
            if (denied) {
              clearPolling();
              set({
                documents: [],
                accessDenied: true,
                errorMessage: formatKbErrorMessage(err, "Failed to load documents."),
                pollingError: null,
              });
              return;
            }
            consecutiveErrors += 1;
            if (consecutiveErrors >= MAX_POLL_ERRORS) {
              clearPolling();
              set({
                pollingError:
                  "Could not refresh document status automatically. Please refresh to check progress.",
              });
              return;
            }
            scheduleNext(POLL_INTERVAL_MS * Math.min(consecutiveErrors, 4));
          }
        })();
      }, delayMs);
    };

    scheduleNext();
  },

  stopPolling: () => {
    clearPolling();
  },

  resetStore: () => {
    clearPolling();
    abortActiveRag();
    documentsRequestSeq += 1;
    historyRequestSeq += 1;
    set({ ...initialState });
  },
}));

subscribeAuthSessionChange(() => {
  useKnowledgeBaseStore.getState().resetStore();
});
