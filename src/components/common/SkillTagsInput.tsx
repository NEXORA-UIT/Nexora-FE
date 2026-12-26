import * as React from "react";
import { Plus, X } from "lucide-react";
import { SKILL_TAG_LIMITS } from "@/constants/domain-specialties";
import { cn } from "@/lib/utils";

export interface SkillTagsInputProps {
  id: string;
  label?: string;
  helperText?: string;
  placeholder?: string;
  value: string[];
  onChange: (nextSkills: string[]) => void;
  suggestions?: string[];
  maxItems?: number;
  maxLength?: number;
  disabled?: boolean;
  error?: string;
  className?: string;
}

export const SkillTagsInput: React.FC<SkillTagsInputProps> = ({
  id,
  label = "Skills",
  helperText,
  placeholder = "Type a skill and press Enter",
  value,
  onChange,
  suggestions = [],
  maxItems = SKILL_TAG_LIMITS.maxItems,
  maxLength = SKILL_TAG_LIMITS.maxLength,
  disabled = false,
  error,
  className,
}) => {
  const [draft, setDraft] = React.useState("");
  const [inlineError, setInlineError] = React.useState<string | null>(null);

  const normalizedSet = React.useMemo(
    () => new Set(value.map((item) => item.trim().toLocaleLowerCase())),
    [value]
  );

  const availableSuggestions = React.useMemo(
    () =>
      suggestions.filter((item) => {
        const key = item.trim().toLocaleLowerCase();
        return key.length > 0 && !normalizedSet.has(key);
      }),
    [suggestions, normalizedSet]
  );

  const addSkill = (raw: string): boolean => {
    const cleaned = raw.replace(/,+$/g, "").trim();
    if (!cleaned) {
      setInlineError(null);
      return false;
    }
    if (cleaned.length > maxLength) {
      setInlineError(`Each skill cannot exceed ${maxLength} characters.`);
      return false;
    }
    if (value.length >= maxItems) {
      setInlineError(`You can add at most ${maxItems} skills.`);
      return false;
    }
    if (normalizedSet.has(cleaned.toLocaleLowerCase())) {
      setInlineError(`"${cleaned}" is already added.`);
      return false;
    }

    setInlineError(null);
    onChange([...value, cleaned]);
    setDraft("");
    return true;
  };

  const removeSkill = (target: string) => {
    if (disabled) return;
    setInlineError(null);
    onChange(value.filter((item) => item !== target));
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Enter" || event.key === ",") {
      event.preventDefault();
      addSkill(draft);
    }
  };

  const displayedError = inlineError || error || null;

  return (
    <div className={cn("space-y-1.5", className)}>
      <div className="flex items-center justify-between gap-2">
        <label
          htmlFor={id}
          className="block text-xs font-medium text-neutral-700 dark:text-neutral-200 select-none"
        >
          {label}
        </label>
        <span className="text-[11px] text-neutral-400 tabular-nums">
          {value.length}/{maxItems}
        </span>
      </div>

      {value.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {value.map((skill) => (
            <span
              key={skill}
              className="inline-flex items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-neutral-50 dark:bg-neutral-800 px-2 py-1 text-xs font-medium text-neutral-800 dark:text-neutral-100"
            >
              <span>{skill}</span>
              <button
                type="button"
                aria-label={`Remove ${skill}`}
                disabled={disabled}
                onClick={() => removeSkill(skill)}
                className="rounded text-neutral-400 transition-colors hover:text-neutral-700 dark:hover:text-neutral-200 disabled:opacity-50"
              >
                <X className="h-3 w-3" aria-hidden="true" />
              </button>
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center gap-2">
        <input
          id={id}
          type="text"
          value={draft}
          disabled={disabled}
          placeholder={placeholder}
          onChange={(event) => {
            setDraft(event.target.value);
            if (inlineError) setInlineError(null);
          }}
          onKeyDown={handleKeyDown}
          aria-invalid={Boolean(displayedError)}
          className="h-9 min-w-0 flex-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-3 text-sm text-neutral-900 dark:text-neutral-100 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500 disabled:cursor-not-allowed disabled:bg-neutral-100/70 dark:disabled:bg-neutral-800/60"
        />
        <button
          type="button"
          disabled={disabled || !draft.trim()}
          onClick={() => addSkill(draft)}
          className="inline-flex h-9 shrink-0 items-center gap-1 rounded-md border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-neutral-900 px-2.5 text-xs font-medium text-neutral-700 dark:text-neutral-200 transition-colors hover:bg-neutral-50 dark:hover:bg-neutral-800 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          Add
        </button>
      </div>

      {displayedError && (
        <p role="alert" className="text-xs text-error-600 dark:text-error-400">
          {displayedError}
        </p>
      )}

      {helperText && !displayedError && (
        <p className="text-[11px] text-neutral-500 dark:text-neutral-400">
          {helperText}
        </p>
      )}

      {availableSuggestions.length > 0 && !disabled && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-[11px] text-neutral-400">Suggestions:</span>
          {availableSuggestions.map((suggestion) => (
            <button
              key={suggestion}
              type="button"
              onClick={() => addSkill(suggestion)}
              className="rounded-md border border-dashed border-neutral-300 dark:border-neutral-600 px-2 py-0.5 text-[11px] text-neutral-600 dark:text-neutral-300 transition-colors hover:border-primary-400 hover:text-primary-700 dark:hover:text-primary-300"
            >
              + {suggestion}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};
