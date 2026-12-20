export type DocumentStatus = "PENDING" | "PROCESSING" | "READY" | "FAILED";

export interface KnowledgeDocument {
  id: string;
  boardId: string;
  fileName: string;
  fileExtension: string;
  mimeType?: string;
  fileSize: number;
  checksum?: string;
  status: DocumentStatus;
  processingGeneration?: string | null;
  chunkCount?: number;
  uploadedBy?: string;
  uploaderName?: string | null;
  createdAt: string;
  updatedAt: string;
  errorMessage?: string | null;
}

export interface RAGCitation {
  chunkId: string;
  documentId: string;
  fileName: string;
  pageNumber?: number | null;
  startOffset?: number | null;
  endOffset?: number | null;
  snippet: string | null;
  score?: number;
}

export interface RAGAnswer {
  question: string;
  boardId: string;
  answer: string;
  refused: boolean;
  citations: RAGCitation[];
  historyEntryId?: string;
}

export interface RagHistoryEntry {
  id: string;
  boardId: string;
  question: string;
  answer: string;
  refused: boolean;
  citations: RAGCitation[];
  createdAt: string;
}

export interface RagQueryPayload {
  question: string;
  topK?: number;
  candidateK?: number;
}

export interface RagStreamDonePayload {
  refused: boolean;
  historyEntryId: string;
  citations: RAGCitation[];
}

export interface RagStreamErrorPayload {
  code: string;
  message: string;
}

export interface RagStreamCallbacks {
  onDelta?: (delta: string) => void;
  onCitation?: (citation: RAGCitation) => void;
  onDone?: (payload: RagStreamDonePayload) => void;
  onError?: (payload: RagStreamErrorPayload) => void;
}

export interface DownloadedKnowledgeDocument {
  blob: Blob;
  fileName: string;
  mimeType: string;
}

export interface AiAssistantSeedContext {
  boardId: string;
  question: string;
  citations: RAGCitation[];
}

export interface KnowledgeBaseArticle {
  id: string;
  title: string;
  category: string;
  summary: string;
  content: string;
  updatedAt: string;
  readMinutes: number;
}
