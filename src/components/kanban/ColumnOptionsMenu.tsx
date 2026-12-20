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
  const [isMenuOpen, setIsMenuOpen] = React.useState(false);
  const [isEditOpen, setIsEditOpen] = React.useState(false);
  const [isArchiveOpen, setIsArchiveOpen] = React.useState(false);
  const [name, setName] = React.useState(list.name);
  const [category, setCategory] = React.useState<ListCategory>(list.category);
  const [moveCardsToListId, setMoveCardsToListId] = React.useState<string>("");
  const [isSaving, setIsSaving] = React.useState(false);
  const menuContainerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!isMenuOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setIsMenuOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isMenuOpen]);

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
      <div ref={menuContainerRef} className="relative" data-no-pan="true">
        <button
          type="button"
          onClick={() => setIsMenuOpen((prev) => !prev)}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          className="h-6.5 w-6.5 flex items-center justify-center rounded-md text-neutral-500 transition-colors hover:bg-neutral-200/60 hover:text-neutral-800"
          title="Column options"
          aria-label="Column options"
        >
          <MoreHorizontal className="h-3.5 w-3.5" />
        </button>

        {isMenuOpen && (
          <div
            role="menu"
            className="absolute right-0 top-full z-40 mt-1 w-48 overflow-hidden rounded-xl border border-neutral-200/80 bg-white p-1 text-neutral-900 shadow-lg"
          >
            <div className="px-2.5 py-1.5 text-xs font-semibold text-neutral-900">
              Column actions
            </div>
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsMenuOpen(false);
                setIsEditOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
            >
              <Pencil className="h-3.5 w-3.5" />
              Rename &amp; status
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveLeft}
              onClick={() => {
                setIsMenuOpen(false);
                void onMoveList(list.id, "left");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-45"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              Move left
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={!canMoveRight}
              onClick={() => {
                setIsMenuOpen(false);
                void onMoveList(list.id, "right");
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:pointer-events-none disabled:opacity-45"
            >
              <ArrowRight className="h-3.5 w-3.5" />
              Move right
            </button>
            <div className="-mx-1 my-1 h-px bg-neutral-200/70" />
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setIsMenuOpen(false);
                setMoveCardsToListId("");
                setIsArchiveOpen(true);
              }}
              className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-xs font-medium text-red-600 transition-colors hover:bg-red-50 hover:text-red-700"
            >
              <Archive className="h-3.5 w-3.5" />
              Archive list
            </button>
          </div>
        )}
      </div>

      <DialogRoot open={isEditOpen} onOpenChange={setIsEditOpen}>
        <DialogContent className="max-w-sm">
          <form onSubmit={handleSaveEdit}>
            <DialogHeader>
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
                  className="h-9 w-full rounded-lg border border-neutral-200 px-3 text-sm focus:border-primary-500 focus:outline-hidden"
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
          <DialogHeader>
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
                className="h-9 w-full rounded-lg border border-neutral-200 bg-white px-3 text-sm text-neutral-800 focus:border-primary-500 focus:outline-hidden"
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
