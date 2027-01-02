import * as React from "react";
import { FileText, Loader2, RefreshCw, Search, UploadCloud } from "lucide-react";
import { toast } from "sonner";
import { wikiApi } from "@/apis/wiki.api";
import { Button } from "@/components/ui/button";
import { formatFileSize } from "@/utils/format";

export interface WorkspaceFileItem {
  id: string;
  fileName: string;
  mimeType?: string;
  sizeBytes?: number;
  status: string;
  chunkCount?: number;
  boardId: string;
  boardName?: string;
  sourceType?: string;
  sourceCardId?: string | null;
  sourceCardKey?: string | null;
  usedInCount?: number;
  sources?: Array<{
    type?: string;
    cardId?: string | null;
    cardKey?: string | null;
    attachmentId?: string | null;
  }>;
}

export interface WikiFilesViewProps {
  workspaceId: string;
  boards: Array<{ id: string; name: string }>;
  canManage: boolean;
  initialBoardId?: string;
  initialQuery?: string;
  onUploadClick?: () => void;
  onOpenCard: (boardId: string, cardId: string) => void;
  onOpenFile?: (file: WorkspaceFileItem) => void;
}

export const WikiFilesView: React.FC<WikiFilesViewProps> = ({
  workspaceId,
  boards,
  canManage,
  initialBoardId = "",
  initialQuery = "",
  onUploadClick,
  onOpenCard,
  onOpenFile,
}) => {
  const [files, setFiles] = React.useState<WorkspaceFileItem[]>([]);
  const [total, setTotal] = React.useState(0);
  const [isLoading, setIsLoading] = React.useState(false);
  const [searchQuery, setSearchQuery] = React.useState(initialQuery);
  const [boardFilter, setBoardFilter] = React.useState(initialBoardId);
  const [sourceFilter, setSourceFilter] = React.useState<"all" | "wiki_upload" | "card_attachment">("all");
  const [statusFilter, setStatusFilter] = React.useState("all");
  const [retryingIds, setRetryingIds] = React.useState<string[]>([]);

  const loadFiles = React.useCallback(async () => {
    if (!workspaceId) {
      setFiles([]);
      setTotal(0);
      return;
    }
    setIsLoading(true);
    try {
      const res = await wikiApi.listWorkspaceFiles(workspaceId, {
        ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
        ...(boardFilter ? { boardId: boardFilter } : {}),
        source: sourceFilter,
        ...(statusFilter !== "all" ? { status: statusFilter } : {}),
        limit: 50,
      });
      setFiles(res.items ?? []);
      setTotal(res.total ?? (res.items?.length ?? 0));
    } catch {
      setFiles([]);
      setTotal(0);
    } finally {
      setIsLoading(false);
    }
  }, [workspaceId, searchQuery, boardFilter, sourceFilter, statusFilter]);

  React.useEffect(() => {
    void loadFiles();
  }, [loadFiles]);

  const handleRetry = async (fileId: string) => {
    setRetryingIds((prev) => (prev.includes(fileId) ? prev : [...prev, fileId]));
    try {
      await wikiApi.retryWorkspaceFile(workspaceId, fileId);
      toast.success("File sync re-queued.");
      await loadFiles();
    } catch {
      toast.error("Could not retry file sync.");
    } finally {
      setRetryingIds((prev) => prev.filter((id) => id !== fileId));
    }
  };

  const renderAiStatus = (file: WorkspaceFileItem) => {
    const status = file.status.toUpperCase();
    if (status === "READY") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
          Synced
        </span>
      );
    }
    if (status === "PROCESSING" || status === "PENDING" || status === "QUEUED") {
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
          <Loader2 className="h-3 w-3 animate-spin text-sky-500" aria-hidden="true" />
          Syncing
        </span>
      );
    }
    if (status === "FAILED") {
      const isRetrying = retryingIds.includes(file.id);
      if (canManage) {
        return (
          <button
            type="button"
            disabled={isRetrying}
            onClick={(e) => {
              e.stopPropagation();
              void handleRetry(file.id);
            }}
            className="inline-flex items-center gap-1 text-xs font-medium text-rose-700 hover:underline disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3 w-3 ${isRetrying ? "animate-spin" : ""}`}
              aria-hidden="true"
            />
            Retry
          </button>
        );
      }
      return (
        <span className="inline-flex items-center gap-1.5 text-xs text-rose-700">
          <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          Failed
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 text-xs text-slate-400">
        <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-slate-300" />
        Not indexed
      </span>
    );
  };

  return (
    <section className="space-y-3">
      {/* Compact 1-row toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-slate-500" aria-hidden="true" />
          <h2 className="text-sm font-medium text-slate-900">Files</h2>
          <span className="rounded bg-slate-100 px-1.5 py-0.5 text-[11px] tabular-nums text-slate-600">
            {total}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search
              aria-hidden="true"
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400"
            />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search files..."
              aria-label="Search workspace files"
              className="h-8 w-40 rounded-md border border-slate-200 bg-white pl-8 pr-2 text-xs text-slate-900 placeholder:text-slate-400 focus:border-[#2563EB] focus:outline-none sm:w-48"
            />
          </div>

          <select
            aria-label="Filter by board"
            value={boardFilter}
            onChange={(e) => setBoardFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="">All boards</option>
            {boards.map((b) => (
              <option key={b.id} value={b.id}>
                {b.name}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by source"
            value={sourceFilter}
            onChange={(e) =>
              setSourceFilter(e.target.value as "all" | "wiki_upload" | "card_attachment")
            }
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All sources</option>
            <option value="wiki_upload">Wiki upload</option>
            <option value="card_attachment">Card attachments</option>
          </select>

          <select
            aria-label="Filter by status"
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs text-slate-700 focus:border-[#2563EB] focus:outline-none"
          >
            <option value="all">All statuses</option>
            <option value="READY">Synced</option>
            <option value="PROCESSING">Syncing</option>
            <option value="FAILED">Failed</option>
          </select>

          {canManage && onUploadClick && (
            <Button
              type="button"
              size="sm"
              onClick={onUploadClick}
              className="h-8 gap-1.5 rounded-md bg-[#2563EB] px-3 text-xs font-medium text-white shadow-none hover:bg-blue-700"
            >
              <UploadCloud className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Upload</span>
            </Button>
          )}
        </div>
      </div>

      {/* Zero-scroll table */}
      <div className="overflow-x-auto rounded-lg border border-slate-200/80 bg-white">
        <table className="w-full min-w-[600px] border-collapse text-left text-xs">
          <thead>
            <tr className="border-b border-slate-200/80 bg-slate-50/70 text-[11px] font-medium text-slate-500">
              <th className="px-4 py-2.5">Name</th>
              <th className="px-4 py-2.5">Source</th>
              <th className="px-4 py-2.5">Board</th>
              <th className="px-4 py-2.5">AI</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {isLoading && files.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  Loading files...
                </td>
              </tr>
            ) : files.length === 0 ? (
              <tr>
                <td colSpan={4} className="px-4 py-8 text-center text-slate-500">
                  No files match the current filters.
                </td>
              </tr>
            ) : (
              files.map((file) => {
                const isCardAttachment =
                  file.sourceType === "card_attachment" && Boolean(file.sourceCardKey);
                const extraCount = Math.max(0, (file.usedInCount ?? 1) - 1);
                return (
                  <tr
                    key={file.id}
                    onClick={() => onOpenFile?.(file)}
                    className="cursor-pointer transition-colors hover:bg-slate-50/70"
                  >
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-2">
                        <FileText className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-900">{file.fileName}</div>
                          {typeof file.sizeBytes === "number" && (
                            <div className="text-[11px] tabular-nums text-slate-400">
                              {formatFileSize(file.sizeBytes)}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      {isCardAttachment ? (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            if (file.sourceCardId) {
                              onOpenCard(file.boardId, file.sourceCardId);
                            }
                          }}
                          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] font-medium text-slate-700 transition-colors hover:border-[#2563EB] hover:bg-blue-50 hover:text-[#2563EB]"
                        >
                          From #{file.sourceCardKey}
                          {extraCount > 0 && (
                            <span className="text-slate-500">+{extraCount}</span>
                          )}
                        </button>
                      ) : (
                        <span className="text-slate-500">Wiki upload</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-600">{file.boardName || "Board"}</td>
                    <td className="px-4 py-3">{renderAiStatus(file)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
};
