import * as React from "react";
import { Plus, X, Loader2 } from "lucide-react";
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
import type { CreateBoardInput, CreateBoardModalProps } from "@/types";

const BOARD_TEMPLATES: Array<{
  id: string;
  label: string;
  columns: NonNullable<CreateBoardInput["templateColumns"]>;
}> = [
  { id: "blank", label: "Blank", columns: [] },
  {
    id: "kanban",
    label: "Kanban",
    columns: [
      { name: "To Do", category: "TODO" },
      { name: "In Progress", category: "IN_PROGRESS" },
      { name: "Done", category: "DONE" },
    ],
  },
  {
    id: "sprint",
    label: "Sprint Dev",
    columns: [
      { name: "Backlog", category: "TODO" },
      { name: "To Do", category: "TODO" },
      { name: "In Progress", category: "IN_PROGRESS" },
      { name: "In Review", category: "IN_PROGRESS" },
      { name: "Done", category: "DONE" },
    ],
  },
  {
    id: "qa",
    label: "Review / QA",
    columns: [
      { name: "Ready for QA", category: "TODO" },
      { name: "Testing", category: "IN_PROGRESS" },
      { name: "Needs Fix", category: "TODO" },
      { name: "Approved", category: "DONE" },
    ],
  },
];

export const CreateBoardModal: React.FC<CreateBoardModalProps> = ({
  isOpen,
  onClose,
  onSubmit,
  workspaceId,
  isSubmitting,
}) => {
  const [title, setTitle] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [selectedTemplate, setSelectedTemplate] = React.useState("kanban");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (isOpen) {
      setTitle("");
      setDescription("");
      setSelectedTemplate("kanban");
      setError("");
    }
  }, [isOpen]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setError("Please provide a board title.");
      return;
    }

    const template = BOARD_TEMPLATES.find((t) => t.id === selectedTemplate);

    try {
      await onSubmit({
        workspaceId,
        name: cleanTitle,
        description: description.trim(),
        templateColumns: template?.columns,
      });
      onClose();
    } catch (err) {
      setError(getUserFacingApiError(err, "Failed to create board."));
    }
  };

  return (
    <DialogRoot
      open={isOpen}
      onOpenChange={(open) => {
        if (!open && !isSubmitting) onClose();
      }}
    >
      <DialogContent
        size="md"
        aria-labelledby="create-board-modal-title"
        onEscapeKeyDown={(event) => {
          if (isSubmitting) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (isSubmitting) event.preventDefault();
        }}
      >
        <form
          onSubmit={(event) => void handleSubmit(event)}
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogHeader>
            <div className="flex min-w-0 flex-1 items-center gap-3">
              <div className="text-primary-600 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-primary-50">
                <Plus className="h-5 w-5" aria-hidden="true" />
              </div>
              <div className="min-w-0">
                <DialogTitle
                  id="create-board-modal-title"
                  className="text-base font-bold text-neutral-900"
                >
                  Create New Board
                </DialogTitle>
                <DialogDescription className="mt-1 text-xs text-neutral-500">
                  Add a new project board to this workspace.
                </DialogDescription>
              </div>
            </div>
            <DialogClose asChild>
              <button
                type="button"
                aria-label="Close Create Board"
                disabled={isSubmitting}
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 transition-colors hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </DialogClose>
          </DialogHeader>

          <DialogBody className="space-y-4">
            <label
              htmlFor="board-title-input"
              className="block space-y-1.5 text-xs font-semibold text-neutral-700"
            >
              <span>
                Board title <span className="text-error-500">*</span>
              </span>
              <Input
                id="board-title-input"
                type="text"
                placeholder="e.g. Website Redesign"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (error) setError("");
                }}
                required
                autoFocus
              />
            </label>
            <label
              htmlFor="board-description-input"
              className="block space-y-1.5 text-xs font-semibold text-neutral-700"
            >
              <span>
                Description <span className="font-normal text-neutral-400">(optional)</span>
              </span>
              <textarea
                id="board-description-input"
                rows={3}
                placeholder="Brief description of goals, scope, and objectives..."
                value={description}
                onChange={(event) => setDescription(event.target.value)}
                className="w-full rounded-xl border border-neutral-300 bg-white p-3 text-sm text-neutral-800 placeholder-neutral-400 outline-none transition-colors focus:border-primary-500 focus:ring-1 focus:ring-primary-500/20"
              />
            </label>
            <fieldset className="space-y-1.5">
              <legend className="text-xs font-semibold text-neutral-700">Board template</legend>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {BOARD_TEMPLATES.map((tpl) => {
                  const active = selectedTemplate === tpl.id;
                  return (
                    <button
                      key={tpl.id}
                      type="button"
                      onClick={() => setSelectedTemplate(tpl.id)}
                      aria-pressed={active}
                      className={`rounded-lg border px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                        active
                          ? "text-primary-700 border-primary-500 bg-primary-50"
                          : "border-neutral-200 bg-white text-neutral-700 hover:bg-neutral-50"
                      }`}
                    >
                      <span className="block font-semibold">{tpl.label}</span>
                      <span className="block text-[10px] font-normal text-neutral-500">
                        {tpl.columns.length > 0 ? `${tpl.columns.length} columns` : "No columns"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </fieldset>
            {error && (
              <p role="alert" className="text-sm font-medium text-error-600">
                {error}
              </p>
            )}
          </DialogBody>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={isSubmitting}>
              Cancel
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting && <Loader2 className="mr-1.5 h-4 w-4 animate-spin" />}
              {isSubmitting ? "Creating..." : "Create Board"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </DialogRoot>
  );
};
