import * as React from "react";
import { AlertCircle, RefreshCw, UploadCloud } from "lucide-react";
import { ApiError } from "@/apis/client";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import type { KnowledgeDocument } from "@/types/knowledge-base";
import { DocumentDropzone } from "./DocumentDropzone";

export interface DocumentUploadModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onUpload: (file: File) => Promise<KnowledgeDocument>;
  onRetry?: (doc: KnowledgeDocument) => Promise<KnowledgeDocument>;
  onCancelUpload?: () => void;
  onOpenExistingDocument?: (documentId: string) => void;
  isUploading: boolean;
  retryingIds?: string[];
  isRetrying?: boolean;
  uploadProgress: number;
}

export const DocumentUploadModal: React.FC<DocumentUploadModalProps> = ({
  open,
  onOpenChange,
  onUpload,
  onRetry,
  onCancelUpload,
  onOpenExistingDocument,
  isUploading,
  retryingIds,
  isRetrying = false,
  uploadProgress,
}) => {
  const [failedDoc, setFailedDoc] = React.useState<KnowledgeDocument | null>(null);
  const [uploadError, setUploadError] = React.useState<string | null>(null);
  const [duplicateDocId, setDuplicateDocId] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) {
      setFailedDoc(null);
      setUploadError(null);
      setDuplicateDocId(null);
    }
  }, [open]);

  const isRetryingFailedDoc =
    isRetrying || (failedDoc && retryingIds ? retryingIds.includes(failedDoc.id) : false);
  const busy = isUploading || isRetryingFailedDoc;

  const handleUpload = async (file: File) => {
    setFailedDoc(null);
    setUploadError(null);
    setDuplicateDocId(null);
    try {
      const result = await onUpload(file);
      if (result.status === "FAILED") {
        setFailedDoc(result);
        return;
      }
      onOpenChange(false);
    } catch (err) {
      if ((err instanceof ApiError && err.code === "ERR_CANCELED") || (err instanceof Error && err.name === "AbortError")) return;
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.code === "DOCUMENT_DUPLICATE")
      ) {
        const rawDetails = Array.isArray(err.details) ? err.details[0] : err.details;
        const detailsRecord =
          rawDetails && typeof rawDetails === "object"
            ? (rawDetails as { existingDocumentId?: unknown })
            : null;
        const existingId =
          typeof detailsRecord?.existingDocumentId === "string"
            ? detailsRecord.existingDocumentId
            : null;
        setDuplicateDocId(existingId);
        setUploadError(
          err.message?.trim() || "This document has already been uploaded to this board."
        );
        return;
      }
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Failed to upload document. Please try again.";
      setUploadError(message);
    }
  };

  const handleRetry = async () => {
    if (!failedDoc || !onRetry) return;
    setUploadError(null);
    try {
      const updated = await onRetry(failedDoc);
      if (updated.status === "FAILED") {
        setFailedDoc(updated);
        return;
      }
      setFailedDoc(null);
      onOpenChange(false);
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim()
          ? err.message
          : "Failed to retry document ingestion.";
      setUploadError(message);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <DialogContent size="md" aria-labelledby="upload-doc-modal-title">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50 text-primary-600">
              <UploadCloud className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle
                id="upload-doc-modal-title"
                className="text-base font-bold text-neutral-900"
              >
                Upload Knowledge Document
              </DialogTitle>
              <DialogDescription className="text-xs text-neutral-500">
                Supported formats: PDF, DOCX, or TXT up to 15 MB.
              </DialogDescription>
            </div>
          </div>
        </DialogHeader>

        <DialogBody className="space-y-4">
          {failedDoc && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 bg-rose-50/90 p-3.5 text-sm text-rose-800"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <div className="min-w-0 flex-1 space-y-2">
                  <div>
                    <p className="font-semibold text-rose-900">
                      Ingestion failed for “{failedDoc.fileName}”
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-rose-700">
                      {failedDoc.errorMessage ||
                        "The document was saved, but indexing failed. You can retry ingestion below."}
                    </p>
                  </div>
                  {onRetry && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isRetryingFailedDoc}
                      onClick={() => void handleRetry()}
                      className="border-rose-300 bg-white text-rose-700 hover:bg-rose-100"
                    >
                      <RefreshCw
                        className={`mr-1.5 h-3.5 w-3.5 ${isRetryingFailedDoc ? "animate-spin" : ""}`}
                      />
                      {isRetryingFailedDoc ? "Retrying..." : "Retry Ingestion"}
                    </Button>
                  )}
                </div>
              </div>
            </div>
          )}

          {uploadError && (
            <div
              role="alert"
              className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-700"
            >
              <span className="flex items-start gap-2">
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
                <span>{uploadError}</span>
              </span>
              {duplicateDocId && onOpenExistingDocument && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => {
                    onOpenExistingDocument(duplicateDocId);
                    onOpenChange(false);
                  }}
                  className="h-7 border-rose-300 bg-white px-2.5 text-[11px] text-rose-800 hover:bg-rose-100"
                >
                  Open existing document
                </Button>
              )}
            </div>
          )}

          <DocumentDropzone
            onUpload={handleUpload}
            onCancel={onCancelUpload}
            isUploading={isUploading}
            progress={uploadProgress}
          />
        </DialogBody>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
};
