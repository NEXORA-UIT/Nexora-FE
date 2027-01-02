import * as React from "react";
import { Clock3, History, Loader2, RotateCcw, X } from "lucide-react";
import { wikiApi } from "@/apis/wiki.api";
import { Button } from "@/components/ui/button";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { WikiPageDetail, WikiPageVersion } from "@/types/wiki";

export interface WikiVersionHistoryDrawerProps {
  isOpen: boolean;
  workspaceId: string;
  pageId: string;
  currentContent: string;
  currentVersion: number;
  canEdit: boolean;
  onClose: () => void;
  onRolledBack: (updated: WikiPageDetail) => void;
}

type DiffLine = {
  kind: "same" | "added" | "removed";
  text: string;
};

function computeSimpleLineDiff(oldText: string, newText: string): DiffLine[] {
  const oldLines = oldText.split("\n");
  const newLines = newText.split("\n");
  const maxLen = Math.max(oldLines.length, newLines.length);
  const diff: DiffLine[] = [];

  for (let i = 0; i < maxLen; i += 1) {
    const prev = oldLines[i];
    const curr = newLines[i];
    if (prev === curr) {
      if (curr !== undefined) diff.push({ kind: "same", text: curr });
    } else {
      if (prev !== undefined) diff.push({ kind: "removed", text: prev });
      if (curr !== undefined) diff.push({ kind: "added", text: curr });
    }
  }
  return diff;
}

function formatVersionTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Unknown time";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export const WikiVersionHistoryDrawer: React.FC<WikiVersionHistoryDrawerProps> = ({
  isOpen,
  workspaceId,
  pageId,
  currentContent,
  currentVersion,
  canEdit,
  onClose,
  onRolledBack,
}) => {
  const [versions, setVersions] = React.useState<WikiPageVersion[]>([]);
  const [selectedVersionNum, setSelectedVersionNum] = React.useState<number | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);
  const [isRollingBack, setIsRollingBack] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen || !workspaceId || !pageId) return;
    let cancelled = false;
    setIsLoading(true);
    setError(null);
    setVersions([]);
    setSelectedVersionNum(null);

    void wikiApi
      .getVersions(workspaceId, pageId)
      .then((list) => {
        if (cancelled) return;
        setVersions(list);
        setSelectedVersionNum((prev) =>
          prev && list.some((v) => v.version === prev) ? prev : (list[0]?.version ?? null)
        );
      })
      .catch((err) => {
        if (cancelled) return;
        setError(getUserFacingApiError(err, "Failed to load version history."));
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [isOpen, workspaceId, pageId]);

  React.useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const selectedVersion = versions.find((v) => v.version === selectedVersionNum) ?? null;
  const diffLines = selectedVersion
    ? computeSimpleLineDiff(selectedVersion.contentMarkdown, currentContent)
    : [];

  const handleRestore = async () => {
    if (!selectedVersion || !canEdit || isRollingBack) return;
    setIsRollingBack(true);
    setError(null);
    try {
      const updated = await wikiApi.rollbackPage(workspaceId, pageId, {
        targetVersion: selectedVersion.version,
        version: currentVersion,
      });
      onRolledBack(updated);
      onClose();
    } catch (err) {
      setError(getUserFacingApiError(err, "Failed to restore version."));
    } finally {
      setIsRollingBack(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Version history"
      className="fixed inset-0 z-50 flex justify-end bg-neutral-900/35 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        className="flex h-full w-full max-w-2xl flex-col border-l border-neutral-200 bg-white shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-4">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-primary-600" aria-hidden="true" />
            <h3 className="text-sm font-bold text-neutral-900">Version History</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close version history"
            className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid min-h-0 flex-1 grid-cols-1 divide-y divide-neutral-100 sm:grid-cols-12 sm:divide-x sm:divide-y-0">
          {/* Version list */}
          <div className="max-h-56 overflow-y-auto p-3 sm:col-span-4 sm:max-h-none">
            {isLoading && (
              <div className="flex items-center justify-center py-8 text-xs text-neutral-500">
                <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />
                Loading...
              </div>
            )}
            {!isLoading && versions.length === 0 && (
              <p className="px-2 py-4 text-xs text-neutral-400">No saved versions yet.</p>
            )}
            <div className="space-y-1">
              {versions.map((ver) => {
                const active = ver.version === selectedVersionNum;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setSelectedVersionNum(ver.version)}
                    className={`w-full rounded-xl border p-2.5 text-left transition ${
                      active
                        ? "border-primary-500 bg-primary-50/60"
                        : "border-transparent hover:bg-neutral-50"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold text-neutral-900">
                      <span className="tabular-nums">v{ver.version}</span>
                      <span className="inline-flex items-center gap-1 text-[10px] font-normal text-neutral-500">
                        <Clock3 className="h-3 w-3" aria-hidden="true" />
                        {formatVersionTime(ver.createdAt)}
                      </span>
                    </div>
                    <div className="mt-0.5 truncate text-[11px] text-neutral-500">
                      {ver.editor?.fullName || "Team member"}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Diff viewer */}
          <div className="flex min-h-0 flex-1 flex-col p-4 sm:col-span-8">
            {error && (
              <div
                role="alert"
                className="mb-3 rounded-lg border border-error-200 bg-error-50 px-3 py-2 text-xs text-error-700"
              >
                {error}
              </div>
            )}

            {selectedVersion ? (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-xs font-semibold text-neutral-900">
                      Comparing v{selectedVersion.version} to current
                    </div>
                    <div className="text-[11px] text-neutral-500">{selectedVersion.title}</div>
                  </div>
                  {canEdit && (
                    <Button
                      type="button"
                      size="sm"
                      disabled={isRollingBack}
                      onClick={() => void handleRestore()}
                      className="h-8 gap-1.5 rounded-lg bg-primary-600 text-xs text-white hover:bg-primary-700"
                    >
                      {isRollingBack ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      Restore v{selectedVersion.version}
                    </Button>
                  )}
                </div>

                <div className="min-h-0 flex-1 overflow-auto rounded-xl border border-neutral-200 bg-neutral-50 p-3 font-mono text-xs leading-relaxed">
                  {diffLines.map((line, index) => (
                    <div
                      key={`${index}-${line.kind}`}
                      className={`whitespace-pre-wrap break-words px-2 py-0.5 ${
                        line.kind === "added"
                          ? "bg-emerald-50 text-emerald-800"
                          : line.kind === "removed"
                            ? "bg-rose-50 text-rose-800"
                            : "text-neutral-600"
                      }`}
                    >
                      <span className="mr-2 inline-block w-3 select-none opacity-60">
                        {line.kind === "added" ? "+" : line.kind === "removed" ? "-" : " "}
                      </span>
                      {line.text || " "}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <p className="py-8 text-center text-xs text-neutral-400">
                Select a version to inspect changes.
              </p>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
