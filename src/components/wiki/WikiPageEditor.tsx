import * as React from "react";
import { AlertCircle, Check, Code2, Heading2, Link2, ListTodo, MessageSquareQuote, RefreshCw, Save, Hash } from "lucide-react";
import { toast } from "sonner";
import { ApiError } from "@/apis/client";
import { Button } from "@/components/ui/button";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { useAuthStore } from "@/stores/auth.store";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { WikiPageDetail, WikiPageSummary } from "@/types/wiki";

type SlashCommand = {
  id: string;
  label: string;
  description: string;
  snippet: string;
  icon: React.ComponentType<{ className?: string }>;
};

const SLASH_COMMANDS: SlashCommand[] = [
  {
    id: "heading",
    label: "/heading",
    description: "Insert a section heading",
    snippet: "## Section title\n",
    icon: Heading2,
  },
  {
    id: "checklist",
    label: "/checklist",
    description: "Insert a task checklist item",
    snippet: "- [ ] Task item\n",
    icon: ListTodo,
  },
  {
    id: "code",
    label: "/code",
    description: "Insert a fenced code block",
    snippet: "```ts\n\n```\n",
    icon: Code2,
  },
  {
    id: "callout",
    label: "/callout",
    description: "Insert a callout note",
    snippet: "> **Note:** ",
    icon: MessageSquareQuote,
  },
  {
    id: "card",
    label: "/card",
    description: "Reference a card key",
    snippet: "#CARD-",
    icon: Hash,
  },
];

const AUTO_SAVE_DEBOUNCE_MS = 1200;

export type WikiEditorSaveState = "idle" | "dirty" | "saved" | "conflict" | "error";

export interface WikiPageEditorProps {
  page: WikiPageDetail;
  allPages: WikiPageSummary[];
  mode: "edit" | "split";
  onSave: (payload: {
    version: number;
    title: string;
    contentMarkdown: string;
  }) => Promise<WikiPageDetail>;
  onSavingChange?: (isSaving: boolean) => void;
  onSaveStateChange?: (state: WikiEditorSaveState) => void;
  onFetchLatest?: () => Promise<WikiPageDetail | null>;
  onReloadLatest: () => Promise<void>;
}

type TriggerState =
  | { kind: "slash"; start: number; query: string }
  | { kind: "wikilink"; start: number; query: string }
  | null;

export const WikiPageEditor: React.FC<WikiPageEditorProps> = ({
  page,
  allPages,
  mode,
  onSave,
  onSavingChange,
  onSaveStateChange,
  onFetchLatest,
  onReloadLatest,
}) => {
  const currentUserId = useAuthStore((state) => state.user?.id ?? "anon");
  const draftKey = `nexora:wiki:draft:${currentUserId}:${page.workspaceId}:${page.id}`;

  const [title, setTitle] = React.useState(page.title);
  const [content, setContent] = React.useState(page.contentMarkdown);
  const [currentVersion, setCurrentVersion] = React.useState(page.version);
  const [isSaving, setIsSaving] = React.useState(false);
  const [saveState, setSaveState] = React.useState<WikiEditorSaveState>("idle");
  const [saveError, setSaveError] = React.useState<string | null>(null);
  const [conflictServerPage, setConflictServerPage] = React.useState<WikiPageDetail | null>(null);
  const [recoveredDraft, setRecoveredDraft] = React.useState<{ title: string; content: string } | null>(null);
  const [trigger, setTrigger] = React.useState<TriggerState>(null);
  const [activeIndex, setActiveIndex] = React.useState(0);

  const textareaRef = React.useRef<HTMLTextAreaElement>(null);
  const debounceTimerRef = React.useRef<number | null>(null);
  const lastSavedRef = React.useRef({ title: page.title, content: page.contentMarkdown });
  const currentVersionRef = React.useRef(page.version);
  const titleRef = React.useRef(title);
  const contentRef = React.useRef(content);
  const saveStateRef = React.useRef(saveState);
  const saveInFlightRef = React.useRef(false);
  const onSaveRef = React.useRef(onSave);
  currentVersionRef.current = currentVersion;
  titleRef.current = title;
  contentRef.current = content;
  saveStateRef.current = saveState;
  onSaveRef.current = onSave;

  React.useEffect(() => {
    onSaveStateChange?.(saveState);
  }, [saveState, onSaveStateChange]);

  // Check for recovered local draft when opening a page
  React.useEffect(() => {
    setTitle(page.title);
    setContent(page.contentMarkdown);
    setCurrentVersion(page.version);
    lastSavedRef.current = { title: page.title, content: page.contentMarkdown };
    setSaveState("idle");
    setSaveError(null);
    setConflictServerPage(null);
    setRecoveredDraft(null);
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const parsed = JSON.parse(raw) as { title?: unknown; content?: unknown; baseVersion?: unknown };
        if (typeof parsed.content !== "string") {
          localStorage.removeItem(draftKey);
        } else {
          const parsedTitle = typeof parsed.title === "string" ? parsed.title : page.title;
          if (parsed.content !== page.contentMarkdown || parsedTitle !== page.title) {
            setRecoveredDraft({ title: parsedTitle, content: parsed.content });
          }
        }
      }
    } catch {
      try {
        localStorage.removeItem(draftKey);
      } catch {
        // Ignore storage errors
      }
    }
    // Reset editor only when switching to a different page
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page.id]);

  // Persist unsaved draft to localStorage while dirty/conflict/error
  React.useEffect(() => {
    if (saveState !== "dirty" && saveState !== "conflict" && saveState !== "error") return;
    try {
      localStorage.setItem(
        draftKey,
        JSON.stringify({ title, content, baseVersion: currentVersionRef.current })
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [draftKey, title, content, saveState]);

  // Warn on browser close/refresh while unsaved edits exist
  React.useEffect(() => {
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      if (saveStateRef.current === "dirty" || saveInFlightRef.current) {
        event.preventDefault();
        event.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, []);

  React.useEffect(() => {
    if (page.version < currentVersionRef.current) return;
    if (page.version === currentVersionRef.current) return;
    if (
      page.title === lastSavedRef.current.title &&
      page.contentMarkdown === lastSavedRef.current.content
    ) {
      setCurrentVersion(page.version);
      return;
    }
    if (saveState === "dirty" || saveState === "conflict" || saveState === "error" || isSaving) {
      setSaveState("conflict");
      setConflictServerPage(page);
      setSaveError("This page changed elsewhere. Your draft is preserved; compare before saving.");
      return;
    }
    setTitle(page.title);
    setContent(page.contentMarkdown);
    setCurrentVersion(page.version);
    lastSavedRef.current = { title: page.title, content: page.contentMarkdown };
    setConflictServerPage(null);
    setSaveState("idle");
    setSaveError(null);
  }, [page, page.version, page.title, page.contentMarkdown, saveState, isSaving]);

  const performSave = React.useCallback(
    async (nextTitle: string, nextContent: string, versionToUse: number) => {
      const trimmedTitle = nextTitle.trim() || "Untitled page";
      if (
        trimmedTitle === lastSavedRef.current.title &&
        nextContent === lastSavedRef.current.content
      ) {
        return;
      }
      if (saveInFlightRef.current) return;
      saveInFlightRef.current = true;

      setIsSaving(true);
      onSavingChange?.(true);
      setSaveError(null);
      try {
        const updated = await onSave({
          version: versionToUse,
          title: trimmedTitle,
          contentMarkdown: nextContent,
        });
        currentVersionRef.current = updated.version;
        setCurrentVersion(updated.version);
        lastSavedRef.current = {
          title: updated.title,
          content: updated.contentMarkdown,
        };
        try {
          localStorage.removeItem(draftKey);
        } catch {
          // Ignore storage errors
        }
        setConflictServerPage(null);
        const hasNewerDraft =
          (titleRef.current.trim() || "Untitled page") !== updated.title ||
          contentRef.current !== updated.contentMarkdown;
        setSaveState(hasNewerDraft ? "dirty" : "saved");
        if (hasNewerDraft) {
          window.setTimeout(() => {
            void performSave(titleRef.current, contentRef.current, updated.version);
          }, 0);
        }
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setSaveState("conflict");
          setSaveError("This page was updated elsewhere. Compare before saving.");
          if (onFetchLatest) {
            void onFetchLatest()
              .then((latest) => {
                if (latest) setConflictServerPage(latest);
              })
              .catch(() => {
                // Keep existing conflict banner if latest fetch fails
              });
          }
        } else {
          setSaveState("error");
          setSaveError(getUserFacingApiError(err, "Failed to save changes."));
        }
      } finally {
        saveInFlightRef.current = false;
        setIsSaving(false);
        onSavingChange?.(false);
      }
    },
    [onSave, onSavingChange, onFetchLatest, draftKey]
  );

  React.useEffect(() => {
    if (saveState !== "dirty") return;
    if (debounceTimerRef.current !== null) {
      window.clearTimeout(debounceTimerRef.current);
    }
    debounceTimerRef.current = window.setTimeout(() => {
      void performSave(title, content, currentVersionRef.current);
    }, AUTO_SAVE_DEBOUNCE_MS);
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
    };
  }, [title, content, currentVersion, saveState, performSave]);

  // Flush pending dirty save immediately on unmount (Edit -> Read / page switch)
  React.useEffect(() => {
    return () => {
      if (debounceTimerRef.current !== null) {
        window.clearTimeout(debounceTimerRef.current);
      }
      if (saveStateRef.current === "dirty" && !saveInFlightRef.current) {
        const nextTitle = titleRef.current.trim() || "Untitled page";
        if (
          nextTitle !== lastSavedRef.current.title ||
          contentRef.current !== lastSavedRef.current.content
        ) {
          void onSaveRef.current({
            version: currentVersionRef.current,
            title: nextTitle,
            contentMarkdown: contentRef.current,
          });
        }
      }
    };
    // Run cleanup on unmount only
  }, []);

  const detectTrigger = (value: string, cursor: number): TriggerState => {
    const before = value.slice(0, cursor);
    const wikiMatch = before.match(/\[\[([a-zA-Z0-9_-]*)$/);
    if (wikiMatch) {
      return {
        kind: "wikilink",
        start: cursor - wikiMatch[0].length,
        query: wikiMatch[1] ?? "",
      };
    }
    const slashMatch = before.match(/(?:^|\s)(\/[a-z]*)$/);
    if (slashMatch) {
      return {
        kind: "slash",
        start: cursor - slashMatch[1].length,
        query: slashMatch[1].slice(1),
      };
    }
    return null;
  };

  const slashItems = React.useMemo(() => {
    if (trigger?.kind !== "slash") return [];
    const q = trigger.query.toLowerCase();
    return SLASH_COMMANDS.filter((cmd) => cmd.id.includes(q) || cmd.label.includes(q));
  }, [trigger]);

  const wikiItems = React.useMemo(() => {
    if (trigger?.kind !== "wikilink") return [];
    const q = trigger.query.toLowerCase();
    return allPages
      .filter(
        (p) =>
          p.id !== page.id &&
          (p.title.toLowerCase().includes(q) || p.slug.toLowerCase().includes(q))
      )
      .slice(0, 8);
  }, [trigger, allPages, page.id]);

  const activeItemsCount = trigger?.kind === "slash" ? slashItems.length : wikiItems.length;

  const insertText = (replacement: string) => {
    const el = textareaRef.current;
    if (!el || !trigger) return;
    const cursor = el.selectionStart ?? content.length;
    const next = content.slice(0, trigger.start) + replacement + content.slice(cursor);
    setContent(next);
    setSaveState("dirty");
    setTrigger(null);
    setActiveIndex(0);
    const nextCursor = trigger.start + replacement.length;
    window.requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(nextCursor, nextCursor);
    });
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "s") {
      event.preventDefault();
      if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
      void performSave(title, content, currentVersion);
      return;
    }

    if (!trigger || activeItemsCount === 0) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((idx) => (idx + 1) % activeItemsCount);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((idx) => (idx - 1 + activeItemsCount) % activeItemsCount);
    } else if (event.key === "Enter") {
      event.preventDefault();
      if (trigger.kind === "slash") {
        const chosen = slashItems[activeIndex];
        if (chosen) insertText(chosen.snippet);
      } else {
        const chosen = wikiItems[activeIndex];
        if (chosen) insertText(`[[${chosen.slug}]]`);
      }
    } else if (event.key === "Escape") {
      event.preventDefault();
      setTrigger(null);
    }
  };

  return (
    <div className="space-y-3">
      {recoveredDraft && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5 text-xs text-slate-700"
        >
          <span>Recovered unsaved local draft</span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                setTitle(recoveredDraft.title);
                setContent(recoveredDraft.content);
                setSaveState("dirty");
                setRecoveredDraft(null);
              }}
              className="h-7 rounded-md bg-[#2563EB] px-2.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              Keep draft
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setRecoveredDraft(null);
                try {
                  localStorage.removeItem(draftKey);
                } catch {
                  // Ignore storage errors
                }
              }}
              className="h-7 rounded-md border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-700 hover:bg-slate-100"
            >
              Discard draft
            </Button>
          </div>
        </div>
      )}

      {saveState === "conflict" && (() => {
        const serverSnapshot = conflictServerPage ?? page;
        return (
        <div
          role="alert"
          className="space-y-3 rounded-lg border border-amber-200 bg-amber-50/70 p-4 text-xs text-amber-900"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600" />
              This page was updated elsewhere (server v{serverSnapshot.version}). Compare before saving.
            </span>
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const clipboard = navigator.clipboard;
                  if (!clipboard?.writeText) {
                    toast.error("Clipboard is unavailable.");
                    return;
                  }
                  void clipboard.writeText(content).then(
                    () => toast.success("Draft copied."),
                    () => toast.error("Could not copy draft.")
                  );
                }}
                className="h-7 border-amber-300 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100"
              >
                Copy my draft
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  void performSave(title, content, serverSnapshot.version);
                }}
                className="h-7 border-amber-300 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100"
              >
                Keep my changes
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  try {
                    localStorage.removeItem(draftKey);
                  } catch {
                    // Ignore storage errors
                  }
                  setConflictServerPage(null);
                  setTitle(serverSnapshot.title);
                  setContent(serverSnapshot.contentMarkdown);
                  setCurrentVersion(serverSnapshot.version);
                  lastSavedRef.current = {
                    title: serverSnapshot.title,
                    content: serverSnapshot.contentMarkdown,
                  };
                  setSaveState("idle");
                  setSaveError(null);
                  void onReloadLatest();
                }}
                className="h-7 gap-1 border-amber-300 bg-white px-2.5 text-xs text-amber-900 hover:bg-amber-100"
              >
                <RefreshCw className="h-3 w-3" aria-hidden="true" />
                Load latest version
              </Button>
            </div>
          </div>

          <div className="grid gap-3 md:grid-cols-2">
            <div className="rounded-md border border-amber-200 bg-white p-2.5">
              <p className="mb-1 text-[11px] font-medium text-slate-600">Your draft</p>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-slate-800">
                {content}
              </pre>
            </div>
            <div className="rounded-md border border-amber-200 bg-white p-2.5">
              <p className="mb-1 text-[11px] font-medium text-slate-600">
                Latest server version v{serverSnapshot.version}
              </p>
              <pre className="max-h-36 overflow-auto whitespace-pre-wrap font-mono text-[11px] text-slate-800">
                {serverSnapshot.contentMarkdown}
              </pre>
            </div>
          </div>
        </div>
        );
      })()}

      {saveError && saveState !== "conflict" && (
        <p role="alert" className="text-xs font-medium text-error-600">
          {saveError}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2">
        <input
          type="text"
          value={title}
          onChange={(e) => {
            setTitle(e.target.value);
            if (saveState !== "conflict") setSaveState("dirty");
          }}
          aria-label="Wiki page title"
          className="min-w-0 flex-1 rounded-lg border border-transparent bg-transparent px-1 py-1 text-xl font-bold text-neutral-900 focus:border-neutral-300 focus:bg-white focus:outline-none"
        />
        <div className="flex items-center gap-2">
          <span className="text-[11px] text-neutral-400">
            {isSaving ? (
              "Saving…"
            ) : saveState === "saved" ? (
              <span className="inline-flex items-center gap-1 text-emerald-700">
                <Check className="h-3 w-3" aria-hidden="true" />
                Saved
              </span>
            ) : (
              "Type / for commands, [[ to link"
            )}
          </span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isSaving}
            onClick={() => {
              if (debounceTimerRef.current !== null) window.clearTimeout(debounceTimerRef.current);
              void performSave(title, content, currentVersion);
            }}
            className="h-7 gap-1 rounded-lg px-2.5 text-xs"
          >
            <Save className="h-3 w-3" aria-hidden="true" />
            Save
          </Button>
        </div>
      </div>

      <div
        className={`grid gap-4 ${mode === "split" ? "grid-cols-1 lg:grid-cols-2" : "grid-cols-1"}`}
      >
        <div className="relative">
          <textarea
            ref={textareaRef}
            aria-label="Wiki markdown editor"
            value={content}
            onChange={(e) => {
              const nextValue = e.target.value;
              setContent(nextValue);
              if (saveState !== "conflict") setSaveState("dirty");
              setTrigger(detectTrigger(nextValue, e.target.selectionStart ?? nextValue.length));
              setActiveIndex(0);
            }}
            onKeyDown={handleKeyDown}
            rows={16}
            placeholder="Write Markdown… Type / for blocks or [[ to link another wiki page."
            className="min-h-[340px] w-full resize-y rounded-xl border border-neutral-200 bg-neutral-50/40 p-4 font-mono text-xs leading-relaxed text-neutral-900 focus:border-primary-500 focus:bg-white focus:outline-none focus:ring-1 focus:ring-primary-500"
          />

          {trigger && activeItemsCount > 0 && (
            <div
              role="listbox"
              aria-label={trigger.kind === "slash" ? "Slash commands" : "Wiki page links"}
              className="absolute left-3 top-12 z-20 w-64 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-lg"
            >
              {trigger.kind === "slash"
                ? slashItems.map((cmd, idx) => {
                    const Icon = cmd.icon;
                    return (
                      <button
                        key={cmd.id}
                        type="button"
                        role="option"
                        aria-selected={idx === activeIndex}
                        onClick={() => insertText(cmd.snippet)}
                        className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                          idx === activeIndex
                            ? "bg-primary-50 text-primary-700"
                            : "text-neutral-700 hover:bg-neutral-50"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <div className="min-w-0">
                          <div className="font-semibold">{cmd.label}</div>
                          <div className="truncate text-[10px] text-neutral-500">
                            {cmd.description}
                          </div>
                        </div>
                      </button>
                    );
                  })
                : wikiItems.map((item, idx) => (
                    <button
                      key={item.id}
                      type="button"
                      role="option"
                      aria-selected={idx === activeIndex}
                      onClick={() => insertText(`[[${item.slug}]]`)}
                      className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs ${
                        idx === activeIndex
                          ? "bg-primary-50 text-primary-700"
                          : "text-neutral-700 hover:bg-neutral-50"
                      }`}
                    >
                      <Link2 className="h-3.5 w-3.5 shrink-0 text-neutral-400" aria-hidden="true" />
                      <div className="min-w-0">
                        <div className="truncate font-semibold">{item.title}</div>
                        <div className="truncate font-mono text-[10px] text-neutral-400">
                          {item.slug}
                        </div>
                      </div>
                    </button>
                  ))}
            </div>
          )}
        </div>

        {mode === "split" && (
          <div className="min-h-[340px] overflow-y-auto rounded-xl border border-neutral-200 bg-white p-4">
            <div className="prose prose-sm max-w-none text-neutral-800">
              {content.trim() ? (
                <SafeMarkdown content={content} />
              ) : (
                <p className="text-xs italic text-neutral-400">Live preview appears here.</p>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
