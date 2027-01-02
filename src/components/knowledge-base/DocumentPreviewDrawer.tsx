import * as React from "react";
import { useNavigate } from "react-router-dom";
import {
  AlertCircle,
  Clock,
  Download,
  FileText,
  Loader2,
  RefreshCw,
  Sparkles,
  Trash2,
  X,
} from "lucide-react";
import { ApiError } from "@/apis/client";
import { getUserFacingApiError } from "@/utils/api-error-message";
import { knowledgeBaseApi } from "@/apis/knowledge-base.api";
import { wikiApi } from "@/apis/wiki.api";
import { ROUTES } from "@/constants/routes";
import { Button } from "@/components/ui/button";
import {
  DialogContent,
  DialogDescription,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import type { KnowledgeDocument } from "@/types/knowledge-base";
import { DocumentStatusBadge } from "./DocumentStatusBadge";

export const MAX_TEXT_PREVIEW_BYTES = 200 * 1024;

export interface DocumentPreviewDrawerProps {
  document: KnowledgeDocument | null;
  workspaceId?: string;
  initialPage?: number | null;
  canManage: boolean;
  isRetrying?: boolean;
  onClose: () => void;
  onDownload: (doc: KnowledgeDocument) => void;
  onRetry?: (doc: KnowledgeDocument) => void;
  onDelete?: (doc: KnowledgeDocument) => void;
  onConvertToWikiPage?: (doc: KnowledgeDocument) => Promise<{ jobId: string; status: string }>;
  onOpenConvertedPage?: (pageId: string) => void;
}

function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

async function readBlobTextSlice(blob: Blob, maxBytes: number): Promise<string> {
  const sliced = blob.size > maxBytes ? blob.slice(0, maxBytes) : blob;
  if (typeof sliced.arrayBuffer === "function") {
    const buffer = await sliced.arrayBuffer();
    return new TextDecoder("utf-8").decode(buffer, { stream: true });
  }
  if (typeof sliced.text === "function") {
    return sliced.text();
  }
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === "string" ? reader.result : "");
    reader.onerror = () => reject(reader.error ?? new Error("Failed to read file preview."));
    reader.readAsText(sliced);
  });
}

export const DocumentPreviewDrawer: React.FC<DocumentPreviewDrawerProps> = ({
  document,
  workspaceId,
  initialPage = null,
  canManage,
  isRetrying = false,
  onClose,
  onDownload,
  onRetry,
  onDelete,
  onConvertToWikiPage,
  onOpenConvertedPage,
}) => {
  const navigate = useNavigate();
  const [isLoading, setIsLoading] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [blobUrl, setBlobUrl] = React.useState<string | null>(null);
  const [textContent, setTextContent] = React.useState<string | null>(null);
  const [isTruncated, setIsTruncated] = React.useState(false);
  const [convertState, setConvertState] = React.useState<{
    status: "idle" | "queued" | "running" | "completed" | "failed";
    progress: number;
    error: string | null;
  }>({ status: "idle", progress: 0, error: null });
  const pollTimerRef = React.useRef<number | null>(null);
  const activeDocIdRef = React.useRef<string | null>(null);
  const pollInFlightRef = React.useRef(false);
  const pollAttemptsRef = React.useRef(0);

  const docId = document?.id ?? null;
  const docFileName = document?.fileName ?? null;
  const ext = document?.fileExtension.toLowerCase() ?? "";
  const isPdf = ext === "pdf";
  const isText = ext === "txt" || ext === "md";
  const isDocx = ext === "docx";
  const canConvert = Boolean(canManage && document?.status === "READY" && onConvertToWikiPage && (isPdf || isDocx));

  React.useEffect(() => {
    activeDocIdRef.current = docId;
    setConvertState({ status: "idle", progress: 0, error: null });
    pollInFlightRef.current = false;
    pollAttemptsRef.current = 0;
    return () => {
      activeDocIdRef.current = null;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
        pollTimerRef.current = null;
      }
    };
  }, [docId]);

  const handleConvert = async () => {
    if (!document || !onConvertToWikiPage || convertState.status === "queued" || convertState.status === "running") {
      return;
    }
    if (!workspaceId) {
      setConvertState({ status: "failed", progress: 0, error: "Workspace is unavailable." });
      return;
    }
    if (document.status !== "READY" || (!isPdf && !isDocx)) return;
    const startedDocId = document.id;
    setConvertState({ status: "queued", progress: 10, error: null });
    try {
      const ref = await onConvertToWikiPage(document);
      if (activeDocIdRef.current !== startedDocId) return;
      const jobId = ref.jobId;
      if (pollTimerRef.current !== null) {
        window.clearInterval(pollTimerRef.current);
      }
      pollTimerRef.current = window.setInterval(() => {
        if (pollInFlightRef.current) return;
        pollInFlightRef.current = true;
        pollAttemptsRef.current += 1;
        if (activeDocIdRef.current !== startedDocId) {
          pollInFlightRef.current = false;
          if (pollTimerRef.current !== null) {
            window.clearInterval(pollTimerRef.current);
            pollTimerRef.current = null;
          }
          return;
        }
        void wikiApi
          .getJob(workspaceId, jobId)
          .then((job) => {
            if (activeDocIdRef.current !== startedDocId) return;
            if (job.status === "COMPLETED") {
              if (pollTimerRef.current !== null) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              setConvertState({ status: "completed", progress: 100, error: null });
              const pageId = job.resultJson?.pageId;
              if (pageId) {
                onClose();
                onOpenConvertedPage?.(pageId);
              }
            } else if (job.status === "FAILED" || job.status === "CANCELLED") {
              if (pollTimerRef.current !== null) {
                window.clearInterval(pollTimerRef.current);
                pollTimerRef.current = null;
              }
              setConvertState({
                status: "failed",
                progress: job.progress,
                error: job.error || "Conversion failed. Please retry.",
              });
            } else {
              setConvertState({
                status: job.status === "RUNNING" ? "running" : "queued",
                progress: Math.max(15, job.progress),
                error: null,
              });
            }
          })
          .catch((err: unknown) => {
            if (activeDocIdRef.current !== startedDocId) return;
            const isTerminalHttpError =
              err instanceof ApiError && [400, 401, 403, 404].includes(err.status);
            if (isTerminalHttpError || pollAttemptsRef.current >= 15) {
              if (pollTimerRef.current !== null) window.clearInterval(pollTimerRef.current);
              pollTimerRef.current = null;
              setConvertState({
                status: "failed",
                progress: 0,
                error: getUserFacingApiError(err, "Conversion status is unavailable. Please retry."),
              });
            }
          })
          .finally(() => {
            pollInFlightRef.current = false;
          });
      }, 2000);
    } catch (err) {
      setConvertState({
        status: "failed",
        progress: 0,
        error: getUserFacingApiError(err, "Could not start conversion."),
      });
    }
  };

  React.useEffect(() => {
    if (!docId || !docFileName) {
      setBlobUrl(null);
      setTextContent(null);
      setIsTruncated(false);
      setError(null);
      setIsLoading(false);
      return;
    }

    if (isDocx || (!isPdf && !isText)) {
      setBlobUrl(null);
      setTextContent(null);
      setIsTruncated(false);
      setError(null);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let activeObjectUrl: string | null = null;

    setIsLoading(true);
    setError(null);
    setBlobUrl(null);
    setTextContent(null);
    setIsTruncated(false);

    void (async () => {
      try {
        const result = await knowledgeBaseApi.downloadDocument(docId, docFileName);
        if (cancelled) return;

        if (isPdf) {
          const normalizedMime = (result.mimeType || "").toLowerCase();
          if (!normalizedMime.startsWith("application/pdf")) {
            setError("Unable to render inline PDF preview for this content type. Please download the file.");
            return;
          }
          const safePdfBlob = new Blob([result.blob], { type: "application/pdf" });
          activeObjectUrl = URL.createObjectURL(safePdfBlob);
          setBlobUrl(activeObjectUrl);
        } else if (isText) {
          const truncated = result.blob.size > MAX_TEXT_PREVIEW_BYTES;
          const content = await readBlobTextSlice(result.blob, MAX_TEXT_PREVIEW_BYTES);
          if (cancelled) return;
          setTextContent(content);
          setIsTruncated(truncated);
        }
      } catch (err) {
        if (cancelled) return;
        const message =
          err instanceof ApiError && err.message.trim()
            ? err.message
            : err instanceof Error && err.message.trim()
              ? err.message
              : "Failed to load document preview.";
        setError(message);
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
      if (activeObjectUrl) {
        URL.revokeObjectURL(activeObjectUrl);
      }
    };
  }, [docId, docFileName, isDocx, isPdf, isText]);

  const pdfSrc =
    blobUrl && initialPage && initialPage > 0 ? `${blobUrl}#page=${initialPage}` : blobUrl;

  return (
    <DialogRoot open={Boolean(document)} onOpenChange={(open) => !open && onClose()}>
      {document && (
        <DialogContent
          size="drawer"
          aria-label={`Document preview: ${document.fileName}`}
          className="border-l border-neutral-200 bg-white"
        >
          {/* Header */}
          <header className="flex shrink-0 items-start justify-between gap-3 border-b border-neutral-200 px-5 py-4">
            <div className="min-w-0 flex-1 space-y-1">
              <div className="flex items-center gap-2">
                <FileText className="h-4 w-4 shrink-0 text-primary-600" />
                <DialogTitle
                  className="truncate text-sm font-bold text-neutral-900"
                  title={document.fileName}
                >
                  {document.fileName}
                </DialogTitle>
              </div>
              <DialogDescription className="sr-only">
                Preview and actions for {document.fileName}
              </DialogDescription>
              <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
                <DocumentStatusBadge status={document.status} />
                <span>{document.fileExtension.toUpperCase()}</span>
                <span>•</span>
                <span>{formatBytes(document.fileSize)}</span>
                <span>•</span>
                {document.status === "READY" && <span>{document.chunkCount ?? 0} chunks</span>}
                {initialPage && initialPage > 0 && isPdf && (
                  <>
                    <span>•</span>
                    <span className="font-medium text-primary-700">Page {initialPage}</span>
                  </>
                )}
                <span>•</span>
                <span>{document.uploaderName?.trim() || "Team member"}</span>
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Close preview"
              className="rounded-lg p-1.5 text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <X className="h-5 w-5" />
            </button>
          </header>

          {/* Actions Bar */}
          <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-neutral-100 bg-neutral-50/70 px-5 py-2.5">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onClose();
                const params = new URLSearchParams();
                if (document.boardId) params.set("boardId", document.boardId);
                navigate(`${ROUTES.AI_ASSISTANT}?${params.toString()}`, {
                  state: {seedContext:{
                    boardId:document.boardId,
                    question:`Summarize "${document.fileName}" and cite the source.`,
                    citations:[{documentId:document.id,fileName:document.fileName}]
                  }}
                });
              }}
              className="h-8 gap-1.5 bg-primary-600 text-xs text-white hover:bg-primary-700"
            >
              <Sparkles className="h-3.5 w-3.5" />
              Ask AI about this doc
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => onDownload(document)}
              className="h-8 gap-1.5 bg-white text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              Download
            </Button>
            {canManage && document.status === "FAILED" && onRetry && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={isRetrying}
                onClick={() => onRetry(document)}
                className="h-8 gap-1.5 border-amber-300 bg-amber-50 text-xs text-amber-800 hover:bg-amber-100"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${isRetrying ? "animate-spin" : ""}`} />
                {isRetrying ? "Retrying..." : "Retry"}
              </Button>
            )}
            {canManage && onDelete && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onDelete(document)}
                className="ml-auto h-8 gap-1.5 border-rose-200 bg-white text-xs text-rose-600 hover:bg-rose-50"
              >
                <Trash2 className="h-3.5 w-3.5" />
                Delete
              </Button>
            )}
          </div>

          {/* Status banner for FAILED / PENDING / PROCESSING */}
          {document.status === "FAILED" && (
            <div
              role="alert"
              className="mx-5 mt-4 flex shrink-0 items-start gap-2.5 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800"
            >
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div className="space-y-1">
                <p className="font-semibold text-rose-900">Document ingestion failed</p>
                <p className="leading-relaxed text-rose-700">
                  {document.errorMessage ||
                    "Indexing encountered an error. You can still inspect or download the original file."}
                </p>
              </div>
            </div>
          )}

          {(document.status === "PENDING" || document.status === "PROCESSING") && (
            <div className="mx-5 mt-4 flex shrink-0 items-start gap-2.5 rounded-xl border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">
              <Clock className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
              <div className="space-y-0.5">
                <p className="font-semibold text-amber-900">
                  Document is currently {document.status.toLowerCase()}
                </p>
                <p className="text-amber-700">
                  Vector indexing is in progress. You can still view or download the original file
                  below.
                </p>
              </div>
            </div>
          )}

          {/* Body (Split view for PDF/DOCX when conversion is available) */}
          <div className="min-h-0 flex-1 overflow-y-auto p-5">
            <div
              className={
                canConvert && (isPdf || isDocx)
                  ? "grid grid-cols-1 gap-5 lg:grid-cols-12"
                  : "space-y-4"
              }
            >
              <div className={canConvert && (isPdf || isDocx) ? "lg:col-span-8" : ""}>
                {isLoading && (
                  <div className="flex h-64 flex-col items-center justify-center gap-2 text-sm text-neutral-500">
                    <Loader2 className="h-6 w-6 animate-spin text-primary-600" />
                    <span>Loading document preview...</span>
                  </div>
                )}

                {!isLoading && error && (
                  <div
                    role="alert"
                    className="flex flex-col items-center justify-center gap-3 rounded-xl border border-rose-200 bg-rose-50/70 p-8 text-center"
                  >
                    <AlertCircle className="h-8 w-8 text-rose-500" />
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-rose-900">Unable to load preview</p>
                      <p className="text-xs text-rose-700">{error}</p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => onDownload(document)}
                      className="bg-white"
                    >
                      <Download className="mr-1.5 h-3.5 w-3.5" />
                      Download file
                    </Button>
                  </div>
                )}

                {!isLoading && !error && isPdf && pdfSrc && (
                  <iframe
                    key={pdfSrc}
                    title={`Preview of ${document.fileName}`}
                    src={pdfSrc}
                    className="h-[calc(100dvh-240px)] min-h-[280px] w-full rounded-xl border border-neutral-200 bg-neutral-50"
                  />
                )}

                {!isLoading && !error && isText && textContent !== null && (
                  <div className="space-y-3">
                    {isTruncated && (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800">
                        <span>Preview truncated at 200 KB to keep the browser responsive.</span>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => onDownload(document)}
                          className="h-7 border-amber-300 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100"
                        >
                          Download full file
                        </Button>
                      </div>
                    )}
                    <pre className="whitespace-pre-wrap break-words rounded-xl border border-neutral-200 bg-neutral-50 p-4 font-mono text-xs leading-relaxed text-neutral-800">
                      {textContent}
                    </pre>
                  </div>
                )}

                {!isLoading && !error && (isDocx || (!isPdf && !isText)) && (
                  <div className="flex flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-neutral-300 bg-neutral-50/70 p-8 text-center">
                    <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-neutral-200 bg-white text-primary-600 shadow-xs">
                      <FileText className="h-6 w-6" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-semibold text-neutral-900">
                        {isDocx
                          ? "Inline preview is not available for DOCX files"
                          : "Inline preview is not available for this file type"}
                      </p>
                      <p className="text-xs text-neutral-500">
                        {document.fileName} • {formatBytes(document.fileSize)} •{" "}
                        {document.chunkCount ?? 0} indexed chunks
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => onDownload(document)}
                      className="gap-1.5"
                    >
                      <Download className="h-3.5 w-3.5" />
                      Download {document.fileExtension.toUpperCase()}
                    </Button>
                  </div>
                )}
              </div>

              {canConvert && (
                <aside
                  className={
                    isPdf || isDocx
                      ? "space-y-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4 lg:col-span-4"
                      : "flex flex-wrap items-center justify-between gap-3 rounded-xl border border-neutral-200 bg-neutral-50/60 p-4"
                  }
                >
                  <div className="space-y-1">
                    <h4 className="text-xs font-bold text-neutral-900">Living Wiki Conversion</h4>
                    <p className="text-[11px] leading-relaxed text-neutral-500">
                      Turn {document.fileName} ({document.chunkCount ?? 0} indexed chunks) into an
                      editable Wiki page with version history and citations.
                    </p>
                  </div>

                  {(convertState.status === "queued" || convertState.status === "running") && (
                    <div className="w-full space-y-1">
                      <div className="flex items-center justify-between text-[11px] font-medium text-sky-700">
                        <span>
                          {convertState.status === "running"
                            ? "Converting to Wiki page…"
                            : "Queued for conversion…"}
                        </span>
                        <span className="tabular-nums">{convertState.progress}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-neutral-200">
                        <div
                          className="h-full rounded-full bg-primary-600 transition-all"
                          style={{ width: `${convertState.progress}%` }}
                        />
                      </div>
                    </div>
                  )}

                  {convertState.error && (
                    <p role="alert" className="text-xs font-medium text-error-600">
                      {convertState.error}
                    </p>
                  )}

                  <Button
                    type="button"
                    size="sm"
                    disabled={
                      convertState.status === "queued" || convertState.status === "running"
                    }
                    onClick={() => void handleConvert()}
                    className="h-8 gap-1.5 rounded-lg bg-primary-600 text-xs font-semibold text-white hover:bg-primary-700"
                  >
                    {convertState.status === "queued" || convertState.status === "running" ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                    )}
                    <span>Convert to editable Wiki Page</span>
                  </Button>
                </aside>
              )}
            </div>
          </div>
        </DialogContent>
      )}
    </DialogRoot>
  );
};
