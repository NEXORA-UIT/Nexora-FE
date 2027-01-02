import * as React from "react";
import {
  AlertTriangle,
  Clock3,
  Edit3,
  Eye,
  History,
  Link2,
  Loader2,
  RefreshCw,
  Columns2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { WikiHighlightToolbar } from "./WikiHighlightToolbar";
import { WikiPageEditor } from "./WikiPageEditor";
import { WikiPermissionPicker } from "./WikiPermissionPicker";
import { WikiVersionHistoryDrawer } from "./WikiVersionHistoryDrawer";
import type {
  UpdateWikiPageInput,
  WikiIndexStatus,
  WikiPageDetail,
  WikiPageSummary,
} from "@/types/wiki";

function getIndexStatusLabel(status: WikiIndexStatus, isSavingLocal: boolean): string {
  if (isSavingLocal) return "Saving…";
  switch (status) {
    case "QUEUED":
      return "Queued for AI…";
    case "INDEXING":
      return "Indexing…";
    case "READY":
      return "● Synced with AI";
    case "FAILED":
      return "Index failed";
    default:
      return "Not indexed";
  }
}

function getIndexStatusClasses(status: WikiIndexStatus, isSavingLocal: boolean): string {
  if (isSavingLocal || status === "QUEUED" || status === "INDEXING") {
    return "border-sky-200 bg-sky-50 text-sky-700";
  }
  if (status === "READY") {
    return "border-emerald-200 bg-emerald-50 text-emerald-700";
  }
  if (status === "FAILED") {
    return "border-error-200 bg-error-50 text-error-700";
  }
  return "border-neutral-200 bg-neutral-100 text-neutral-600";
}

export interface WikiPageViewProps {
  page: WikiPageDetail;
  workspaceId: string;
  allPages?: WikiPageSummary[];
  scopeLabel: string;
  canEdit: boolean;
  boards: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string; email?: string }>;
  onUpdatePermissions: (payload: UpdateWikiPageInput) => Promise<void>;
  onSaveContent?: (payload: {
    version: number;
    title: string;
    contentMarkdown: string;
  }) => Promise<WikiPageDetail>;
  onReindex?: () => Promise<void>;
  onRolledBack?: (updated: WikiPageDetail) => void;
  onReloadLatest?: () => Promise<void>;
  onDeleteToTrash: () => Promise<void>;
  onOpenLinkedPage?: (pageId: string) => void;
  onRequestAiUpdate?: () => Promise<void>;
  onDismissStale?: () => Promise<void>;
  isRequestingAiUpdate?: boolean;
  onAskAiFromHighlight?: (snippet: string) => void;
  highlightAnchor?: string | null;
  highlightSnippet?: string | null;
}

function slugifyHeading(text: string): string {
  return text
    .normalize("NFC")
    .toLowerCase()
    .trim()
    .replace(/[^\p{L}\p{N}\s-]/gu, "")
    .replace(/\s+/g, "-");
}

const HIGHLIGHT_CLASSES = ["bg-amber-200/70", "transition-colors", "duration-700", "rounded-sm"];

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently updated";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function transformWikiLinksForMarkdown(
  markdown: string,
  allPages: WikiPageSummary[]
): string {
  const bySlug = new Map(allPages.map((p) => [p.slug.toLowerCase(), p]));
  // Split around fenced code blocks (```...```) and inline code (`...`) so code is never rewritten
  return markdown
    .split(/(```[\s\S]*?```|`[^`\n]+`)/g)
    .map((segment, idx) => {
      if (idx % 2 === 1) return segment;
      return segment
        .replace(/\[\[([a-zA-Z0-9_-]+)\]\]/g, (raw, slug: string) => {
          const target = bySlug.get(slug.toLowerCase());
          if (!target) return raw;
          const safeTitle = target.title
            .replace(/\\/g, "\\\\")
            .replace(/\[/g, "\\[")
            .replace(/\]/g, "\\]");
          return `[${safeTitle}](#wiki-page:${target.id})`;
        })
        .replace(/(^|\s)#([A-Z][A-Z0-9]*-\d+)/g, "$1`#$2`");
    })
    .join("");
}

export const WikiPageView: React.FC<WikiPageViewProps> = ({
  page,
  workspaceId,
  allPages = [],
  scopeLabel,
  canEdit,
  boards,
  members,
  onUpdatePermissions,
  onSaveContent,
  onReindex,
  onRolledBack,
  onReloadLatest,
  onDeleteToTrash,
  onOpenLinkedPage,
  onRequestAiUpdate,
  onDismissStale,
  isRequestingAiUpdate = false,
  onAskAiFromHighlight,
  highlightAnchor,
  highlightSnippet,
}) => {
  const [viewMode, setViewMode] = React.useState<"read" | "edit" | "split">("read");
  const [isSavingLocal, setIsSavingLocal] = React.useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const [isRetryingIndex, setIsRetryingIndex] = React.useState(false);
  const [isDismissingStale, setIsDismissingStale] = React.useState(false);
  const [selectedText, setSelectedText] = React.useState("");
  const readBodyRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setViewMode("read");
    setIsSavingLocal(false);
    setSelectedText("");
  }, [page.id]);

  React.useEffect(() => {
    if (!selectedText) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setSelectedText("");
        window.getSelection()?.removeAllRanges();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [selectedText]);

  React.useEffect(() => {
    if (viewMode !== "read") return;
    const container = readBodyRef.current;
    if (!container) return;
    const anchorQuery = highlightAnchor?.trim().toLowerCase() || "";
    const snippetQuery = highlightSnippet?.trim().toLowerCase() || "";
    if (!anchorQuery && !snippetQuery) return;

    let matchedEl: HTMLElement | null = null;
    if (anchorQuery) {
      const headings = Array.from(
        container.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6, [id]")
      );
      matchedEl =
        headings.find((el) => {
          const id = el.getAttribute("id")?.trim().toLowerCase() || "";
          const textSlug = slugifyHeading(el.textContent || "");
          return id === anchorQuery || textSlug === anchorQuery;
        }) ?? null;
    }

    if (!matchedEl && snippetQuery) {
      const blocks = Array.from(
        container.querySelectorAll<HTMLElement>("h1, h2, h3, h4, h5, h6, p, li, blockquote, td")
      );
      matchedEl =
        blocks.find((el) => (el.textContent || "").toLowerCase().includes(snippetQuery)) ?? null;
    }

    if (!matchedEl) return;

    matchedEl.classList.add(...HIGHLIGHT_CLASSES);
    if (typeof matchedEl.scrollIntoView === "function") {
      matchedEl.scrollIntoView({ behavior: "smooth", block: "center" });
    }

    const timer = window.setTimeout(() => {
      matchedEl?.classList.remove(...HIGHLIGHT_CLASSES);
    }, 3000);

    return () => {
      window.clearTimeout(timer);
      matchedEl?.classList.remove(...HIGHLIGHT_CLASSES);
    };
  }, [page.id, page.contentMarkdown, viewMode, highlightAnchor, highlightSnippet]);

  const handleReadSelection = () => {
    if (viewMode !== "read") return;
    const selection = window.getSelection();
    const raw = selection?.toString().trim() ?? "";
    if (!raw) {
      setSelectedText("");
      return;
    }
    const container = readBodyRef.current;
    if (
      container &&
      selection?.anchorNode &&
      !container.contains(selection.anchorNode)
    ) {
      return;
    }
    setSelectedText(raw);
  };

  const handleDismissStaleClick = async () => {
    if (!onDismissStale || isDismissingStale) return;
    setIsDismissingStale(true);
    try {
      await onDismissStale();
    } finally {
      setIsDismissingStale(false);
    }
  };

  const statusTooltip =
    page.indexStatus === "READY"
      ? `${page.chunkCount} chunks${
          page.lastIndexedAt ? ` · Last synced ${formatUpdatedAt(page.lastIndexedAt)}` : ""
        }`
      : page.indexError || undefined;

  const handleRetryIndex = async () => {
    if (!onReindex || isRetryingIndex) return;
    setIsRetryingIndex(true);
    try {
      await onReindex();
    } finally {
      setIsRetryingIndex(false);
    }
  };

  const renderedMarkdown = React.useMemo(
    () => transformWikiLinksForMarkdown(page.contentMarkdown, allPages),
    [page.contentMarkdown, allPages]
  );

  return (
    <article className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs sm:p-8">
      {/* Header */}
      <header className="space-y-3 border-b border-neutral-100 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2 text-xs text-neutral-500">
            <span className="font-medium text-neutral-600">{scopeLabel}</span>
            <span aria-hidden="true">/</span>
            <span className="font-mono text-[11px] text-neutral-400">{page.slug}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quiet Async Index Status Pill */}
            <div className="inline-flex items-center gap-1.5">
              <span
                title={statusTooltip}
                className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${getIndexStatusClasses(
                  page.indexStatus,
                  isSavingLocal
                )}`}
              >
                {(isSavingLocal || page.indexStatus === "INDEXING") && (
                  <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                )}
                {getIndexStatusLabel(page.indexStatus, isSavingLocal)}
              </span>

              {canEdit && onReindex && page.indexStatus === "FAILED" && (
                <button
                  type="button"
                  disabled={isRetryingIndex}
                  onClick={() => void handleRetryIndex()}
                  className="inline-flex items-center gap-1 rounded-full border border-error-200 bg-white px-2 py-0.5 text-[11px] font-semibold text-error-700 hover:bg-error-50 disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isRetryingIndex ? "animate-spin" : ""}`}
                    aria-hidden="true"
                  />
                  Retry index
                </button>
              )}
            </div>

            <WikiPermissionPicker
              page={page}
              canEdit={canEdit}
              boards={boards}
              members={members}
              onSave={onUpdatePermissions}
            />

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                useAiCopilotStore
                  .getState()
                  .openDrawerWithWikiContext({ pageId: page.id, title: page.title })
              }
              className="h-8 gap-1.5 rounded-lg border-primary-200 bg-primary-50/70 text-xs font-medium text-primary-700 hover:bg-primary-100"
            >
              <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Ask AI about this page</span>
            </Button>

            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setIsHistoryOpen(true)}
              className="h-8 gap-1.5 rounded-lg text-xs"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
            </Button>

            {canEdit && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void onDeleteToTrash()}
                className="h-8 gap-1.5 rounded-lg text-xs text-error-600 hover:bg-error-50 hover:text-error-700"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Delete to Trash</span>
              </Button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            {viewMode === "read" && (
              <h2 className="text-2xl font-bold tracking-tight text-neutral-900">{page.title}</h2>
            )}
            <div className="mt-1 flex flex-wrap items-center gap-3 text-xs text-neutral-500">
              <span className="inline-flex items-center gap-1">
                <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
                Updated {formatUpdatedAt(page.updatedAt)}
              </span>
              <span className="tabular-nums">v{page.version}</span>
            </div>
          </div>

          {canEdit && onSaveContent && (
            <div
              role="group"
              aria-label="Editor view mode"
              className="inline-flex items-center gap-0.5 rounded-lg border border-neutral-200 bg-neutral-100 p-0.5"
            >
              {[
                { id: "read", label: "Read", icon: Eye },
                { id: "edit", label: "Edit", icon: Edit3 },
                { id: "split", label: "Split", icon: Columns2 },
              ].map((item) => {
                const Icon = item.icon;
                const active = viewMode === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setViewMode(item.id as "read" | "edit" | "split")}
                    aria-pressed={active}
                    className={`inline-flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-medium transition ${
                      active
                        ? "bg-white text-neutral-900 shadow-2xs"
                        : "text-neutral-500 hover:text-neutral-800"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                    {item.label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {page.isPotentiallyStale && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900"
          >
            <div className="flex min-w-0 items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" aria-hidden="true" />
              <span>
                <strong>Possibly outdated ·</strong>{" "}
                {page.staleReason || "Linked work changed after this page was last updated."}
              </span>
            </div>

            {canEdit && (onRequestAiUpdate || onDismissStale) && (
              <div className="flex shrink-0 items-center gap-2">
                {onRequestAiUpdate && (
                  <Button
                    type="button"
                    size="sm"
                    disabled={isRequestingAiUpdate || isDismissingStale}
                    onClick={() => void onRequestAiUpdate()}
                    className="h-7 gap-1.5 rounded-lg bg-amber-600 px-2.5 text-xs font-semibold text-white hover:bg-amber-700"
                  >
                    {isRequestingAiUpdate ? (
                      <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                    ) : (
                      <Sparkles className="h-3 w-3" aria-hidden="true" />
                    )}
                    <span>Update with AI</span>
                  </Button>
                )}
                {onDismissStale && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={isRequestingAiUpdate || isDismissingStale}
                    onClick={() => void handleDismissStaleClick()}
                    className="h-7 rounded-lg border-amber-300 bg-white px-2.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Dismiss
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Body */}
      <div className="mt-6">
        {viewMode !== "read" && canEdit && onSaveContent ? (
          <WikiPageEditor
            page={page}
            allPages={allPages}
            mode={viewMode}
            onSave={onSaveContent}
            onSavingChange={setIsSavingLocal}
            onReloadLatest={onReloadLatest ?? (async () => undefined)}
          />
        ) : (
          <div className="relative space-y-3">
            {selectedText && (
              <div className="sticky top-2 z-20 flex justify-center">
                <WikiHighlightToolbar
                  selectedText={selectedText}
                  pageSlug={page.slug}
                  pageId={page.id}
                  boards={boards}
                  onAskAi={(snippet) => {
                    setSelectedText("");
                    window.getSelection()?.removeAllRanges();
                    onAskAiFromHighlight?.(snippet);
                  }}
                  onDismiss={() => {
                    setSelectedText("");
                    window.getSelection()?.removeAllRanges();
                  }}
                />
              </div>
            )}
            <div
              ref={readBodyRef}
              className="prose prose-sm max-w-none text-neutral-800"
              onMouseUp={handleReadSelection}
              onKeyUp={handleReadSelection}
              onClick={(event) => {
                const target = event.target as HTMLElement | null;
                const anchor = target?.closest("a[href^='#wiki-page:']") as HTMLAnchorElement | null;
                if (anchor) {
                  event.preventDefault();
                  const targetPageId = anchor.getAttribute("href")?.replace("#wiki-page:", "");
                  if (targetPageId) onOpenLinkedPage?.(targetPageId);
                }
              }}
            >
              {page.contentMarkdown.trim() ? (
                <SafeMarkdown content={renderedMarkdown} />
              ) : (
                <p className="text-sm italic text-neutral-400">This page has no content yet.</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Backlinks */}
      {page.backlinks && page.backlinks.length > 0 && (
        <footer className="mt-8 border-t border-neutral-100 pt-4">
          <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-neutral-600">
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            Backlinks ({page.backlinks.length})
          </div>
          <div className="flex flex-wrap gap-2">
            {page.backlinks.map((link) => (
              <button
                key={link.id}
                type="button"
                onClick={() => onOpenLinkedPage?.(link.sourcePageId)}
                className="rounded-lg border border-neutral-200 bg-neutral-50 px-2.5 py-1 text-xs font-medium text-neutral-700 hover:border-primary-300 hover:text-primary-700"
              >
                {link.title}
              </button>
            ))}
          </div>
        </footer>
      )}

      <WikiVersionHistoryDrawer
        isOpen={isHistoryOpen}
        workspaceId={workspaceId}
        pageId={page.id}
        currentContent={page.contentMarkdown}
        currentVersion={page.version}
        canEdit={canEdit}
        onClose={() => setIsHistoryOpen(false)}
        onRolledBack={(updated) => onRolledBack?.(updated)}
      />
    </article>
  );
};
