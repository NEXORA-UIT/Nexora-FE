import * as React from "react";
import { AlertCircle, FileText, Filter, Lock, Search } from "lucide-react";
import { toast } from "sonner";
import { DocumentTableRow } from "./DocumentTableRow";
import { DocumentDeleteDialog } from "./DocumentDeleteDialog";
import type { DocumentStatus, KnowledgeDocument } from "@/types/knowledge-base";

export interface DocumentTableProps {
  documents: KnowledgeDocument[];
  searchQuery: string;
  statusFilter: DocumentStatus | "ALL";
  onSearchChange: (query: string) => void;
  onStatusFilterChange: (status: DocumentStatus | "ALL") => void;
  canManage: boolean;
  retryingIds?: string[];
  onPreview: (doc: KnowledgeDocument) => void;
  onDownload: (doc: KnowledgeDocument) => void;
  onRetry?: (doc: KnowledgeDocument) => void;
  onDeleteDoc?: (id: string) => Promise<void> | void;
  onRequestDelete?: (doc: KnowledgeDocument) => void;
  isLoading?: boolean;
  errorMessage?: string | null;
  accessDenied?: boolean;
}

const VALID_STATUS_FILTERS: ReadonlyArray<DocumentStatus | "ALL"> = [
  "ALL",
  "READY",
  "PROCESSING",
  "PENDING",
  "FAILED",
];

function parseStatusFilter(value: string): DocumentStatus | "ALL" {
  return VALID_STATUS_FILTERS.includes(value as DocumentStatus | "ALL")
    ? (value as DocumentStatus | "ALL")
    : "ALL";
}

export const DocumentTable: React.FC<DocumentTableProps> = ({
  documents,
  searchQuery,
  statusFilter,
  onSearchChange,
  onStatusFilterChange,
  canManage,
  retryingIds = [],
  onPreview,
  onDownload,
  onRetry,
  onDeleteDoc,
  onRequestDelete,
  isLoading = false,
  errorMessage = null,
  accessDenied = false,
}) => {
  const [deleteTarget, setDeleteTarget] = React.useState<KnowledgeDocument | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  const filteredDocs = React.useMemo(() => {
    const normalized = searchQuery.trim().toLowerCase();
    const list = Array.isArray(documents) ? documents : [];
    return list.filter((doc) => {
      const matchesSearch = !normalized || doc.fileName.toLowerCase().includes(normalized);
      const matchesStatus = statusFilter === "ALL" || doc.status === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [documents, searchQuery, statusFilter]);

  const handleDeleteConfirm = async () => {
    if (!deleteTarget || !onDeleteDoc) return;
    setIsDeleting(true);
    try {
      await onDeleteDoc(deleteTarget.id);
      toast.success(`"${deleteTarget.fileName}" deleted and vector embeddings purged.`);
      setDeleteTarget(null);
    } catch (err) {
      const message =
        err instanceof Error && err.message.trim() ? err.message : "Failed to delete document.";
      toast.error(message);
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Search & Filter Controls */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative max-w-sm flex-1">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
          <input
            type="text"
            aria-label="Search documents by name"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search documents by name..."
            className="h-9 w-full rounded-lg border border-neutral-200 bg-white pl-9 pr-3 text-xs text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
        </div>

        <div className="flex items-center gap-2">
          <Filter className="h-3.5 w-3.5 text-neutral-400" />
          <select
            aria-label="Filter documents by status"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(parseStatusFilter(e.target.value))}
            className="h-9 rounded-lg border border-neutral-200 bg-white px-2.5 text-xs font-medium text-neutral-700 outline-none focus:border-primary-500"
          >
            <option value="ALL">All Statuses</option>
            <option value="READY">Ready only</option>
            <option value="PROCESSING">Processing</option>
            <option value="PENDING">Pending</option>
            <option value="FAILED">Failed</option>
          </select>
        </div>
      </div>

      {/* Inline error notice when not access denied */}
      {errorMessage && !accessDenied && (
        <div
          role="alert"
          className="flex items-start gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-700"
        >
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <span>{errorMessage}</span>
        </div>
      )}

      {/* Documents List / Table */}
      <div className="overflow-hidden rounded-xl border border-neutral-200/80 bg-white shadow-2xs">
        {/* Mobile, Tablet & Compact Split-Pane card list (< xl): avoids clipped columns beside Ask RAG */}
        <div className="divide-y divide-neutral-100 xl:hidden">
          {isLoading ? (
            <div className="py-10 text-center text-xs text-neutral-500">
              Loading knowledge documents...
            </div>
          ) : accessDenied ? (
            <div className="px-4 py-12 text-center">
              <Lock className="mx-auto h-8 w-8 text-neutral-300" />
              <p className="mt-2 text-xs font-semibold text-neutral-700">Access denied</p>
              <p className="mt-0.5 text-[11px] text-neutral-500">
                {errorMessage || "You do not have permission to view documents on this board."}
              </p>
            </div>
          ) : filteredDocs.length === 0 ? (
            <div className="px-4 py-12 text-center">
              <FileText className="mx-auto h-8 w-8 text-neutral-300" />
              <p className="mt-2 text-xs font-semibold text-neutral-700">No documents found</p>
              <p className="mt-0.5 text-[11px] text-neutral-400">
                {searchQuery || statusFilter !== "ALL"
                  ? "Try clearing filters or search terms."
                  : canManage
                    ? "Upload project specifications or notes to enable AI RAG citations."
                    : "No documents have been uploaded to this board yet."}
              </p>
            </div>
          ) : (
            filteredDocs.map((doc) => (
              <DocumentTableRow
                key={`mobile-${doc.id}`}
                variant="card"
                document={doc}
                canManage={canManage}
                isRetrying={retryingIds.includes(doc.id)}
                onPreview={onPreview}
                onDownload={onDownload}
                onRetry={onRetry}
                onDelete={() =>
                  onRequestDelete ? onRequestDelete(doc) : setDeleteTarget(doc)
                }
              />
            ))
          )}
        </div>

        {/* Desktop Table (xl+) with fixed column widths so Document Name truncates instead of overflowing */}
        <div className="hidden overflow-x-auto xl:block">
          <table className="w-full table-fixed border-collapse text-left">
            <thead>
              <tr className="border-b border-neutral-200/80 bg-neutral-50/70 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                <th scope="col" className="py-3 pl-4 pr-3">
                  Document Name
                </th>
                <th scope="col" className="hidden w-[84px] px-3 py-3 xl:table-cell">
                  Size
                </th>
                <th scope="col" className="hidden w-[112px] px-3 py-3 2xl:table-cell">
                  Uploaded
                </th>
                <th scope="col" className="w-[108px] whitespace-nowrap px-3 py-3">
                  Status
                </th>
                <th
                  scope="col"
                  className="w-[136px] whitespace-nowrap py-3 pl-2.5 pr-3 text-right"
                >
                  Actions
                </th>
              </tr>
            </thead>
            <tbody>
              {isLoading ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-xs text-neutral-500">
                    Loading knowledge documents...
                  </td>
                </tr>
              ) : accessDenied ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <Lock className="mx-auto h-8 w-8 text-neutral-300" />
                    <p className="mt-2 text-xs font-semibold text-neutral-700">Access denied</p>
                    <p className="mt-0.5 text-[11px] text-neutral-500">
                      {errorMessage || "You do not have permission to view documents on this board."}
                    </p>
                  </td>
                </tr>
              ) : filteredDocs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-12 text-center">
                    <FileText className="mx-auto h-8 w-8 text-neutral-300" />
                    <p className="mt-2 text-xs font-semibold text-neutral-700">No documents found</p>
                    <p className="mt-0.5 text-[11px] text-neutral-400">
                      {searchQuery || statusFilter !== "ALL"
                        ? "Try clearing filters or search terms."
                        : canManage
                          ? "Upload project specifications or notes to enable AI RAG citations."
                          : "No documents have been uploaded to this board yet."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredDocs.map((doc) => (
                  <DocumentTableRow
                    key={doc.id}
                    document={doc}
                    canManage={canManage}
                    isRetrying={retryingIds.includes(doc.id)}
                    onPreview={onPreview}
                    onDownload={onDownload}
                    onRetry={onRetry}
                    onDelete={() =>
                      onRequestDelete ? onRequestDelete(doc) : setDeleteTarget(doc)
                    }
                  />
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Delete Confirmation Dialog (internal fallback when parent doesn't manage dialog) */}
      {!onRequestDelete && (
        <DocumentDeleteDialog
          isOpen={Boolean(deleteTarget)}
          document={deleteTarget}
          isDeleting={isDeleting}
          onClose={() => setDeleteTarget(null)}
          onConfirm={handleDeleteConfirm}
        />
      )}
    </div>
  );
};
