import * as React from "react";
import { Copy, Loader2, PlusSquare, Sparkles, X } from "lucide-react";
import { toast } from "sonner";
import { cardApi } from "@/apis/card.api";
import { listApi } from "@/apis/list.api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { KanbanList } from "@/types";

export interface WikiHighlightToolbarProps {
  selectedText: string;
  pageSlug: string;
  pageId: string;
  boards: Array<{ id: string; name: string }>;
  onAskAi: (snippet: string) => void;
  onDismiss: () => void;
}

export const WikiHighlightToolbar: React.FC<WikiHighlightToolbarProps> = ({
  selectedText,
  pageSlug,
  boards,
  onAskAi,
  onDismiss,
}) => {
  const [isCreateOpen, setIsCreateOpen] = React.useState(false);
  const [boardId, setBoardId] = React.useState(boards[0]?.id ?? "");
  const [lists, setLists] = React.useState<KanbanList[]>([]);
  const [listId, setListId] = React.useState("");
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (!isCreateOpen) return;
    const quoted = selectedText
      .trim()
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    setTitle(selectedText.trim().slice(0, 100));
    setDescription(`${quoted}\n\nFrom wiki: [[${pageSlug}]]`);
    setBoardId((current) => current || boards[0]?.id || "");
    // Intentionally exclude boardId/boards so switching boards doesn't wipe typed draft
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isCreateOpen, selectedText, pageSlug]);

  React.useEffect(() => {
    setBoardId((current) =>
      boards.some((b) => b.id === current) ? current : (boards[0]?.id ?? "")
    );
  }, [boards]);

  React.useEffect(() => {
    if (!isCreateOpen || !boardId) {
      setLists([]);
      setListId("");
      return;
    }
    let cancelled = false;
    void listApi
      .getBoardLists(boardId)
      .then((fetched) => {
        if (cancelled) return;
        const active = fetched.filter((l) => l.status === "ACTIVE");
        setLists(active);
        setListId(active[0]?.id ?? "");
      })
      .catch(() => {
        if (!cancelled) {
          setLists([]);
          setListId("");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [isCreateOpen, boardId]);

  const handleCopyQuote = async () => {
    const quoted = selectedText
      .trim()
      .split("\n")
      .map((line) => `> ${line}`)
      .join("\n");
    const formatted = `${quoted}\n\nFrom wiki: [[${pageSlug}]]`;
    try {
      await navigator.clipboard.writeText(formatted);
      toast.success("Quote copied to clipboard.");
    } catch {
      toast.error("Could not copy quote.");
    }
    onDismiss();
  };

  const handleCreateCard = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!boardId || !listId || !title.trim()) return;
    setIsSubmitting(true);
    try {
      await cardApi.createCard(listId, {
        title: title.trim(),
        description: description.trim() || null,
      });
      toast.success("Card created from wiki highlight.");
      setIsCreateOpen(false);
      onDismiss();
    } catch (err) {
      toast.error(getUserFacingApiError(err, "Failed to create card."));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label="Highlight actions"
        className="flex flex-wrap items-center gap-1 rounded-xl border border-neutral-200 bg-white p-1.5 shadow-md"
      >
        <button
          type="button"
          onClick={() => setIsCreateOpen(true)}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
        >
          <PlusSquare className="h-3.5 w-3.5 text-emerald-600" aria-hidden="true" />
          Create Card
        </button>
        <button
          type="button"
          onClick={() => {
            onAskAi(selectedText.trim());
            onDismiss();
          }}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-primary-700 hover:bg-primary-50"
        >
          <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          Ask AI
        </button>
        <button
          type="button"
          onClick={() => void handleCopyQuote()}
          className="inline-flex h-7 items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-neutral-700 hover:bg-neutral-100"
        >
          <Copy className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
          Copy quote
        </button>
        <button
          type="button"
          aria-label="Dismiss highlight toolbar"
          onClick={onDismiss}
          className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      {isCreateOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create card from highlight"
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/40 p-4 backdrop-blur-xs"
          onClick={() => setIsCreateOpen(false)}
        >
          <form
            onSubmit={(e) => void handleCreateCard(e)}
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md space-y-4 rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <h3 className="text-sm font-bold text-neutral-900">Create Card from Wiki</h3>
              <button
                type="button"
                aria-label="Close create card dialog"
                onClick={() => setIsCreateOpen(false)}
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-medium text-neutral-700">
                Board
                <select
                  value={boardId}
                  onChange={(e) => setBoardId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs"
                >
                  {boards.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-medium text-neutral-700">
                List
                <select
                  value={listId}
                  onChange={(e) => setListId(e.target.value)}
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2 text-xs"
                >
                  {lists.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <label className="block space-y-1 text-xs font-medium text-neutral-700">
              Card title
              <Input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                required
                className="h-9 text-xs"
              />
            </label>

            <label className="block space-y-1 text-xs font-medium text-neutral-700">
              Description
              <textarea
                rows={4}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-xs focus:border-primary-500 focus:outline-none"
              />
            </label>

            <div className="flex justify-end gap-2 pt-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsCreateOpen(false)}
                className="h-8 text-xs"
              >
                Cancel
              </Button>
              <Button
                type="submit"
                size="sm"
                disabled={isSubmitting || !listId || !title.trim()}
                className="h-8 bg-primary-600 text-xs text-white hover:bg-primary-700"
              >
                {isSubmitting && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Create card
              </Button>
            </div>
          </form>
        </div>
      )}
    </>
  );
};
