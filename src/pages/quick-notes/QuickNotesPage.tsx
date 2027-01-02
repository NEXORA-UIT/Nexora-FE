import { useCreateIntent } from "@/hooks/useCreateIntent";
import * as React from "react";
import { useNavigate } from "react-router-dom";
import { format, parseISO } from "date-fns";
import { ArrowRight, Check, Loader2, Pencil, Plus, RefreshCw, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";
import { PageHeader } from "@/components/ui/PageHeader";
import { SafeMarkdown } from "@/components/ui/SafeMarkdown";
import { useQuickNotes } from "@/hooks";
import { getBoardDetailRoute } from "@/constants/routes";
import { getUserFacingApiError } from "@/utils/api-error-message";

export const QuickNotesPage: React.FC = () => {
  const navigate = useNavigate();
  const {
    workspace,
    notes,
    boards,
    lists,
    isLoading,
    error,
    reload,
    loadBoardLists,
    create,
    update,
    remove,
    convert,
  } = useQuickNotes();
  const [draft, setDraft] = React.useState("");
  const [editingNoteIds, setEditingNoteIds] = React.useState<Record<string, boolean>>({});
  const [editingContents, setEditingContents] = React.useState<Record<string, string>>({});
  const [confirmDiscardNoteId, setConfirmDiscardNoteId] = React.useState<string | null>(null);
  const [openConvertNoteId, setOpenConvertNoteId] = React.useState<string | null>(null);
  const [convertBoardId, setConvertBoardId] = React.useState("");
  const [convertListId, setConvertListId] = React.useState("");
  const [savingId, setSavingId] = React.useState<string | null>(null);
  const [justSavedId, setJustSavedId] = React.useState<string | null>(null);
  const [deleteTargetNoteId, setDeleteTargetNoteId] = React.useState<string | null>(null);
  const popoverRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    if (!workspace?.id) {
      setConvertBoardId("");
      setConvertListId("");
      setOpenConvertNoteId(null);
      return;
    }
    if (convertBoardId && !boards.some((board) => board.id === convertBoardId)) {
      setConvertBoardId("");
      setConvertListId("");
    }
  }, [workspace?.id, boards, convertBoardId]);

  React.useEffect(() => {
    if (!openConvertNoteId || !convertBoardId) return;
    if (lists.length === 0) {
      void loadBoardLists(convertBoardId).catch(() => undefined);
    }
  }, [openConvertNoteId, convertBoardId, lists.length, loadBoardLists]);

  React.useEffect(() => {
    if (convertListId && !lists.some((list) => list.id === convertListId)) {
      setConvertListId("");
    }
  }, [lists, convertListId]);

  const hasUnsavedChanges = React.useMemo(() => {
    if (draft.trim().length > 0) return true;
    return notes.some((note) => {
      const edited = editingContents[note.id];
      return edited !== undefined && edited !== note.content;
    });
  }, [draft, editingContents, notes]);

  React.useEffect(() => {
    if (!hasUnsavedChanges) return;
    const handleBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [hasUnsavedChanges]);

  React.useEffect(() => {
    if (!openConvertNoteId) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpenConvertNoteId(null);
    };
    const handleMouseDown = (event: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(event.target as Node)) {
        setOpenConvertNoteId(null);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleMouseDown);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleMouseDown);
    };
  }, [openConvertNoteId]);

  const submitNewNote = async () => {
    const content = draft.trim();
    if (!content || savingId === "new") return;
    setSavingId("new");
    try {
      await create(content);
      setDraft("");
      toast.success("Quick note saved.");
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not save the note."));
    } finally {
      setSavingId(null);
    }
  };

  useCreateIntent("note",true,()=>document.getElementById("quick-note-draft")?.focus());
  const handleCreate = async (event: React.FormEvent) => {
    event.preventDefault();
    await submitNewNote();
  };

  const handleSaveNote = async (noteId: string, originalContent: string) => {
    const raw = editingContents[noteId] ?? originalContent;
    const trimmed = raw.trim();
    if (!trimmed || savingId === noteId) return;
    if (trimmed === originalContent) {
      setEditingNoteIds((current) => ({ ...current, [noteId]: false }));
      setEditingContents((current) => {
        const next = { ...current };
        delete next[noteId];
        return next;
      });
      return;
    }
    setSavingId(noteId);
    try {
      await update(noteId, trimmed);
      setEditingContents((current) => {
        const next = { ...current };
        delete next[noteId];
        return next;
      });
      setEditingNoteIds((current) => ({ ...current, [noteId]: false }));
      setConfirmDiscardNoteId((current) => (current === noteId ? null : current));
      setJustSavedId(noteId);
      window.setTimeout(() => {
        setJustSavedId((current) => (current === noteId ? null : current));
      }, 2000);
      toast.success("Note updated.");
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not update the note."));
    } finally {
      setSavingId(null);
    }
  };

  const handleCancelEdit = (noteId: string, originalContent: string) => {
    const current = editingContents[noteId];
    const isDirty = current !== undefined && current !== originalContent;
    if (isDirty) {
      setConfirmDiscardNoteId(noteId);
      return;
    }
    setEditingNoteIds((prev) => ({ ...prev, [noteId]: false }));
    setEditingContents((prev) => {
      const next = { ...prev };
      delete next[noteId];
      return next;
    });
  };

  const handleDiscardEdit = (noteId: string) => {
    setConfirmDiscardNoteId(null);
    setEditingNoteIds((prev) => ({ ...prev, [noteId]: false }));
    setEditingContents((prev) => {
      const next = { ...prev };
      delete next[noteId];
      return next;
    });
  };

  const handleBoardChange = async (boardId: string) => {
    setConvertBoardId(boardId);
    setConvertListId("");
    try {
      if (boardId) await loadBoardLists(boardId);
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not load the Board lists."));
    }
  };

  const handleToggleConvertPopover = (noteId: string) => {
    setOpenConvertNoteId((current) => (current === noteId ? null : noteId));
  };

  const handleConvertConfirm = async (noteId: string) => {
    if (!convertBoardId || !convertListId || !lists.some((list) => list.id === convertListId)) {
      return;
    }
    setSavingId(noteId);
    try {
      const result = await convert(noteId, convertBoardId, convertListId);
      setOpenConvertNoteId(null);
      toast.success("Note converted to a Card.");
      navigate(getBoardDetailRoute(result.card.boardId));
    } catch (cause) {
      toast.error(getUserFacingApiError(cause, "Could not convert the note."));
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <PageHeader
        title="Quick notes"
        description="Capture personal ideas in Markdown and convert them into Cards when ready."
        eyebrow="Personal workspace"
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => void reload()}
            disabled={isLoading}
            aria-label="Refresh notes"
          >
            <RefreshCw className={`h-4 w-4 ${isLoading ? "animate-spin" : ""}`} />
          </Button>
        }
      />

      <section className="flex flex-col gap-4 rounded-2xl border border-blue-100 bg-gradient-to-r from-blue-50 via-white to-cyan-50 p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-blue-700">
            {workspace?.name ?? "Personal notes"}
          </p>
          <p className="mt-1 text-sm text-slate-600">
            Keep quick thoughts here, then convert any note into a Board Card via its popover.
          </p>
        </div>
        <span className="inline-flex shrink-0 items-center gap-2 rounded-xl border border-white bg-white/80 px-3 py-2 text-xs font-semibold text-slate-700 shadow-sm">
          <span className="text-lg tabular-nums text-blue-700">{notes.length}</span>{" "}
          {notes.length === 1 ? "note" : "notes"}
        </span>
      </section>

      <form
        onSubmit={(event) => void handleCreate(event)}
        className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
      >
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="quick-note-draft" className="block text-xs font-semibold text-neutral-700">
            New note
          </label>
          <span className="text-[11px] text-neutral-400">Markdown · Ctrl+S to save</span>
        </div>
        <MarkdownEditor
          id="quick-note-draft"
          value={draft}
          onChange={setDraft}
          ariaLabel="New note"
          breaks
          maxLength={20000}
          rows={4}
          placeholder="Capture an idea, a reminder, or something you may turn into a Card…"
          onSaveShortcut={() => void submitNewNote()}
        />
        <div className="flex justify-end">
          <Button type="submit" disabled={!draft.trim() || savingId === "new"}>
            {savingId === "new" ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Plus className="h-4 w-4" />
            )}
            Save note
          </Button>
        </div>
      </form>

      {isLoading ? (
        <p
          role="status"
          className="rounded-xl border border-neutral-200 bg-white p-8 text-center text-sm text-neutral-500"
        >
          Loading notes…
        </p>
      ) : error ? (
        <div
          role="alert"
          className="rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm"
        >
          <p className="text-sm font-semibold text-rose-800">{error}</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="mt-4"
            onClick={() => void reload()}
          >
            Try again
          </Button>
        </div>
      ) : notes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center text-sm text-slate-500">
          <p className="font-semibold text-slate-800">You do not have any notes yet.</p>
          <p className="mt-1 text-xs">Start with a thought or reminder in the editor above.</p>
        </div>
      ) : (
        <div className="space-y-3">
          {notes.map((note) => {
            const isConverted = Boolean(note.convertedAt || note.convertedCardId);
            const isEditing = !isConverted && Boolean(editingNoteIds[note.id]);
            const content = editingContents[note.id] ?? note.content;
            const isDirty = isEditing && content !== note.content;
            const isPopoverOpen = openConvertNoteId === note.id;

            return (
              <article
                key={note.id}
                className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
              >
                <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-neutral-500">
                  <div className="flex items-center gap-2">
                    <span>Updated {format(parseISO(note.updatedAt), "MMM d, yyyy h:mm a")}</span>
                    {isDirty && (
                      <span className="rounded-full bg-amber-50 px-2 py-0.5 text-[10px] font-medium text-amber-700 ring-1 ring-amber-200">
                        Unsaved
                      </span>
                    )}
                    {justSavedId === note.id && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-600">
                        <Check className="h-3 w-3" />
                        Saved
                      </span>
                    )}
                  </div>
                  {isConverted && note.convertedCardId && (
                    <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-medium text-emerald-700">
                      Converted to Card
                    </span>
                  )}
                </div>

                {isEditing ? (
                  <MarkdownEditor
                    value={content}
                    onChange={(nextValue) =>
                      setEditingContents((current) => ({ ...current, [note.id]: nextValue }))
                    }
                    ariaLabel="Note content"
                    breaks
                    maxLength={20000}
                    rows={Math.min(10, Math.max(4, content.split("\n").length + 1))}
                    disabled={savingId === note.id}
                    autoFocus
                    onSaveShortcut={() => void handleSaveNote(note.id, note.content)}
                  />
                ) : (
                  <div
                    onDoubleClick={() => {
                      if (!isConverted) {
                        setEditingNoteIds((prev) => ({ ...prev, [note.id]: true }));
                      }
                    }}
                    className="rounded-lg bg-neutral-50/70 p-3.5"
                  >
                    <SafeMarkdown content={note.content} breaks />
                  </div>
                )}

                {confirmDiscardNoteId === note.id && (
                  <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-800">
                    <span>Discard unsaved edits to this note?</span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => setConfirmDiscardNoteId(null)}
                      >
                        Keep editing
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleDiscardEdit(note.id)}
                      >
                        Discard
                      </Button>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-end gap-2">
                  {isEditing ? (
                    <>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={savingId === note.id}
                        onClick={() => handleCancelEdit(note.id, note.content)}
                      >
                        Cancel
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        disabled={savingId === note.id || !content.trim()}
                        onClick={() => void handleSaveNote(note.id, note.content)}
                      >
                        {savingId === note.id && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                        Save changes
                      </Button>
                    </>
                  ) : (
                    !isConverted && (
                      <>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setEditingNoteIds((prev) => ({ ...prev, [note.id]: true }))
                          }
                        >
                          <Pencil className="h-3.5 w-3.5" /> Edit
                        </Button>

                        <div className="relative" ref={isPopoverOpen ? popoverRef : null}>
                          <Button
                            type="button"
                            size="sm"
                            aria-expanded={isPopoverOpen}
                            disabled={!workspace || boards.length === 0 || savingId === note.id}
                            onClick={() => handleToggleConvertPopover(note.id)}
                          >
                            Convert to Card <ArrowRight className="h-3.5 w-3.5" />
                          </Button>

                          {isPopoverOpen && (
                            <div
                              role="dialog"
                              aria-label="Convert note to Card"
                              className="absolute right-0 z-30 mt-2 w-72 space-y-3 rounded-xl border border-neutral-200 bg-white p-3.5 text-left shadow-lg"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <div>
                                  <h3 className="text-xs font-semibold text-neutral-900">
                                    Convert to Card
                                  </h3>
                                  <p className="text-[11px] text-neutral-500">
                                    {workspace?.name ?? "Select target Board & List"}
                                  </p>
                                </div>
                                <button
                                  type="button"
                                  aria-label="Close convert popover"
                                  onClick={() => setOpenConvertNoteId(null)}
                                  className="rounded-md p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
                                >
                                  <X className="h-3.5 w-3.5" />
                                </button>
                              </div>

                              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                                <span>Board</span>
                                <select
                                  aria-label="Target board"
                                  value={convertBoardId}
                                  onChange={(event) => void handleBoardChange(event.target.value)}
                                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs font-normal text-neutral-900"
                                >
                                  <option value="">Select a Board</option>
                                  {boards.map((board) => (
                                    <option key={board.id} value={board.id}>
                                      {board.name}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <label className="block space-y-1 text-xs font-medium text-neutral-700">
                                <span>List</span>
                                <select
                                  aria-label="Target list"
                                  value={
                                    lists.some((list) => list.id === convertListId)
                                      ? convertListId
                                      : ""
                                  }
                                  onChange={(event) => setConvertListId(event.target.value)}
                                  disabled={!convertBoardId || lists.length === 0}
                                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs font-normal text-neutral-900 disabled:bg-neutral-50"
                                >
                                  <option value="">Select a List</option>
                                  {lists.map((list) => (
                                    <option key={list.id} value={list.id}>
                                      {list.name}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <div className="flex justify-end gap-2 pt-1">
                                <Button
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  onClick={() => setOpenConvertNoteId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={
                                    !convertBoardId ||
                                    !convertListId ||
                                    !lists.some((list) => list.id === convertListId) ||
                                    savingId === note.id
                                  }
                                  onClick={() => void handleConvertConfirm(note.id)}
                                >
                                  {savingId === note.id && (
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                                  )}
                                  Convert
                                </Button>
                              </div>
                            </div>
                          )}
                        </div>

                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={savingId === note.id}
                          aria-label="Delete note"
                          onClick={() => setDeleteTargetNoteId(note.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> Delete
                        </Button>
                      </>
                    )
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteTargetNoteId !== null}
        onOpenChange={(open) => {
          if (!open) setDeleteTargetNoteId(null);
        }}
        title="Delete this note?"
        description="This quick note will be permanently removed."
        confirmLabel="Delete"
        variant="destructive"
        isLoading={deleteTargetNoteId !== null && savingId === deleteTargetNoteId}
        onConfirm={async () => {
          if (!deleteTargetNoteId) return;
          const targetId = deleteTargetNoteId;
          setSavingId(targetId);
          try {
            await remove(targetId);
            toast.success("Note deleted.");
          } catch (cause) {
            toast.error(getUserFacingApiError(cause, "Could not delete the note."));
          } finally {
            setSavingId(null);
          }
        }}
      />
    </div>
  );
};
