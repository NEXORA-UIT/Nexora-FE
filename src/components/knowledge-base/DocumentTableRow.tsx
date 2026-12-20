import * as React from "react";
import { Download, Eye, FileCode, FileSpreadsheet, FileText, RefreshCw, Trash2 } from "lucide-react";
import { format, parseISO } from "date-fns";
import { DocumentStatusBadge } from "./DocumentStatusBadge";
import type { KnowledgeDocument } from "@/types/knowledge-base";

export interface DocumentTableRowProps {
  document: KnowledgeDocument;
  canManage?: boolean;
  isRetrying?: boolean;
  onPreview?: (doc: KnowledgeDocument) => void;
  onDownload: (doc: KnowledgeDocument) => void;
  onRetry?: (doc: KnowledgeDocument) => void;
  onDelete: (id: string) => void;
}

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function getFileIcon(ext: string) {
  switch (ext.toLowerCase()) {
    case "pdf":
      return <FileText className="h-5 w-5 text-rose-500" />;
    case "docx":
    case "doc":
      return <FileSpreadsheet className="h-5 w-5 text-blue-500" />;
    default:
      return <FileCode className="h-5 w-5 text-neutral-500" />;
  }
}

export const DocumentTableRow: React.FC<DocumentTableRowProps> = ({
  document,
  canManage = false,
  isRetrying = false,
  onPreview,
  onDownload,
  onRetry,
  onDelete,
}) => {
  const formattedDate = React.useMemo(() => {
    try {
      return format(parseISO(document.createdAt), "MMM d, yyyy");
    } catch {
      return "Recent";
    }
  }, [document.createdAt]);

  const uploaderLabel = document.uploaderName?.trim() || "Team member";
  const chunkLabel =
    document.status === "FAILED"
      ? "Indexing failed"
      : document.chunkCount && document.chunkCount > 0
        ? `${document.chunkCount} chunks`
        : document.status === "READY"
          ? "0 chunks"
          : "Pending indexing";

  return (
    <tr className="border-b border-neutral-100 transition-colors hover:bg-neutral-50/70">
      {/* File Name & Icon */}
      <td className="py-3.5 pl-4 pr-3 text-sm">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50">
            {getFileIcon(document.fileExtension)}
          </div>
          <div className="min-w-0 max-w-[220px] sm:max-w-[260px]">
            {onPreview ? (
              <button
                type="button"
                onClick={() => onPreview(document)}
                className="block w-full truncate text-left font-semibold text-neutral-900 hover:text-primary-700"
                title={document.fileName}
              >
                {document.fileName}
              </button>
            ) : (
              <p className="truncate font-semibold text-neutral-900" title={document.fileName}>
                {document.fileName}
              </p>
            )}
            <p className="text-[11px] text-neutral-500">
              {chunkLabel} · {uploaderLabel}
            </p>
          </div>
        </div>
      </td>

      {/* File Size */}
      <td className="whitespace-nowrap px-3 py-3.5 text-xs text-neutral-600">
        {formatFileSize(document.fileSize)}
      </td>

      {/* Upload Date */}
      <td className="whitespace-nowrap px-3 py-3.5 text-xs text-neutral-500">{formattedDate}</td>

      {/* Status Badge & Error Message */}
      <td className="px-3 py-3.5">
        <div className="flex flex-col items-start gap-1">
          <DocumentStatusBadge status={document.status} />
          {document.status === "FAILED" && document.errorMessage && (
            <p
              className="max-w-[200px] truncate text-[11px] text-rose-600"
              title={document.errorMessage}
            >
              {document.errorMessage}
            </p>
          )}
        </div>
      </td>

      {/* Actions */}
      <td className="whitespace-nowrap py-3.5 pl-3 pr-4 text-right text-xs">
        <div className="flex items-center justify-end gap-1">
          {onPreview && (
            <button
              type="button"
              onClick={() => onPreview(document)}
              aria-label={`Preview ${document.fileName}`}
              title="Preview document"
              className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
            >
              <Eye className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            onClick={() => onDownload(document)}
            aria-label={`Download ${document.fileName}`}
            title="Download document"
            className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700"
          >
            <Download className="h-4 w-4" />
          </button>
          {canManage && document.status === "FAILED" && onRetry && (
            <button
              type="button"
              disabled={isRetrying}
              onClick={() => onRetry(document)}
              aria-label={`Retry ${document.fileName}`}
              title="Retry ingestion"
              className="rounded-lg p-1.5 text-amber-600 transition-colors hover:bg-amber-50 disabled:opacity-50"
            >
              <RefreshCw className={`h-4 w-4 ${isRetrying ? "animate-spin" : ""}`} />
            </button>
          )}
          {canManage && (
            <button
              type="button"
              onClick={() => onDelete(document.id)}
              aria-label={`Delete ${document.fileName}`}
              title="Delete document"
              className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-rose-50 hover:text-rose-600"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          )}
        </div>
      </td>
    </tr>
  );
};
