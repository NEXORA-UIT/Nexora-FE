import * as React from "react";
import { AlertTriangle, Clock3, Link2, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { WikiPermissionPicker } from "./WikiPermissionPicker";
import type { UpdateWikiPageInput, WikiIndexStatus, WikiPageDetail } from "@/types/wiki";

const INDEX_STATUS_META: Record<WikiIndexStatus, { label: string; className: string }> = {
  IDLE: {
    label: "Not indexed",
    className: "border-neutral-200 bg-neutral-100 text-neutral-600",
  },
  QUEUED: {
    label: "Queued",
    className: "border-sky-200 bg-sky-50 text-sky-700",
  },
  INDEXING: {
    label: "Indexing",
    className: "border-sky-200 bg-sky-50 text-sky-700",
  },
  READY: {
    label: "Indexed",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  FAILED: {
    label: "Index failed",
    className: "border-error-200 bg-error-50 text-error-700",
  },
};

export interface WikiPageViewProps {
  page: WikiPageDetail;
  scopeLabel: string;
  canEdit: boolean;
  boards: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string; email?: string }>;
  onUpdatePermissions: (payload: UpdateWikiPageInput) => Promise<void>;
  onDeleteToTrash: () => Promise<void>;
  onOpenLinkedPage?: (pageId: string) => void;
}

function formatUpdatedAt(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently updated";
  return new Intl.DateTimeFormat("en", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

export const WikiPageView: React.FC<WikiPageViewProps> = ({
  page,
  scopeLabel,
  canEdit,
  boards,
  members,
  onUpdatePermissions,
  onDeleteToTrash,
  onOpenLinkedPage,
}) => {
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

          <div className="flex items-center gap-2">
            <WikiPermissionPicker
              page={page}
              canEdit={canEdit}
              boards={boards}
              members={members}
              onSave={onUpdatePermissions}
            />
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

        <h2 className="text-2xl font-bold tracking-tight text-neutral-900">{page.title}</h2>

        <div className="flex flex-wrap items-center gap-3 text-xs text-neutral-500">
          <span className="inline-flex items-center gap-1">
            <Clock3 className="h-3.5 w-3.5" aria-hidden="true" />
            Updated {formatUpdatedAt(page.updatedAt)}
          </span>
          <span>v{page.version}</span>
          <span
            className={`rounded-full border px-2 py-0.5 text-[11px] font-medium ${
              INDEX_STATUS_META[page.indexStatus]?.className ??
              "border-neutral-200 bg-neutral-100 text-neutral-600"
            }`}
          >
            {INDEX_STATUS_META[page.indexStatus]?.label ?? page.indexStatus}
          </span>
        </div>

        {page.isPotentiallyStale && (
          <div
            role="status"
            className="flex items-start gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-800"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <span>
              <strong>Potentially stale:</strong>{" "}
              {page.staleReason || "Linked work changed after this page was last updated."}
            </span>
          </div>
        )}
      </header>

      {/* Body */}
      <div className="mt-6 space-y-3 text-sm leading-6 max-w-none text-neutral-800">
        {page.contentMarkdown.trim() ? (
          <SafeMarkdown content={page.contentMarkdown} />
        ) : (
          <p className="text-sm italic text-neutral-400">This page has no content yet.</p>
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
    </article>
  );
};
