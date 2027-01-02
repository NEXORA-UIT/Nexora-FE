import * as React from "react";
import { ArchiveRestore, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { listApi } from "@/apis/list.api";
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
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { KanbanList } from "@/types";

export interface ArchivedListsModalProps {
  boardId: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onRestored: () => Promise<void> | void;
}

export const ArchivedListsModal: React.FC<ArchivedListsModalProps> = ({
  boardId,
  open,
  onOpenChange,
  onRestored,
}) => {
  const [archivedLists, setArchivedLists] = React.useState<KanbanList[]>([]);
  const [isLoading, setIsLoading] = React.useState(false);
  const [restoringId, setRestoringId] = React.useState<string | null>(null);

  const loadArchived = React.useCallback(async () => {
    setIsLoading(true);
    try {
      const lists = await listApi.getBoardLists(boardId, { includeArchived: true });
      setArchivedLists(lists.filter((item) => item.status === "ARCHIVED"));
    } catch (error) {
      toast.error(getUserFacingApiError(error, "Failed to load archived lists"));
    } finally {
      setIsLoading(false);
    }
  }, [boardId]);

  React.useEffect(() => {
    if (open) {
      void loadArchived();
    }
  }, [open, loadArchived]);

  const handleRestore = async (list: KanbanList) => {
    setRestoringId(list.id);
    try {
      await listApi.restoreList(list.id);
      toast.success(`Restored "${list.name}"`);
      setArchivedLists((prev) => prev.filter((item) => item.id !== list.id));
      await onRestored();
    } catch (error) {
      toast.error(getUserFacingApiError(error, "Failed to restore list"));
    } finally {
      setRestoringId(null);
    }
  };

  return (
    <DialogRoot open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader className="flex-col items-stretch gap-1.5">
          <DialogTitle>Archived lists</DialogTitle>
          <DialogDescription>
            Restore archived Kanban columns back to this board.
          </DialogDescription>
        </DialogHeader>
        <DialogBody className="max-h-72 overflow-y-auto">
          {isLoading ? (
            <div className="flex items-center justify-center py-8 text-sm text-neutral-500">
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              Loading archived lists...
            </div>
          ) : archivedLists.length === 0 ? (
            <div className="rounded-xl border border-dashed border-neutral-200 py-8 text-center text-xs text-neutral-500">
              No archived lists on this board.
            </div>
          ) : (
            <div className="space-y-2">
              {archivedLists.map((list) => (
                <div
                  key={list.id}
                  className="flex items-center justify-between rounded-xl border border-neutral-200 bg-neutral-50/60 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium text-neutral-800">
                      {list.name}
                    </p>
                    <p className="text-[11px] text-neutral-500">{list.category}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={restoringId === list.id}
                    onClick={() => handleRestore(list)}
                    className="h-8 gap-1.5 text-xs"
                  >
                    {restoringId === list.id ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArchiveRestore className="h-3.5 w-3.5" />
                    )}
                    Restore
                  </Button>
                </div>
              ))}
            </div>
          )}
        </DialogBody>
        <DialogFooter>
          <Button type="button" variant="outline" size="sm" onClick={() => onOpenChange(false)}>
            Close
          </Button>
        </DialogFooter>
      </DialogContent>
    </DialogRoot>
  );
};
