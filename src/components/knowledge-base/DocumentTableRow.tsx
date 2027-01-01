import * as React from "react";
import {
  AlertCircle,
  Download,
  Eye,
  FileCode,
  FileSpreadsheet,
  FileText,
  RefreshCw,
  Trash2,
} from "lucide-react";
import { format, parseISO } from "date-fns";
import { DocumentStatusBadge } from "./DocumentStatusBadge";
import type { KnowledgeDocument } from "@/types/knowledge-base";

export interface DocumentTableRowProps {
  document: KnowledgeDocument;
  variant?: "table" | "card";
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
  variant = "table",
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

  const hasErrorDetail = document.status === "FAILED" && Boolean(document.errorMessage?.trim());
  const sizeLabel = formatFileSize(document.fileSize);

  const renderActions = (buttonSizeClass: string) => (
    <div className="flex items-center justify-end gap-0.5">
      {onPreview && (
        <button
          type="button"
          onClick={() => onPreview(document)}
          aria-label={`Preview ${document.fileName}`}
          title="Preview document"
          className={`flex ${buttonSizeClass} items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800`}
        >
          <Eye className="h-4 w-4" />
        </button>
      )}
      <button
        type="button"
        onClick={() => onDownload(document)}
        aria-label={`Download ${document.fileName}`}
        title="Download document"
        className={`flex ${buttonSizeClass} items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-800`}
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
          className={`flex ${buttonSizeClass} items-center justify-center rounded-lg text-amber-600 transition-colors hover:bg-amber-50 disabled:opacity-50`}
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
          className={`flex ${buttonSizeClass} items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-rose-50 hover:text-rose-600`}
        >
          <Trash2 className="h-4 w-4" />
        </button>
      )}
    </div>
  );

  if (variant === "card") {
    return (
      <div className="space-y-2.5 p-3.5">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50">
            {getFileIcon(document.fileExtension)}
          </div>
          <div className="min-w-0 flex-1">
            {onPreview ? (
              <button
                type="button"
                onClick={() => onPreview(document)}
                className="block w-full break-words text-left text-sm font-semibold text-neutral-900 hover:text-primary-700"
              >
                {document.fileName}
              </button>
            ) : (
              <p className="break-words text-sm font-semibold text-neutral-900">
                {document.fileName}
              </p>
            )}
            <p className="mt-0.5 break-words text-[11px] tabular-nums text-neutral-500">
              {sizeLabel} · {chunkLabel} · {uploaderLabel} · {formattedDate}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <DocumentStatusBadge status={document.status} />
          {renderActions("h-8 w-8")}
        </div>

        {hasErrorDetail && (
          <div className="flex items-start gap-2 rounded-lg bg-rose-50/80 px-2.5 py-2 text-[11px] leading-4 text-rose-700">
            <AlertCircle
              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500"
              aria-hidden="true"
            />
            <p className="min-w-0 flex-1 whitespace-normal break-words">
              {document.errorMessage}
            </p>
          </div>
        )}
      </div>
    );
  }

  return (
    <>
      <tr
        className={`group transition-colors hover:bg-neutral-50/70 ${
          hasErrorDetail ? "" : "border-b border-neutral-100"
        }`}
      >
        {/* File Name & Icon */}
        <td className="py-3.5 pl-4 pr-3 text-sm">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-neutral-200/80 bg-neutral-50">
              {getFileIcon(document.fileExtension)}
            </div>
            <div className="min-w-0 flex-1">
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
              <p className="break-words tabular-nums text-[11px] text-neutral-500">
                <span className="xl:hidden">{sizeLabel} · </span>
                {chunkLabel} · {uploaderLabel}
                <span className="2xl:hidden"> · {formattedDate}</span>
              </p>
            </div>
          </div>
        </td>

        {/* File Size */}
        <td className="hidden whitespace-nowrap px-3 py-3.5 text-xs tabular-nums text-neutral-600 xl:table-cell">
          {sizeLabel}
        </td>

        {/* Upload Date */}
        <td className="hidden whitespace-nowrap px-3 py-3.5 text-xs tabular-nums text-neutral-500 2xl:table-cell">
          {formattedDate}
        </td>

        {/* Status Badge */}
        <td className="whitespace-nowrap px-3 py-3.5">
          <DocumentStatusBadge status={document.status} />
        </td>

        {/* Actions */}
        <td className="whitespace-nowrap py-3.5 pl-2.5 pr-3 text-right text-xs">
          {renderActions("h-7 w-7")}
        </td>
      </tr>
      {hasErrorDetail && (
        <tr className="border-b border-neutral-100 bg-rose-50/50">
          <td colSpan={5} className="px-4 pb-3 pt-1.5">
            <div className="flex items-start gap-2 text-[11px] leading-4 text-rose-700">
              <AlertCircle
                className="mt-0.5 h-3.5 w-3.5 shrink-0 text-rose-500"
                aria-hidden="true"
              />
              <p className="min-w-0 flex-1 whitespace-normal break-words">
                {document.errorMessage}
              </p>
            </div>
          </td>
        </tr>
      )}
    </>
  );
};
