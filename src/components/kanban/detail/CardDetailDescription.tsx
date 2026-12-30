import * as React from "react";
import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import {
  Check,
  Loader2,
  AlertCircle,
  Bold,
  Italic,
  Code,
  ListChecks,
  Heading2,
  Eye,
  Pencil,
} from "lucide-react";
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
  const [mode, setMode] = React.useState<"write" | "preview">("write");
  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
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

  const insertMarkdown = (prefix: string, suffix = "", placeholder = "text") => {
    const textarea = textareaRef.current;
    const current = editModel.draft.description;
    if (!textarea) {
      editModel.setDescription(`${current}${prefix}${placeholder}${suffix}`);
      setSaveStatus("unsaved");
      return;
    }
    const start = textarea.selectionStart ?? current.length;
    const end = textarea.selectionEnd ?? current.length;
    const selected = current.slice(start, end) || placeholder;
    const nextValue = `${current.slice(0, start)}${prefix}${selected}${suffix}${current.slice(end)}`;
    editModel.setDescription(nextValue);
    setSaveStatus("unsaved");
    setMode("write");
    requestAnimationFrame(() => {
      textarea.focus();
      const cursorStart = start + prefix.length;
      textarea.setSelectionRange(cursorStart, cursorStart + selected.length);
    });
  };

  return (
    <div className="space-y-2 border-b border-neutral-200 py-4">
      <div className="flex items-center justify-between gap-2">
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

      {/* Minimal Markdown Toolbar + Write/Preview Toggle */}
      <div className="overflow-hidden rounded-lg border border-neutral-200 bg-white focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/20">
        <div className="flex items-center justify-between border-b border-neutral-100 bg-neutral-50/70 px-2 py-1">
          <div className="flex items-center gap-0.5">
            <button
              type="button"
              onClick={() => insertMarkdown("**", "**", "bold")}
              aria-label="Bold"
              title="Bold"
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Bold className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertMarkdown("*", "*", "italic")}
              aria-label="Italic"
              title="Italic"
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Italic className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertMarkdown("`", "`", "code")}
              aria-label="Inline code"
              title="Inline code"
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Code className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertMarkdown("## ", "", "Heading")}
              aria-label="Heading"
              title="Heading"
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <Heading2 className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => insertMarkdown("- [ ] ", "", "Task item")}
              aria-label="Checklist item"
              title="Checklist item"
              className="rounded p-1 text-neutral-500 hover:bg-neutral-200/70 hover:text-neutral-900"
            >
              <ListChecks className="h-3.5 w-3.5" />
            </button>
          </div>
          <div className="flex items-center gap-0.5 rounded-md bg-neutral-200/60 p-0.5 text-[11px]">
            <button
              type="button"
              onClick={() => setMode("write")}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors ${
                mode === "write"
                  ? "bg-white text-neutral-900 shadow-2xs"
                  : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              <Pencil className="h-3 w-3" />
              <span>Write</span>
            </button>
            <button
              type="button"
              onClick={() => setMode("preview")}
              className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-medium transition-colors ${
                mode === "preview"
                  ? "bg-white text-neutral-900 shadow-2xs"
                  : "text-neutral-500 hover:text-neutral-800"
              }`}
            >
              <Eye className="h-3 w-3" />
              <span>Preview</span>
            </button>
          </div>
        </div>

        {mode === "write" ? (
          <textarea
            ref={textareaRef}
            value={editModel.draft.description}
            onChange={handleChange}
            onBlur={handleBlur}
            aria-label="Card description"
            placeholder="Add a detailed description for this task..."
            rows={4}
            className="w-full resize-y border-0 bg-transparent p-3 text-xs leading-relaxed text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-0"
          />
        ) : (
          <div className="prose prose-xs max-w-none p-3 text-xs leading-relaxed text-neutral-800">
            {editModel.draft.description.trim() ? (
              <ReactMarkdown remarkPlugins={[remarkGfm]}>
                {editModel.draft.description}
              </ReactMarkdown>
            ) : (
              <p className="italic text-neutral-400">Nothing to preview yet.</p>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
