import * as React from "react";
import { Check, Loader2, AlertCircle, Pencil } from "lucide-react";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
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
  const [isEditing, setIsEditing] = React.useState(false);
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
    setIsEditing(false);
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

  const handleChange = (nextValue: string) => {
    editModel.setDescription(nextValue);
    if (savedTimerRef.current) clearTimeout(savedTimerRef.current);
    if (nextValue === editModel.latestSnapshot.description) {
      if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
      setSaveStatus("idle");
    } else {
      setSaveStatus("unsaved");
    }
  };

  const flushAndSave = () => {
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    if (editModel.isConflict || editModel.isSaving) return;
    if (editModel.draft.description !== editModel.latestSnapshot.description) {
      void commitSave();
    }
  };

  const handleDoneEditing = () => {
    flushAndSave();
    setIsEditing(false);
  };

  return (
    <div className="space-y-2 border-b border-neutral-200 py-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
          Description
        </h3>

        <div className="flex items-center gap-2 text-[11px]" aria-live="polite">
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
            <span className="inline-flex items-center gap-1.5 font-medium text-rose-600">
              <AlertCircle className="h-3.5 w-3.5" />
              <span>Unable to save changes. Review the latest version below.</span>
            </span>
          )}

          {isEditing ? (
            <button
              type="button"
              onMouseDown={(event) => event.preventDefault()}
              onClick={handleDoneEditing}
              className="rounded-md border border-neutral-200 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-700 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100"
            >
              Done
            </button>
          ) : (
            <button
              type="button"
              onClick={() => setIsEditing(true)}
              aria-label="Edit description"
              className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-neutral-500 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-800"
            >
              <Pencil className="h-3 w-3" />
              <span>Edit</span>
            </button>
          )}
        </div>
      </div>

      {isEditing ? (
        <MarkdownEditor
          value={editModel.draft.description}
          onChange={handleChange}
          ariaLabel="Card description"
          placeholder="Add a detailed description for this task... (Markdown supported)"
          rows={5}
          maxLength={20000}
          autoFocus
          onSwitchToPreview={flushAndSave}
          onSaveShortcut={flushAndSave}
          onContainerBlur={flushAndSave}
        />
      ) : editModel.draft.description.trim() ? (
        <div
          onDoubleClick={() => setIsEditing(true)}
          title="Double-click or click Edit to modify"
          className="cursor-text rounded-lg border border-transparent bg-neutral-50/60 p-3 transition-[border-color,background-color] duration-150 ease-out hover:border-neutral-200 hover:bg-neutral-50"
        >
          <SafeMarkdown content={editModel.draft.description} />
        </div>
      ) : (
        <button
          type="button"
          onClick={() => setIsEditing(true)}
          className="w-full rounded-lg border border-dashed border-neutral-200 bg-neutral-50/40 p-3 text-left text-xs text-neutral-400 transition-[border-color,background-color,color] duration-150 ease-out hover:border-neutral-300 hover:bg-neutral-50 hover:text-neutral-600"
        >
          Add a detailed description for this task… (Markdown supported)
        </button>
      )}
    </div>
  );
};
