import * as React from "react";
import { Check, Loader2, AlertCircle } from "lucide-react";
import type { KanbanCard } from "@/types";
import type { CardEditConflictModel } from "@/hooks/board/useCardEditConflict";

export interface CardDetailDescriptionProps {
  card: KanbanCard;
  editModel: CardEditConflictModel;
}

export const CardDetailDescription: React.FC<CardDetailDescriptionProps> = ({
  card,
  editModel,
}) => {
  const { draft, latestSnapshot, isConflict, isSaving, saveDescription } = editModel;
  const [saveStatus, setSaveStatus] = React.useState<
    "idle" | "unsaved" | "saving" | "saved" | "error"
  >("idle");
  const debounceTimerRef = React.useRef<NodeJS.Timeout | null>(null);
  const savedTimerRef = React.useRef<NodeJS.Timeout | null>(null);

  const commitSave = React.useCallback(async () => {
    if (isConflict || isSaving || draft.description === latestSnapshot.description) {
      setSaveStatus("idle");
      return;
    }
    setSaveStatus("saving");
    try {
      await saveDescription();
      setSaveStatus("saved");
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
      savedTimerRef.current = setTimeout(() => {
        setSaveStatus((previous) => (previous === "saved" ? "idle" : previous));
      }, 2000);
    } catch {
      setSaveStatus("error");
    }
  }, [draft.description, isConflict, isSaving, latestSnapshot.description, saveDescription]);

  React.useEffect(() => {
    if (editModel.isConflict || editModel.isSaving) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      return;
    }

    if (editModel.draft.description === editModel.latestSnapshot.description) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      return;
    }

    setSaveStatus((previous) => (previous === "saving" ? previous : "unsaved"));
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(() => void commitSave(), 1000);
    return () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    };
  }, [
    commitSave,
    editModel.draft.description,
    editModel.isConflict,
    editModel.isSaving,
    editModel.latestSnapshot.description,
  ]);

  React.useEffect(() => {
    setSaveStatus("idle");
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
  }, [card.id]);

  React.useEffect(
    () => () => {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    },
    []
  );

  const handleChange = (event: React.ChangeEvent<HTMLTextAreaElement>) => {
    const nextValue = event.target.value;
    editModel.setDescription(nextValue);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    if (nextValue === editModel.latestSnapshot.description) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      setSaveStatus("idle");
    } else {
      setSaveStatus("unsaved");
    }
  };

  const handleBlur = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (editModel.isConflict || editModel.isSaving) return;
    if (editModel.draft.description !== editModel.latestSnapshot.description) {
      void commitSave();
    }
  };

  return (
    <div className="space-y-2 border-b border-neutral-200 py-4">
      <div className="flex items-center justify-between">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          Description
        </h3>

        <div className="flex items-center gap-1.5 text-[11px]" aria-live="polite">
          {saveStatus === "unsaved" && <span className="text-neutral-400">Unsaved changes...</span>}
          {saveStatus === "saving" && (
            <span className="text-primary-600 inline-flex items-center gap-1 font-medium">
              <Loader2 className="h-3 w-3 animate-spin" />
              <span>Saving...</span>
            </span>
          )}
          {saveStatus === "saved" && (
            <span className="inline-flex items-center gap-1 font-medium text-emerald-600">
              <Check className="h-3 w-3" />
              <span>Auto-saved</span>
            </span>
          )}
          {saveStatus === "error" && (
            <span className="inline-flex items-center gap-1.5 font-medium text-error-600">
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Unable to save changes.</span>
              <button
                type="button"
                onClick={() => void commitSave()}
                className="rounded px-1.5 py-0.5 text-[11px] font-semibold text-error-700 underline underline-offset-2 hover:bg-error-50"
              >
                Retry
              </button>
            </span>
          )}
        </div>
      </div>

      <textarea
        value={editModel.draft.description}
        onChange={handleChange}
        onBlur={handleBlur}
        aria-label="Card description"
        placeholder="Add a detailed description for this task..."
        rows={4}
        className="w-full resize-y rounded-lg border border-neutral-200 bg-neutral-50/50 p-3 text-xs leading-relaxed text-neutral-800 transition-colors placeholder:text-neutral-400 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-2 focus:ring-primary-500/20"
      />
    </div>
  );
};
