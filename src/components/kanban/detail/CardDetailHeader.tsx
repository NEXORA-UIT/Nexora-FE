import * as React from "react";
import {
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { MoreHorizontal, X, Link2, Trash2, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { buildCardShareUrl, copyTextToClipboard } from "@/utils/clipboard";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";
import type { KanbanCard } from "@/types";
import type { CardEditConflictModel } from "@/hooks/board/useCardEditConflict";

export interface CardDetailHeaderProps {
  card: KanbanCard;
  editModel: CardEditConflictModel;
  onDelete: (cardId: string) => Promise<void>;
  onClose: () => void;
}

export const CardDetailHeader: React.FC<CardDetailHeaderProps> = ({
  card,
  editModel,
  onDelete,
  onClose,
}) => {
  const [isEditingTitle, setIsEditingTitle] = React.useState(false);
  const [isUpdatingTitle, setIsUpdatingTitle] = React.useState(false);
  const [isConfirmingDelete, setIsConfirmingDelete] = React.useState(false);
  const [isDeleting, setIsDeleting] = React.useState(false);

  React.useEffect(() => {
    setIsEditingTitle(false);
  }, [card.id]);

  const { draft, isConflict, isSaving, latestSnapshot, saveTitle } = editModel;

  React.useEffect(() => {
    const title = draft.title.trim();
    if (
      isEditingTitle ||
      isConflict ||
      isSaving ||
      !title ||
      title === latestSnapshot.title
    ) {
      return;
    }
    void saveTitle().catch(() => undefined);
  }, [
    draft.title,
    isConflict,
    isSaving,
    latestSnapshot.title,
    saveTitle,
    isEditingTitle,
  ]);

  const handleCommitTitle = async () => {
    if (editModel.isConflict || editModel.isSaving) {
      setIsEditingTitle(false);
      return;
    }
    setIsEditingTitle(false);
    const trimmed = editModel.draft.title.trim();
    if (!trimmed || trimmed === editModel.latestSnapshot.title) {
      editModel.setTitle(editModel.latestSnapshot.title);
      return;
    }
    setIsUpdatingTitle(true);
    try {
      if (trimmed !== editModel.draft.title) editModel.setTitle(trimmed);
      await editModel.saveTitle();
    } catch {
      // The shared edit model keeps the draft and opens the comparison panel.
    } finally {
      setIsUpdatingTitle(false);
    }
  };

  const handleCopyLink = async () => {
    const shareUrl = card.boardId
      ? buildCardShareUrl(card.boardId, card.id)
      : window.location.href;
    const copied = await copyTextToClipboard(shareUrl);
    if (copied) {
      toast.success("Card link copied to clipboard");
    } else {
      toast.error("Failed to copy link");
    }
  };

  const handleConfirmDelete = async () => {
    setIsDeleting(true);
    try {
      await onDelete(card.id);
      setIsConfirmingDelete(false);
    } catch {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-3 pb-3">
      {/* Top Bar: Code Badge + Options + Close */}
      <div className="flex items-center justify-between">
        <span className="inline-flex items-center rounded-md border border-neutral-200/80 bg-neutral-100 px-2 py-0.5 font-mono text-xs font-semibold text-neutral-600">
          {card.code}
        </span>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={() => void handleCopyLink()}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-400 transition-[background-color,color] duration-150 ease-out hover:bg-neutral-100 hover:text-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-200"
            aria-label="Copy card link"
            title="Copy card link"
          >
            <Link2 className="h-4 w-4" />
          </button>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-200"
                aria-label="More card actions"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-44">
              <DropdownMenuItem onClick={handleCopyLink}>
                <Link2 className="h-3.5 w-3.5 text-neutral-500" />
                <span>Copy card link</span>
              </DropdownMenuItem>
              <DropdownMenuItem onClick={onClose}>
                <X className="h-3.5 w-3.5 text-neutral-500" />
                <span>Close panel</span>
              </DropdownMenuItem>
              <DropdownMenuSeparator />
              <DropdownMenuItem destructive onClick={() => setIsConfirmingDelete(true)}>
                <Trash2 className="h-3.5 w-3.5" />
                <span>Delete card</span>
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>

          <button
            type="button"
            onClick={onClose}
            className="flex h-10 w-10 items-center justify-center rounded-lg text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 focus:outline-none focus:ring-2 focus:ring-primary-500/20 active:bg-neutral-200"
            aria-label="Close card details"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* Editable Title */}
      <div className="relative">
        {isEditingTitle ? (
          <input
            type="text"
            value={editModel.draft.title}
            onChange={(e) => editModel.setTitle(e.target.value)}
            onBlur={() => void handleCommitTitle()}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                void handleCommitTitle();
              } else if (e.key === "Escape") {
                editModel.setTitle(editModel.latestSnapshot.title);
                setIsEditingTitle(false);
              }
            }}
            autoFocus
            aria-label="Card title"
            className="shadow-xs w-full rounded-lg border border-primary-500 bg-white px-2 py-1 text-lg font-semibold text-neutral-900 outline-none ring-2 ring-primary-500/20 sm:text-xl"
          />
        ) : (
          <div className="group flex items-start gap-2">
            <h2
              onClick={() => setIsEditingTitle(true)}
              className="-mx-2 flex-1 cursor-text rounded-lg px-2 py-1 text-lg font-semibold leading-snug text-neutral-900 transition-colors hover:bg-neutral-100 sm:text-xl"
              title="Click to edit title"
            >
              {editModel.draft.title}
            </h2>
            {isUpdatingTitle && (
              <Loader2 className="text-primary-600 mt-2 h-4 w-4 shrink-0 animate-spin" />
            )}
          </div>
        )}
      </div>

      {/* Lightweight Delete Confirmation Dialog */}
      <DialogRoot
        open={isConfirmingDelete}
        onOpenChange={(open) => {
          if (!open && isDeleting) return;
          setIsConfirmingDelete(open);
        }}
      >
        <DialogContent
          size="sm"
          aria-labelledby="delete-card-title"
          aria-describedby="delete-card-description"
          onEscapeKeyDown={(event) => {
            if (isDeleting) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (isDeleting) event.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle
              id="delete-card-title"
              className="text-base font-semibold text-neutral-900"
            >
              Delete card?
            </DialogTitle>
            <DialogDescription
              id="delete-card-description"
              className="mt-2 text-xs leading-relaxed text-neutral-600"
            >
              This will permanently remove the card from the Board. This action cannot be undone.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <button
              type="button"
              onClick={() => setIsConfirmingDelete(false)}
              disabled={isDeleting}
              className="rounded-lg border border-neutral-200 bg-white px-3.5 py-2 text-xs font-medium text-neutral-700 hover:bg-neutral-50 focus:outline-none focus:ring-2 focus:ring-primary-500/20 disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmDelete}
              disabled={isDeleting}
              className="hover:bg-error-700 inline-flex items-center gap-1.5 rounded-lg bg-error-600 px-3.5 py-2 text-xs font-medium text-white focus:outline-none focus:ring-2 focus:ring-error-500/20 disabled:opacity-50"
            >
              {isDeleting ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  <span>Deleting...</span>
                </>
              ) : (
                <span>Delete card</span>
              )}
            </button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </div>
  );
};
