import * as React from "react";
import {
  Bold,
  CheckSquare,
  Code,
  Eye,
  Heading2,
  Italic,
  Link2,
  List,
  Pencil,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { applyMarkdownFormat, type MarkdownFormatAction } from "@/utils/markdown";
import { SafeMarkdown } from "./SafeMarkdown";

interface ToolbarItem {
  action: MarkdownFormatAction;
  label: string;
  icon: React.FC<{ className?: string }>;
}

const TOOLBAR_ITEMS: ReadonlyArray<ToolbarItem> = [
  { action: "bold", label: "Bold", icon: Bold },
  { action: "italic", label: "Italic", icon: Italic },
  { action: "code", label: "Code", icon: Code },
  { action: "heading", label: "Heading", icon: Heading2 },
  { action: "list", label: "Bullet list", icon: List },
  { action: "checklist", label: "Checklist", icon: CheckSquare },
  { action: "link", label: "Link", icon: Link2 },
];

export interface MarkdownEditorProps {
  id?: string;
  value: string;
  onChange: (nextValue: string) => void;
  ariaLabel: string;
  placeholder?: string;
  rows?: number;
  maxLength?: number;
  disabled?: boolean;
  autoFocus?: boolean;
  breaks?: boolean;
  defaultTab?: "write" | "preview";
  onSaveShortcut?: () => void;
  onSubmitShortcut?: () => void;
  onSwitchToPreview?: () => void;
  onContainerBlur?: (event: React.FocusEvent<HTMLDivElement>) => void;
  footerSlot?: React.ReactNode;
  className?: string;
}

export const MarkdownEditor: React.FC<MarkdownEditorProps> = ({
  id,
  value,
  onChange,
  ariaLabel,
  placeholder = "Write Markdown...",
  rows = 4,
  maxLength = 20000,
  disabled = false,
  autoFocus = false,
  breaks = false,
  defaultTab = "write",
  onSaveShortcut,
  onSubmitShortcut,
  onSwitchToPreview,
  onContainerBlur,
  footerSlot,
  className,
}) => {
  const [tab, setTab] = React.useState<"write" | "preview">(defaultTab);
  const textareaRef = React.useRef<HTMLTextAreaElement | null>(null);
  const containerRef = React.useRef<HTMLDivElement | null>(null);

  const handleFormat = (action: MarkdownFormatAction) => {
    if (disabled) return;
    const el = textareaRef.current;
    const start = el ? el.selectionStart : value.length;
    const end = el ? el.selectionEnd : value.length;
    const result = applyMarkdownFormat(value, start, end, action);
    onChange(result.nextValue);
    window.requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(result.selectionStart, result.selectionEnd);
    });
  };

  const handleSelectTab = (nextTab: "write" | "preview") => {
    if (nextTab === tab) return;
    if (nextTab === "preview") {
      onSwitchToPreview?.();
    }
    setTab(nextTab);
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.nativeEvent.isComposing) return;
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      if (onSaveShortcut) {
        event.preventDefault();
        onSaveShortcut();
      }
      return;
    }
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      if (onSubmitShortcut) {
        event.preventDefault();
        onSubmitShortcut();
      }
    }
  };

  const handleBlur = (event: React.FocusEvent<HTMLDivElement>) => {
    const nextFocus = event.relatedTarget as Node | null;
    if (nextFocus && containerRef.current?.contains(nextFocus)) {
      return;
    }
    onContainerBlur?.(event);
  };

  return (
    <div
      ref={containerRef}
      onBlur={handleBlur}
      onKeyDown={handleKeyDown}
      className={cn(
        "overflow-hidden rounded-lg border border-neutral-200 bg-white focus-within:border-primary-500 focus-within:ring-2 focus-within:ring-primary-500/15",
        className
      )}
    >
      {/* Tab Bar & Formatting Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 bg-neutral-50/80 px-2 py-1.5">
        <div role="tablist" aria-label="Editor mode" className="inline-flex items-center gap-1">
          <button
            type="button"
            role="tab"
            aria-selected={tab === "write"}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => handleSelectTab("write")}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-[background-color,color] duration-150 ease-out",
              tab === "write"
                ? "bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200"
                : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
            )}
          >
            <Pencil className="h-3 w-3" />
            <span>Write</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === "preview"}
            onMouseDown={(event) => event.preventDefault()}
            onClick={() => handleSelectTab("preview")}
            className={cn(
              "inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium transition-[background-color,color] duration-150 ease-out",
              tab === "preview"
                ? "bg-white text-neutral-900 shadow-sm ring-1 ring-neutral-200"
                : "text-neutral-500 hover:bg-neutral-100 hover:text-neutral-800"
            )}
          >
            <Eye className="h-3 w-3" />
            <span>Preview</span>
          </button>
        </div>

        {tab === "write" && (
          <div className="flex flex-wrap items-center gap-0.5" aria-label="Markdown toolbar">
            {TOOLBAR_ITEMS.map(({ action, label, icon: Icon }) => (
              <button
                key={action}
                type="button"
                disabled={disabled}
                aria-label={label}
                title={label}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => handleFormat(action)}
                className="flex h-7 w-7 items-center justify-center rounded-md text-neutral-500 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-200/70 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-40"
              >
                <Icon className="h-3.5 w-3.5" />
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Write / Preview Content */}
      {tab === "write" ? (
        <textarea
          ref={textareaRef}
          id={id}
          value={value}
          onChange={(event) => onChange(event.target.value)}
          aria-label={ariaLabel}
          placeholder={placeholder}
          rows={rows}
          maxLength={maxLength}
          disabled={disabled}
          autoFocus={autoFocus}
          className="block w-full resize-y border-0 bg-white p-3 text-xs leading-relaxed text-neutral-900 placeholder:text-neutral-400 focus:outline-none disabled:bg-neutral-50 disabled:opacity-70 sm:text-[13px]"
        />
      ) : (
        <div
          className="min-h-[96px] bg-white p-3"
          aria-label={`${ariaLabel} preview`}
        >
          {value.trim() ? (
            <SafeMarkdown content={value} breaks={breaks} />
          ) : (
            <p className="text-xs italic text-neutral-400">Nothing to preview yet.</p>
          )}
        </div>
      )}

      {footerSlot}
    </div>
  );
};
