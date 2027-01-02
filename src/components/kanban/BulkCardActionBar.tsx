import * as React from "react";
import { Archive, Loader2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type {
  BackendCardPriority,
  BoardMember,
  BulkUpdateCardsRequest,
  KanbanList,
} from "@/types";

export type BulkActionCommand =
  | Omit<Extract<BulkUpdateCardsRequest, { action: "MOVE" }>, "items">
  | Omit<Extract<BulkUpdateCardsRequest, { action: "PRIORITY" }>, "items">
  | Omit<Extract<BulkUpdateCardsRequest, { action: "ASSIGN" }>, "items">
  | Omit<Extract<BulkUpdateCardsRequest, { action: "UNASSIGN" }>, "items">
  | Omit<Extract<BulkUpdateCardsRequest, { action: "ARCHIVE" }>, "items">;

export interface BulkCardActionBarProps {
  selectedCount: number;
  lists: KanbanList[];
  members: BoardMember[];
  unassignableMembers: BoardMember[];
  isSubmitting: boolean;
  onExecute: (action: BulkActionCommand) => Promise<void>;
  onCancel: () => void;
}

const PRIORITY_OPTIONS: ReadonlyArray<{ value: BackendCardPriority; label: string }> = [
  { value: "LOW", label: "Low" },
  { value: "MEDIUM", label: "Medium" },
  { value: "HIGH", label: "High" },
  { value: "URGENT", label: "Urgent" },
];

export const BulkCardActionBar: React.FC<BulkCardActionBarProps> = ({
  selectedCount,
  lists,
  members,
  unassignableMembers,
  isSubmitting,
  onExecute,
  onCancel,
}) => {
  const [isConfirmArchiveOpen, setIsConfirmArchiveOpen] = React.useState(false);

  React.useEffect(() => {
    if (selectedCount === 0) {
      setIsConfirmArchiveOpen(false);
    }
  }, [selectedCount]);

  if (selectedCount === 0) return null;

  const activeLists = lists.filter((list) => list.status === "ACTIVE");
  const selectClassName =
    "h-8 min-w-0 max-w-[7.5rem] truncate rounded-lg border border-neutral-200 bg-white px-2 text-xs font-medium text-neutral-700 outline-none transition-colors hover:border-neutral-300 focus:border-primary-500 disabled:cursor-not-allowed disabled:opacity-50";

  return (
    <>
      <div
        role="toolbar"
        aria-label="Bulk card actions"
        className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 z-40 flex w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] -translate-x-1/2 flex-wrap items-center justify-center gap-1.5 rounded-2xl border border-neutral-200/90 bg-white/95 px-2.5 py-2 shadow-xl backdrop-blur md:bottom-6 md:w-auto md:max-w-[calc(100vw-2rem)] md:flex-nowrap md:gap-2 md:px-3"
      >
        <div className="flex shrink-0 items-center gap-1.5 whitespace-nowrap pr-1 text-xs font-semibold text-neutral-900">
          {isSubmitting && <Loader2 className="h-3.5 w-3.5 animate-spin text-primary-600" />}
          <span className="tabular-nums">{selectedCount} selected</span>
          {selectedCount >= 50 && (
            <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[10px] font-medium text-amber-800">
              Max 50
            </span>
          )}
        </div>

        <select
          aria-label="Move selected cards"
          value=""
          disabled={isSubmitting || activeLists.length === 0}
          onChange={(e) => {
            const targetListId = e.target.value;
            if (!targetListId) return;
            void onExecute({ action: "MOVE", targetListId });
          }}
          className={selectClassName}
        >
          <option value="">Move to…</option>
          {activeLists.map((list) => (
            <option key={list.id} value={list.id}>
              {list.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Set priority for selected cards"
          value=""
          disabled={isSubmitting}
          onChange={(e) => {
            const priority = e.target.value as BackendCardPriority | "";
            if (!priority) return;
            void onExecute({ action: "PRIORITY", priority });
          }}
          className={selectClassName}
        >
          <option value="">Priority…</option>
          {PRIORITY_OPTIONS.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>

        <select
          aria-label="Assign member to selected cards"
          value=""
          disabled={isSubmitting || members.length === 0}
          onChange={(e) => {
            const userId = e.target.value;
            if (!userId) return;
            void onExecute({ action: "ASSIGN", userId });
          }}
          className={selectClassName}
        >
          <option value="">Assign…</option>
          {members.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>

        <select
          aria-label="Unassign member from selected cards"
          value=""
          disabled={isSubmitting || unassignableMembers.length === 0}
          onChange={(e) => {
            const userId = e.target.value;
            if (!userId) return;
            void onExecute({ action: "UNASSIGN", userId });
          }}
          className={selectClassName}
        >
          <option value="">Unassign…</option>
          {unassignableMembers.map((member) => (
            <option key={member.id} value={member.id}>
              {member.name}
            </option>
          ))}
        </select>

        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={isSubmitting}
          onClick={() => setIsConfirmArchiveOpen(true)}
          className="h-8 gap-1.5 border-rose-200 px-2.5 text-xs text-rose-700 hover:bg-rose-50 hover:text-rose-800"
        >
          <Archive className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Archive</span>
        </Button>

        <button
          type="button"
          aria-label="Cancel selection"
          title="Cancel selection (Esc)"
          disabled={isSubmitting}
          onClick={onCancel}
          className="flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      <ConfirmDialog
        open={isConfirmArchiveOpen}
        onOpenChange={setIsConfirmArchiveOpen}
        title={`Archive ${selectedCount} ${selectedCount === 1 ? "card" : "cards"}?`}
        description="Selected cards will be hidden from the active board. You can restore individual cards later."
        confirmLabel="Archive"
        variant="destructive"
        isLoading={isSubmitting}
        onConfirm={async () => {
          await onExecute({ action: "ARCHIVE" });
        }}
      />
    </>
  );
};
