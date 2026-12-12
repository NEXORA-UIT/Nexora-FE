import * as React from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import type { CardEditDraft, CardEditSnapshot } from "@/hooks/board/useCardEditConflict";

export interface CardConflictPanelProps {
  draft: CardEditDraft;
  latestSnapshot: CardEditSnapshot;
  isSaving: boolean;
  saveError: string | null;
  onTitleChange: (title: string) => void;
  onDescriptionChange: (description: string) => void;
  onSave: () => void;
}

export const CardConflictPanel: React.FC<CardConflictPanelProps> = ({
  draft,
  latestSnapshot,
  isSaving,
  saveError,
  onTitleChange,
  onDescriptionChange,
  onSave,
}) => (
  <section
    aria-labelledby="card-conflict-title"
    className="space-y-4 rounded-xl border border-amber-300 bg-amber-50/70 p-4"
  >
    <div>
      <h3 id="card-conflict-title" className="text-sm font-semibold text-amber-950">
        This card changed elsewhere
      </h3>
      <p className="mt-1 text-xs text-amber-900">
        Compare your draft with the latest version. Your draft is safe; nothing will be saved until
        you choose Save.
      </p>
    </div>

    <div className="grid gap-4 md:grid-cols-2">
      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-700">
          Your version
        </h4>
        <label className="block space-y-1 text-xs font-medium text-neutral-700">
          <span>Title</span>
          <input
            aria-label="Your title"
            value={draft.title}
            onChange={(event) => onTitleChange(event.target.value)}
            className="w-full rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-sm font-normal"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-neutral-700">
          <span>Description</span>
          <textarea
            aria-label="Your description"
            value={draft.description}
            onChange={(event) => onDescriptionChange(event.target.value)}
            rows={5}
            className="w-full resize-y rounded-md border border-neutral-300 bg-white px-2.5 py-2 text-sm font-normal"
          />
        </label>
      </div>

      <div className="space-y-3">
        <h4 className="text-xs font-semibold uppercase tracking-wide text-neutral-700">
          Latest server version
        </h4>
        <label className="block space-y-1 text-xs font-medium text-neutral-700">
          <span>Title</span>
          <input
            aria-label="Latest server title"
            value={latestSnapshot.title}
            readOnly
            className="w-full rounded-md border border-neutral-200 bg-neutral-100 px-2.5 py-2 text-sm font-normal"
          />
        </label>
        <label className="block space-y-1 text-xs font-medium text-neutral-700">
          <span>Description</span>
          <textarea
            aria-label="Latest server description"
            value={latestSnapshot.description}
            readOnly
            rows={5}
            className="w-full resize-y rounded-md border border-neutral-200 bg-neutral-100 px-2.5 py-2 text-sm font-normal"
          />
        </label>
        <p className="text-[11px] text-neutral-500">Updated {latestSnapshot.updatedAt}</p>
      </div>
    </div>

    {saveError && (
      <p
        role="alert"
        className="text-error-700 inline-flex items-center gap-1.5 text-xs font-medium"
      >
        <AlertCircle className="h-3.5 w-3.5" aria-hidden="true" />
        {saveError} Review the latest version, then choose Save to try again.
      </p>
    )}

    <div className="flex justify-end">
      <button
        type="button"
        onClick={onSave}
        disabled={isSaving}
        className="inline-flex items-center gap-1.5 rounded-lg bg-primary-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-primary-700 disabled:cursor-wait disabled:opacity-60"
      >
        {isSaving ? (
          <>
            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            Saving
          </>
        ) : (
          "Save my version"
        )}
      </button>
    </div>
  </section>
);
