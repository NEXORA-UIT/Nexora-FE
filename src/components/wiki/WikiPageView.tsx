import * as React from "react";
import {
  AlertTriangle,
  Check,
  Clock3,
  Copy,
  Edit3,
  Eye,
  History,
  Loader2,
  MoreHorizontal,
  RefreshCw,
  Columns2,
  Sparkles,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { useAiCopilotStore } from "@/stores/ai-copilot.store";
import { WikiHighlightToolbar } from "./WikiHighlightToolbar";
import { WikiPageContextStrip } from "./WikiPageContextStrip";
import { WikiPageEditor, type WikiEditorSaveState } from "./WikiPageEditor";
import { WikiPermissionPicker } from "./WikiPermissionPicker";
import { slugifyHeading } from "./wiki-headings";
import { WikiTableOfContents } from "./WikiTableOfContents";
import { WikiVersionHistoryDrawer } from "./WikiVersionHistoryDrawer";
import type {
  UpdateWikiPageInput,
  WikiIndexStatus,
  WikiPageDetail,
  WikiPageSummary,
} from "@/types/wiki";

function getAiSyncInfo(status: WikiIndexStatus): {
  label: string;
  dotClass: string;
  textClass: string;
} {
  switch (status) {
    case "READY":
      return { label: "Synced with AI", dotClass: "bg-emerald-500", textClass: "text-slate-600" };
    case "QUEUED":
    case "INDEXING":
      return { label: "Syncing…", dotClass: "bg-sky-500", textClass: "text-slate-600" };
    case "FAILED":
      return { label: "Retry sync", dotClass: "bg-rose-500", textClass: "text-rose-700" };
    default:
      return { label: "Waiting", dotClass: "bg-slate-300", textClass: "text-slate-500" };
  }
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
  onFetchLatest?: () => Promise<WikiPageDetail | null>;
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
  onFetchLatest,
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
  const [editorSaveState, setEditorSaveState] = React.useState<WikiEditorSaveState>("idle");
  const [isHistoryOpen, setIsHistoryOpen] = React.useState(false);
  const [isMoreOpen, setIsMoreOpen] = React.useState(false);
  const [isRetryingIndex, setIsRetryingIndex] = React.useState(false);
  const [isDismissingStale, setIsDismissingStale] = React.useState(false);
  const [selectedText, setSelectedText] = React.useState("");
  const readBodyRef = React.useRef<HTMLDivElement | null>(null);
  const moreMenuRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    setViewMode("read");
    setIsSavingLocal(false);
    setIsMoreOpen(false);
    setSelectedText("");
  }, [page.id]);

  React.useEffect(() => {
    if (!isMoreOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (moreMenuRef.current && !moreMenuRef.current.contains(event.target as Node)) {
        setIsMoreOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsMoreOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [isMoreOpen]);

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

  const aiSync = getAiSyncInfo(page.indexStatus);

  const handleSelectTocHeading = (headingId: string) => {
    const container = readBodyRef.current;
    if (!container) return;
    const headings = Array.from(container.querySelectorAll<HTMLElement>("h1, h2, h3"));
    const target = headings.find(
      (el) => el.id === headingId || slugifyHeading(el.textContent || "") === headingId
    );
    if (target && typeof target.scrollIntoView === "function") {
      target.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  const handleCopyPageUrl = async () => {
    setIsMoreOpen(false);
    const url = `${window.location.origin}/knowledge/pages/${encodeURIComponent(page.id)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Page link copied.");
    } catch {
      toast.error("Could not copy link.");
    }
  };

  return (
    <article className="w-full">
      {/* Top Breadcrumb + Calm Action Bar */}
      <header className="space-y-4 border-b border-slate-200/80 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex min-w-0 flex-wrap items-center gap-1.5 text-xs text-slate-500">
            <span className="font-medium text-slate-700">{scopeLabel}</span>
            <span aria-hidden="true">/</span>
            <span className="truncate font-mono text-[11px] text-slate-400">{page.slug}</span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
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
              onClick={() => setIsHistoryOpen(true)}
              className="h-8 gap-1.5 rounded-md border-slate-200 text-xs font-medium text-slate-700 hover:bg-slate-50"
            >
              <History className="h-3.5 w-3.5" aria-hidden="true" />
              <span>History</span>
            </Button>

            {canEdit && onSaveContent && (
              <div
                role="group"
                aria-label="Editor view mode"
                className="inline-flex items-center gap-0.5 rounded-md border border-slate-200 bg-slate-100/80 p-0.5"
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
                      className={`inline-flex items-center gap-1 rounded px-2 py-1 text-xs transition-colors ${
                        active
                          ? "bg-white font-medium text-slate-900 shadow-2xs"
                          : "font-normal text-slate-500 hover:text-slate-800"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                      {item.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Overflow Menu (⋯) — Move to Trash lives safely inside */}
            <div ref={moreMenuRef} className="relative">
              <Button
                type="button"
                variant="outline"
                size="sm"
                aria-label="More page actions"
                aria-expanded={isMoreOpen}
                onClick={() => setIsMoreOpen((open) => !open)}
                className="h-8 w-8 rounded-md border-slate-200 p-0 text-slate-600 hover:bg-slate-50"
              >
                <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>

              {isMoreOpen && (
                <div
                  role="menu"
                  aria-label="Page actions"
                  className="absolute right-0 top-full z-30 mt-1 w-52 rounded-lg border border-slate-200 bg-white p-1 shadow-lg"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setIsMoreOpen(false);
                      useAiCopilotStore
                        .getState()
                        .openDrawerWithWikiContext({ pageId: page.id, title: page.title });
                    }}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <Sparkles className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Ask AI about this page
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => void handleCopyPageUrl()}
                    className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50"
                  >
                    <Copy className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                    Copy link
                  </button>
                  {canEdit && onReindex && (
                    <button
                      type="button"
                      role="menuitem"
                      disabled={isRetryingIndex}
                      onClick={() => {
                        setIsMoreOpen(false);
                        void handleRetryIndex();
                      }}
                      className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-slate-700 hover:bg-slate-50 disabled:opacity-50"
                    >
                      <RefreshCw className="h-3.5 w-3.5 text-slate-500" aria-hidden="true" />
                      Retry AI sync
                    </button>
                  )}
                  {canEdit && (
                    <>
                      <div className="my-1 border-t border-slate-100" />
                      <button
                        type="button"
                        role="menuitem"
                        onClick={() => {
                          setIsMoreOpen(false);
                          void onDeleteToTrash();
                        }}
                        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-left text-xs text-rose-600 hover:bg-rose-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        Move to Trash
                      </button>
                    </>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Single H1 + Two Separated Trust Dots + Freshness */}
        <div className="space-y-2">
          {viewMode === "read" && (
            <h1 className="text-2xl font-medium tracking-tight text-slate-900 sm:text-3xl">
              {page.title}
            </h1>
          )}

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-500">
            <span className="inline-flex items-center gap-1">
              <Clock3 className="h-3.5 w-3.5 text-slate-400" aria-hidden="true" />
              Updated {formatUpdatedAt(page.updatedAt)}
            </span>
            <span className="tabular-nums text-slate-400">v{page.version}</span>

            {/* Trust Dot 1: Save state */}
            <span className="inline-flex items-center gap-1.5 text-slate-600">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  isSavingLocal
                    ? "bg-sky-500"
                    : editorSaveState === "conflict" || editorSaveState === "error"
                      ? "bg-rose-500"
                      : editorSaveState === "dirty"
                        ? "bg-amber-500"
                        : "bg-emerald-500"
                }`}
              />
              {isSavingLocal
                ? "Saving…"
                : editorSaveState === "conflict"
                  ? "Conflict"
                  : editorSaveState === "error"
                    ? "Save failed"
                    : editorSaveState === "dirty"
                      ? "Unsaved changes"
                      : "Saved"}
            </span>

            {/* Trust Dot 2: AI Sync state */}
            {page.indexStatus === "FAILED" && canEdit && onReindex ? (
              <button
                type="button"
                title={statusTooltip}
                disabled={isRetryingIndex}
                onClick={() => void handleRetryIndex()}
                className={`inline-flex items-center gap-1.5 font-medium hover:underline disabled:opacity-50 ${aiSync.textClass}`}
              >
                <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${aiSync.dotClass}`} />
                {isRetryingIndex ? "Syncing…" : aiSync.label}
              </button>
            ) : (
              <span
                title={statusTooltip}
                className={`inline-flex items-center gap-1.5 ${aiSync.textClass}`}
              >
                {(page.indexStatus === "INDEXING" || page.indexStatus === "QUEUED") ? (
                  <Loader2 className="h-3 w-3 animate-spin text-sky-500" aria-hidden="true" />
                ) : (
                  <span aria-hidden="true" className={`h-1.5 w-1.5 rounded-full ${aiSync.dotClass}`} />
                )}
                {page.indexStatus === "FAILED" && !canEdit ? "Sync failed" : aiSync.label}
              </span>
            )}

            {/* Freshness / Verification Badge */}
            {page.isPotentiallyStale ? (
              <span className="inline-flex items-center gap-1.5 text-amber-700">
                <span aria-hidden="true" className="h-1.5 w-1.5 rounded-full bg-amber-500" />
                Needs review
              </span>
            ) : page.indexStatus === "READY" && page.contentMarkdown.trim().length > 0 ? (
              <span className="inline-flex items-center gap-1 text-slate-500">
                <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
                Up to date
              </span>
            ) : null}
          </div>
        </div>

        {page.isPotentiallyStale && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-amber-200 bg-amber-50/70 px-3.5 py-2.5 text-xs text-amber-900"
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
                    className="h-7 gap-1.5 rounded-md bg-amber-600 px-2.5 text-xs font-medium text-white hover:bg-amber-700"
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
                    className="h-7 rounded-md border-amber-300 bg-white px-2.5 text-xs font-medium text-amber-900 hover:bg-amber-100"
                  >
                    Dismiss
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </header>

      {/* Body + Sticky Right ToC */}
      <div className="mt-8">
        {viewMode !== "read" && canEdit && onSaveContent ? (
          <WikiPageEditor
            page={page}
            allPages={allPages}
            mode={viewMode}
            onSave={onSaveContent}
            onSavingChange={setIsSavingLocal}
            onSaveStateChange={setEditorSaveState}
            onFetchLatest={onFetchLatest}
            onReloadLatest={onReloadLatest ?? (async () => undefined)}
          />
        ) : (
          <div className="flex items-start justify-center gap-10">
            <div className="relative min-w-0 flex-1 max-w-[740px]">
              {selectedText && (
                <div className="sticky top-2 z-20 mb-3 flex justify-center">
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
                className="prose prose-sm max-w-none leading-relaxed text-slate-800"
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
                  <p className="text-sm italic text-slate-400">This page has no content yet.</p>
                )}
              </div>

              <WikiPageContextStrip
                markdown={page.contentMarkdown}
                backlinks={page.backlinks}
                onOpenLinkedPage={onOpenLinkedPage}
              />
            </div>

            <WikiTableOfContents
              markdown={page.contentMarkdown}
              activeAnchor={highlightAnchor}
              onSelectHeading={handleSelectTocHeading}
            />
          </div>
        )}
      </div>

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
