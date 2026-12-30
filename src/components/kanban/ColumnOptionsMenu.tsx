import * as React from "react";
import {
  Archive,
  ArrowLeft,
  ArrowRight,
  Check,
  Loader2,
  MoreHorizontal,
  Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import type { KanbanList, ListCategory } from "@/types";

export interface ColumnOptionsMenuProps {
  list: KanbanList;
  allLists: KanbanList[];
  cardCount?: number;
  canMoveLeft: boolean;
  canMoveRight: boolean;
  onUpdateList: (
    listId: string,
    payload: { name?: string; category?: ListCategory }
  ) => Promise<void> | void;
  onMoveList: (listId: string, direction: "left" | "right") => Promise<void> | void;
  onArchiveList: (
    listId: string,
    payload?: { moveCardsToListId?: string; archiveCards?: boolean }
  ) => Promise<void> | void;
}

const CATEGORY_OPTIONS: { value: ListCategory; label: string }[] = [
  { value: "TODO", label: "To Do" },
  { value: "IN_PROGRESS", label: "In Progress" },
  { value: "DONE", label: "Done" },
];

export const ColumnOptionsMenu: React.FC<ColumnOptionsMenuProps> = ({
  list,
  allLists,
  cardCount,
  canMoveLeft,
  canMoveRight,
  onUpdateList,
  onMoveList,
  onArchiveList,
}) => {
  const [isEditOpen, setIsEditOpen] = React.useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = React.useState(false);
  const [name, setName] = React.useState(list.name);
  const [category, setCategory] = React.useState<ListCategory>(list.category);
  const [moveCardsToListId, setMoveCardsToListId] = React.useState<string>("");
  const [isSaving, setIsSaving] = React.useState(false);

  const otherLists = React.useMemo(
    () => allLists.filter((item) => item.id !== list.id),
    [allLists, list.id]
  );

  React.useEffect(() => {
    setName(list.name);
    setCategory(list.category);
  }, [list.name, list.category]);

  const effectiveCardCount = cardCount ?? list.cards.length;

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = name.trim();
    if (!cleanName) return;
    setIsSaving(true);
    try {
      await onUpdateList(list.id, { name: cleanName, category });
      setIsEditOpen(false);
    } catch {
      // Keep dialog open; caller displays the error toast.
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmArchive = async () => {
    setIsSaving(true);
    try {
      await onArchiveList(
        list.id,
        moveCardsToListId
          ? { moveCardsToListId }
          : { archiveCards: effectiveCardCount > 0 }
      );
      setIsArchiveOpen(false);
    } catch {
      // Keep dialog open; caller displays the error toast.
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <>
      <div className="relative" data-no-pan="true">
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="flex h-6.5 w-6.5 items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-800"
              title="Column options"
              aria-label="Column options"
            >
              <MoreHorizontal className="h-3.5 w-3.5" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuLabel>Column actions</DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => setIsEditOpen(true)}>
              <Pencil className="h-3.5 w-3.5" />
              Rename &amp; status
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canMoveLeft}
              onSelect={() => void onMoveList(list.id, "left")}
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Move left
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canMoveRight}
              onSelect={() => void onMoveList(list.id, "right")}
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Move right
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem
              destructive
              onSelect={() => {
                setMoveCardsToListId("");
                setIsArchiveOpen(true);
              }}
            >
              <Archive className="h-3.5 w-3.5" />
              Archive list
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      <DialogRoot open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-sm">
          <form onSubmit={handleSaveEdit}>
            <DialogHeader className="flex-col items-stretch gap-1.5">
              <DialogTitle>Edit column</DialogTitle>
              <DialogDescription>
                Update the column title and workflow status group.
              </DialogDescription>
            </DialogHeader>
            <DialogBody className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-700">
                  Column name
                </label>
                <input
                  type="text"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  className="h-9 w-full rounded-lg border border-neutral-200 px-3 text-sm focus:border-primary-500 focus:outline-none"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-medium text-neutral-700">
                  Status group
                </label>
                <div className="grid grid-cols-3 gap-2">
                  {CATEGORY_OPTIONS.map((opt) => (
                    <button
                      key={opt.value}
                      type="button"
                      onClick={() => setCategory(opt.value)}
                      className={`flex items-center justify-center gap-1 rounded-lg border px-2 py-2 text-xs font-medium transition-colors ${
                        category === opt.value
                          ? "border-primary-600 bg-primary-50 text-primary-700"
                          : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                      }`}
                    >
                      {category === opt.value && <Check className="h-3 w-3" />}
                      <span>{opt.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            </DialogBody>
            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsEditOpen(false)}
              >
                Cancel
              </Button>
              <Button type="submit" size="sm" disabled={!name.trim() || isSaving}>
                {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </DialogRoot>

      <DialogRoot open={isArchiveOpen} onOpenChange={setIsArchiveOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader className="flex-col items-stretch gap-1.5">
            <DialogTitle>Archive &ldquo;{list.name}&rdquo;?</DialogTitle>
            <DialogDescription>
              {effectiveCardCount > 0
                ? `This column currently has ${effectiveCardCount} card(s). Choose whether to move them to another column or archive them with the list.`
                : "This column will be moved to Archived Lists and can be restored anytime."}
            </DialogDescription>
          </DialogHeader>
          {effectiveCardCount > 0 && otherLists.length > 0 && (
            <DialogBody>
              <label className="mb-1.5 block text-xs font-medium text-neutral-700">
                Move cards to (optional)
              </label>
              <select
                value={moveCardsToListId}
                onChange={(e) => setMoveCardsToListId(e.target.value)}
                className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-800 focus:border-primary-500 focus:outline-none"
              >
                <option value="">Archive cards along with this list</option>
                {otherLists.map((target) => (
                  <option key={target.id} value={target.id}>
                    Move cards to {target.name}
                  </option>
                ))}
              </select>
            </DialogBody>
          )}
          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isSaving}
              onClick={() => setIsArchiveOpen(false)}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              size="sm"
              disabled={isSaving}
              onClick={handleConfirmArchive}
            >
              {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
              Archive list
            </Button>
          </DialogFooter>
        </DialogContent>
      </DialogRoot>
    </>
  );
};
