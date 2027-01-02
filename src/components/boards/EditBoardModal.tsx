import * as React from "react";
import { Edit3, X, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { EditBoardModalProps } from "@/types";

export const EditBoardModal: React.FC<EditBoardModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  initialName,
  initialDescription,
  isSubmitting = false,
}) => {
  const [name, setName] = React.useState(initialName);
  const [description, setDescription] = React.useState(initialDescription || "");
  const [error, setError] = React.useState("");
  const [localSubmitting, setLocalSubmitting] = React.useState(false);

  React.useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setDescription(initialDescription || "");
      setError("");
    }
  }, [isOpen, initialName, initialDescription]);

  const submitting = isSubmitting || localSubmitting;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const cleanName = name.trim();
    if (!cleanName) {
      setError("Please provide a board name.");
      return;
    }

    if (cleanName.length > 120) {
      setError("Board name must not exceed 120 characters.");
      return;
    }

    if (description.length > 2000) {
      setError("Description must not exceed 2000 characters.");
      return;
    }

    setError("");
    setLocalSubmitting(true);
    try {
      await onSubmit({
        name: cleanName,
        description: description.trim() || null,
      });
      onClose();
    } catch (err) {
      setError(getUserFacingApiError(err, "Failed to update board."));
    } finally {
      setLocalSubmitting(false);
    }
  };

  return (
    <DialogRoot
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !submitting) onClose();
      }}
    >
      <DialogContent
        size="md"
        aria-labelledby="edit-board-modal-title"
        onEscapeKeyDown={(event) => {
          if (submitting) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (submitting) event.preventDefault();
        }}
      >
        <DialogHeader>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
              <Edit3 className="h-4 w-4" aria-hidden="true" />
            </div>
            <div className="min-w-0">
              <DialogTitle
                id="edit-board-modal-title"
                className="text-base font-bold text-neutral-900"
              >
                Edit Board Details
              </DialogTitle>
              <DialogDescription className="text-xs text-neutral-500">
                Update board name and description
              </DialogDescription>
            </div>
          </div>

          <DialogClose asChild>
            <button
              type="button"
              disabled={submitting}
              className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-50"
              aria-label="Close"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </DialogClose>
        </DialogHeader>

        <form onSubmit={(event) => void handleSubmit(event)} noValidate className="flex min-h-0 flex-1 flex-col">
          <DialogBody className="space-y-4">
            <div>
              <label
                htmlFor="edit-board-name-input"
                className="mb-1 block text-xs font-semibold text-neutral-700"
              >
                Board Name <span className="text-error-500">*</span>
              </label>
              <Input
                id="edit-board-name-input"
                type="text"
                placeholder="e.g. Website Redesign"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (error) setError("");
                }}
                required
                disabled={submitting}
                className="h-9.5 rounded-lg text-xs"
                autoFocus
              />
            </div>

            <div>
              <label
                htmlFor="edit-board-description-input"
                className="mb-1 block text-xs font-semibold text-neutral-700"
              >
                Description <span className="font-normal text-neutral-400">(optional)</span>
              </label>
              <textarea
                id="edit-board-description-input"
                rows={3}
                placeholder="Brief description of goals, scope, and objectives..."
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value);
                  if (error) setError("");
                }}
                disabled={submitting}
                className="w-full rounded-lg border border-neutral-300 bg-white p-2.5 text-xs text-neutral-800 placeholder-neutral-400 outline-none transition-[border-color,box-shadow] duration-150 ease-out focus:border-primary-500 focus:ring-1 focus:ring-primary-500/20 disabled:opacity-60"
              />
            </div>

            {error && (
              <p role="alert" className="text-xs font-medium text-error-600">
                {error}
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onClose}
              disabled={submitting}
              className="h-9 rounded-lg px-4 text-xs"
            >
              Cancel
            </Button>

            <Button
              type="submit"
              size="sm"
              disabled={submitting}
              className="h-9 rounded-lg bg-primary-600 px-4 text-xs text-white hover:bg-primary-700"
            >
              {submitting ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  <span>Saving...</span>
                </>
              ) : (
                <span>Save Changes</span>
              )}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </DialogRoot>
  );
};
