import React, { useState, useRef, useEffect } from "react";
import { Send, Square, GitBranch, BookOpen } from "lucide-react";
import { cn } from "@/lib/utils";

export interface ChatInputBarContextOptions {
  githubEnabled: boolean;
  kbEnabled: boolean;
}

export interface ChatInputBarProps {
  onSendMessage: (text: string, options?: ChatInputBarContextOptions) => void;
  onCancel?: () => void;
  isThinking?: boolean;
  initialValue?: string;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  githubEnabled?: boolean;
  onToggleGithub?: (enabled: boolean) => void;
  kbEnabled?: boolean;
  onToggleKb?: (enabled: boolean) => void;
}

export const ChatInputBar: React.FC<ChatInputBarProps> = ({
  onSendMessage,
  onCancel,
  isThinking = false,
  initialValue = "",
  placeholder = "Ask AI Copilot about this board...",
  className,
  disabled = false,
  githubEnabled: controlledGithub,
  onToggleGithub,
  kbEnabled: controlledKb,
  onToggleKb,
}) => {
  const [value, setValue] = useState(initialValue);
  const [localGithub, setLocalGithub] = useState(false);
  const [localKb, setLocalKb] = useState(true);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const githubEnabled = controlledGithub ?? localGithub;
  const kbEnabled = controlledKb ?? localKb;

  const handleToggleGithub = () => {
    const next = !githubEnabled;
    if (onToggleGithub) onToggleGithub(next);
    else setLocalGithub(next);
  };

  const handleToggleKb = () => {
    const next = !kbEnabled;
    if (onToggleKb) onToggleKb(next);
    else setLocalKb(next);
  };

  useEffect(() => {
    if (initialValue) {
      setValue(initialValue);
      textareaRef.current?.focus();
    }
  }, [initialValue]);

  // Auto-resize textarea height
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
      textareaRef.current.style.height = `${Math.min(textareaRef.current.scrollHeight, 120)}px`;
    }
  }, [value]);

  const handleSubmit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!value.trim() || isThinking || disabled) return;

    onSendMessage(value.trim(), { githubEnabled, kbEnabled });
    setValue("");

    if (textareaRef.current) {
      textareaRef.current.style.height = "auto";
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      handleSubmit();
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className={cn("border-t border-neutral-200 bg-white p-3", className)}
    >
      <div className="flex items-end gap-2 rounded-xl border border-neutral-200 bg-neutral-50 px-3 py-2 transition-[background-color,border-color,box-shadow] duration-150 ease-out focus-within:border-primary-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-primary-500/20">
        <textarea
          ref={textareaRef}
          value={value}
          onChange={(e) => setValue(e.target.value)}
          onKeyDown={handleKeyDown}
          placeholder={placeholder}
          disabled={disabled || isThinking}
          rows={1}
          aria-label="Message AI Assistant"
          className="max-h-[120px] flex-1 resize-none border-0 bg-transparent py-1 text-sm leading-relaxed text-neutral-800 placeholder:text-neutral-400 focus:outline-none focus:ring-0"
        />

        {isThinking && onCancel ? (
          <button
            type="button"
            onClick={onCancel}
            aria-label="Stop generating"
            title="Stop generating"
            className="shrink-0 cursor-pointer rounded-lg bg-rose-600 p-2 text-white shadow-xs transition-[background-color,transform] duration-150 ease-out hover:bg-rose-700 active:scale-[0.98]"
          >
            <Square className="h-4 w-4 fill-current" />
          </button>
        ) : (
          <button
            type="submit"
            disabled={!value.trim() || isThinking || disabled}
            aria-label="Send"
            className={cn(
              "shrink-0 rounded-lg p-2 transition-[background-color,color,transform] duration-150 ease-out",
              value.trim() && !isThinking && !disabled
                ? "cursor-pointer bg-primary-600 text-white shadow-xs hover:bg-primary-700 active:scale-95"
                : "cursor-not-allowed bg-neutral-200 text-neutral-400"
            )}
          >
            <Send className="h-4 w-4" />
          </button>
        )}
      </div>
      <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 px-1 text-[11px] text-neutral-400">
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            aria-pressed={githubEnabled}
            onClick={handleToggleGithub}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
              githubEnabled
                ? "border-primary-300 bg-primary-50 text-primary-700"
                : "border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800"
            )}
          >
            <GitBranch className="h-3 w-3" />
            <span>GitHub</span>
          </button>
          <button
            type="button"
            aria-pressed={kbEnabled}
            onClick={handleToggleKb}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-medium transition-colors",
              kbEnabled
                ? "border-primary-300 bg-primary-50 text-primary-700"
                : "border-neutral-200 bg-white text-neutral-500 hover:bg-neutral-50 hover:text-neutral-800"
            )}
          >
            <BookOpen className="h-3 w-3" />
            <span>KB Docs</span>
          </button>
        </div>
        <span className="hidden sm:inline">
          {isThinking
            ? "Streaming response... click Stop to cancel."
            : "Enter to send · Shift+Enter new line"}
        </span>
      </div>
    </form>
  );
};
