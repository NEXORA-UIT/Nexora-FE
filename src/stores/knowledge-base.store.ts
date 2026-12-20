import { create } from "zustand";
import { ApiError } from "@/apis/client";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { subscribeAuthSessionChange } from "@/utils/auth-session-generation";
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
  aiDisabledMessage: string | null;
  ragHistory: RagHistoryEntry[];
  isHistoryLoading: boolean;
  historyError: string | null;
  activeBoardId: string | null;
  searchQuery: string;
  selectedFilterStatus: DocumentStatus | "ALL";
  errorMessage: string | null;
  accessDenied: boolean;

  setActiveBoard: (boardId: string) => void;
  loadDocuments: (boardId: string) => Promise<void>;
  uploadDocument: (boardId: string, file: File) => Promise<KnowledgeDocument>;
  retryDocument: (documentId: string) => Promise<KnowledgeDocument>;
  deleteDocument: (documentId: string) => Promise<void>;
  queryRAG: (boardId: string, question: string) => Promise<void>;
  cancelRAGQuery: () => void;
  selectHistoryEntry: (entry: RagHistoryEntry) => void;
  loadHistory: (boardId: string) => Promise<void>;
  deleteHistoryEntry: (entryId: string) => Promise<void>;
  clearHistory: () => Promise<void>;
  clearRAGAnswer: () => void;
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
  aiDisabledMessage: null as string | null,
  ragHistory: [] as RagHistoryEntry[],
  isHistoryLoading: false,
  historyError: null as string | null,
  activeBoardId: null as string | null,
  searchQuery: "",
  selectedFilterStatus: "ALL" as DocumentStatus | "ALL",
  errorMessage: null as string | null,
  accessDenied: false,
};

let activePollingTimer: ReturnType<typeof setInterval> | null = null;
let ragAbortController: AbortController | null = null;
let documentsRequestSeq = 0;
let historyRequestSeq = 0;
let ragRequestSeq = 0;

function extractErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError && error.message.trim()) return error.message;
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
  if (activePollingTimer) {
    clearInterval(activePollingTimer);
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
        aiDisabledMessage: null,
        ragHistory: [],
        historyError: null,
        errorMessage: null,
        accessDenied: false,
        retryingIds: [],
        deletingIds: [],
      });
    } else {
      set({ activeBoardId: boardId });
    }
    void get().loadDocuments(boardId);
    void get().loadHistory(boardId);
  },

  loadDocuments: async (boardId: string) => {
    const reqId = ++documentsRequestSeq;
    set({ isLoading: true, errorMessage: null, accessDenied: false, activeBoardId: boardId });
    try {
      const docs = await knowledgeBaseApi.listDocuments(boardId);
      if (reqId !== documentsRequestSeq || get().activeBoardId !== boardId) return;
      set({ documents: docs, isLoading: false, accessDenied: false });
      if (docs.some((d) => d.status === "PENDING" || d.status === "PROCESSING")) {
        get().pollProcessingDocuments();
      }
    } catch (err) {
      if (reqId !== documentsRequestSeq || get().activeBoardId !== boardId) return;
      const denied = err instanceof ApiError && err.status === 403;
      set({
        documents: denied ? [] : get().documents,
        accessDenied: denied,
        errorMessage: extractErrorMessage(err, "Failed to load documents."),
        isLoading: false,
      });
    }
  },

  uploadDocument: async (boardId: string, file: File) => {
    set({ isUploading: true, uploadProgress: 10, errorMessage: null });
    try {
      const newDoc = await knowledgeBaseApi.uploadDocument(boardId, file, (pct) => {
        set({ uploadProgress: pct });
      });
      if (get().activeBoardId === boardId || get().activeBoardId === null) {
        const current = get().documents;
        set({
          activeBoardId: boardId,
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
      } else {
        set({ isUploading: false, uploadProgress: 100 });
      }
      return newDoc;
    } catch (err) {
      set({
        errorMessage: extractErrorMessage(err, "Failed to upload document."),
        isUploading: false,
        uploadProgress: 0,
      });
      throw err;
    }
  },

  retryDocument: async (documentId: string) => {
    const boardId = get().activeBoardId;
    set((state) => ({
      retryingIds: state.retryingIds.includes(documentId)
        ? state.retryingIds
        : [...state.retryingIds, documentId],
      errorMessage: null,
    }));
    try {
      const updated = await knowledgeBaseApi.retryDocument(documentId);
      if (get().activeBoardId === boardId) {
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
      if (get().activeBoardId === boardId) {
        set({ errorMessage: extractErrorMessage(err, "Failed to retry document ingestion.") });
      }
      throw err;
    } finally {
      set((state) => ({
        retryingIds: state.retryingIds.filter((id) => id !== documentId),
      }));
    }
  },

  deleteDocument: async (documentId: string) => {
    const boardId = get().activeBoardId;
    set((state) => ({
      deletingIds: state.deletingIds.includes(documentId)
        ? state.deletingIds
        : [...state.deletingIds, documentId],
      errorMessage: null,
    }));
    try {
      await knowledgeBaseApi.deleteDocument(documentId);
      if (get().activeBoardId === boardId) {
        set((state) => ({
          documents: state.documents.filter((d) => d.id !== documentId),
        }));
      }
    } catch (err) {
      if (get().activeBoardId === boardId) {
        set({ errorMessage: extractErrorMessage(err, "Failed to delete document.") });
      }
      throw err;
    } finally {
      set((state) => ({
        deletingIds: state.deletingIds.filter((id) => id !== documentId),
      }));
    }
  },

  queryRAG: async (boardId: string, question: string) => {
    const trimmed = question.trim();
    if (!trimmed) return;

    abortActiveRag();
    const reqId = ragRequestSeq;
    const controller = new AbortController();
    ragAbortController = controller;

    let streamedText = "";
    let streamedCitations: RAGCitation[] = [];
    let receivedDone = false;

    set({
      isQuerying: true,
      errorMessage: null,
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
            if (reqId !== ragRequestSeq || get().activeBoardId !== boardId) return;
            streamedText += delta;
            set({ ragStreamingText: streamedText });
          },
          onCitation: (citation) => {
            if (reqId !== ragRequestSeq || get().activeBoardId !== boardId) return;
            streamedCitations = [...streamedCitations, citation];
            set({ ragStreamingCitations: streamedCitations });
          },
          onDone: (payload) => {
            if (reqId !== ragRequestSeq || get().activeBoardId !== boardId) return;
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
              isQuerying: false,
            });
            void get().loadHistory(boardId);
          },
          onError: (payload) => {
            if (reqId !== ragRequestSeq || get().activeBoardId !== boardId) return;
            if (payload.code === "AI_SERVICE_DISABLED") {
              set({
                aiDisabledMessage: payload.message,
                isQuerying: false,
                ragStreamingText: "",
                ragStreamingCitations: [],
              });
              return;
            }
            set({
              errorMessage: payload.message,
              isQuerying: false,
              ragStreamingText: "",
              ragStreamingCitations: [],
            });
          },
        },
        { signal: controller.signal }
      );

      if (reqId === ragRequestSeq && !receivedDone && get().isQuerying) {
        set({ isQuerying: false });
      }
    } catch (err) {
      if (isAbortError(err) || reqId !== ragRequestSeq || get().activeBoardId !== boardId) {
        if (reqId === ragRequestSeq) {
          set({ isQuerying: false, ragStreamingText: "", ragStreamingCitations: [] });
        }
        return;
      }
      if (err instanceof ApiError && err.code === "AI_SERVICE_DISABLED") {
        set({
          aiDisabledMessage: err.message,
          isQuerying: false,
          ragStreamingText: "",
          ragStreamingCitations: [],
        });
        return;
      }
      set({
        errorMessage: extractErrorMessage(err, "Failed to query Knowledge Base."),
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
    const reqId = ++historyRequestSeq;
    set({ isHistoryLoading: true, historyError: null });
    try {
      const items = await knowledgeBaseApi.listRagHistory(boardId);
      if (reqId !== historyRequestSeq || get().activeBoardId !== boardId) return;
      set({ ragHistory: items, isHistoryLoading: false, historyError: null });
    } catch (err) {
      if (reqId !== historyRequestSeq || get().activeBoardId !== boardId) return;
      set({
        historyError: extractErrorMessage(err, "Failed to load query history."),
        isHistoryLoading: false,
      });
    }
  },

  deleteHistoryEntry: async (entryId: string) => {
    const boardId = get().activeBoardId;
    if (!boardId) return;
    await knowledgeBaseApi.deleteRagHistoryEntry(boardId, entryId);
    if (get().activeBoardId === boardId) {
      set((state) => ({
        ragHistory: state.ragHistory.filter((entry) => entry.id !== entryId),
      }));
    }
  },

  clearHistory: async () => {
    const boardId = get().activeBoardId;
    if (!boardId) return;
    await knowledgeBaseApi.clearRagHistory(boardId);
    if (get().activeBoardId === boardId) {
      set({ ragHistory: [] });
    }
  },

  clearRAGAnswer: () =>
    set({ ragAnswer: null, ragStreamingText: "", ragStreamingCitations: [] }),

  setSearchQuery: (searchQuery: string) => set({ searchQuery }),

  setStatusFilter: (selectedFilterStatus: DocumentStatus | "ALL") =>
    set({ selectedFilterStatus }),

  pollProcessingDocuments: () => {
    const boardId = get().activeBoardId;
    if (!boardId) return;

    clearPolling();
    activePollingTimer = setInterval(async () => {
      if (get().activeBoardId !== boardId) {
        clearPolling();
        return;
      }
      const hasProcessing = get().documents.some(
        (d) => d.status === "PENDING" || d.status === "PROCESSING"
      );
      if (!hasProcessing) {
        clearPolling();
        return;
      }
      try {
        const refreshed = await knowledgeBaseApi.listDocuments(boardId);
        if (get().activeBoardId === boardId) {
          set({ documents: refreshed });
          if (!refreshed.some((d) => d.status === "PENDING" || d.status === "PROCESSING")) {
            clearPolling();
          }
        }
      } catch {
        clearPolling();
      }
    }, 2000);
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
