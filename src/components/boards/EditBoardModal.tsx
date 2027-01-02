import * as React from "react";
import { Edit3, X, Loader2, Upload, Trash2, Image as ImageIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useAuthenticatedBoardMedia } from "@/hooks/useAuthenticatedBoardMedia";
import {
  BOARD_MEDIA_ACCEPT_ATTR,
  getBoardMediaErrorMessage,
  validateBoardMediaFile,
} from "@/utils/board-media";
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
  initialCoverColor,
  initialCoverUrl,
  onUploadCover,
  onDeleteCover,
  isCoverDisabled = false,
  coverDisabledReason,
  isSubmitting = false,
}) => {
  const [name, setName] = React.useState(initialName);
  const [description, setDescription] = React.useState(initialDescription || "");
  const [coverUrl, setCoverUrl] = React.useState<string | null>(initialCoverUrl ?? null);
  const [coverError, setCoverError] = React.useState("");
  const [isUpdatingCover, setIsUpdatingCover] = React.useState(false);
  const [coverImgFailed, setCoverImgFailed] = React.useState(false);
  const [error, setError] = React.useState("");
  const [localSubmitting, setLocalSubmitting] = React.useState(false);
  const fileInputRef = React.useRef<HTMLInputElement>(null);

  const { resolvedUrl: resolvedCoverUrl, hasError: coverLoadError } = useAuthenticatedBoardMedia(
    isOpen ? coverUrl : null
  );

  React.useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setDescription(initialDescription || "");
      setCoverError("");
      setCoverImgFailed(false);
      setError("");
    }
  }, [isOpen, initialName, initialDescription]);

  React.useEffect(() => {
    if (isOpen) {
      setCoverUrl(initialCoverUrl ?? null);
    }
  }, [isOpen, initialCoverUrl]);

  React.useEffect(() => {
    setCoverImgFailed(false);
  }, [resolvedCoverUrl]);

  const submitting = isSubmitting || localSubmitting;
  const busy = submitting || isUpdatingCover;

  const showCoverSection = Boolean(onUploadCover || onDeleteCover || initialCoverUrl);
  const showCoverImage = Boolean(resolvedCoverUrl && !coverLoadError && !coverImgFailed);
  const coverStyle = initialCoverColor ? { backgroundColor: initialCoverColor } : undefined;

  const handleCoverFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file || !onUploadCover || isCoverDisabled || busy) return;

    const validationError = validateBoardMediaFile(file);
    if (validationError) {
      setCoverError(validationError);
      return;
    }

    setCoverError("");
    setIsUpdatingCover(true);
    try {
      const nextUrl = await onUploadCover(file);
      if (nextUrl !== undefined) {
        setCoverUrl(nextUrl ?? null);
      }
    } catch (err) {
      setCoverError(getBoardMediaErrorMessage(err, "Failed to upload cover image."));
    } finally {
      setIsUpdatingCover(false);
    }
  };

  const handleRemoveCover = async () => {
    if (!onDeleteCover || isCoverDisabled || busy || !coverUrl) return;

    setCoverError("");
    setIsUpdatingCover(true);
    try {
      await onDeleteCover();
      setCoverUrl(null);
    } catch (err) {
      setCoverError(getBoardMediaErrorMessage(err, "Failed to remove cover image."));
    } finally {
      setIsUpdatingCover(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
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
        if (!open && !busy) onClose();
      }}
    >
      <DialogContent
        size="md"
        aria-labelledby="edit-board-modal-title"
        onEscapeKeyDown={(event) => {
          if (busy) event.preventDefault();
        }}
        onInteractOutside={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <DialogHeader>
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <div className="text-primary-600 flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-50">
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
              disabled={busy}
              className="rounded-lg p-1.5 text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 disabled:opacity-50"
              aria-label="Close"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </DialogClose>
        </DialogHeader>

        <form
          onSubmit={(event) => void handleSubmit(event)}
          noValidate
          className="flex min-h-0 flex-1 flex-col"
        >
          <DialogBody className="space-y-4">
            {showCoverSection && (
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="block text-xs font-semibold text-neutral-700">
                    Board Cover{" "}
                    <span className="font-normal text-neutral-400">
                      (PNG, JPEG, WEBP · max 10 MB)
                    </span>
                  </span>
                </div>

                <div
                  data-testid="edit-board-cover-preview"
                  className={`relative h-28 w-full overflow-hidden rounded-xl border border-neutral-200 ${
                    initialCoverColor ? "" : "bg-primary-100"
                  }`}
                  style={coverStyle}
                >
                  {showCoverImage ? (
                    <img
                      src={resolvedCoverUrl!}
                      alt="Board cover preview"
                      onError={() => setCoverImgFailed(true)}
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <>
                      <div className="absolute -right-7 -top-12 h-36 w-36 rounded-full border border-white/40" />
                      <div className="absolute -right-1 -top-6 h-24 w-24 rounded-full border border-white/40" />
                      <div className="absolute bottom-0 left-0 h-1 w-full bg-primary-500" />
                      <div className="relative z-10 flex h-full items-center justify-center">
                        <span className="shadow-2xs backdrop-blur-xs inline-flex items-center gap-1.5 rounded-lg border border-white/70 bg-white/85 px-2.5 py-1 text-xs font-medium text-neutral-700">
                          <ImageIcon className="h-4 w-4" aria-hidden="true" />
                          <span>{initialCoverColor ? "Using color cover" : "Default cover"}</span>
                        </span>
                      </div>
                    </>
                  )}

                  {isUpdatingCover && (
                    <div className="absolute inset-0 flex items-center justify-center bg-white/70 backdrop-blur-[1px]">
                      <Loader2
                        className="text-primary-600 h-5 w-5 animate-spin"
                        aria-label="Updating cover"
                      />
                    </div>
                  )}
                </div>

                {(onUploadCover || onDeleteCover) && (
                  <div className="flex flex-wrap items-center gap-2">
                    {onUploadCover && (
                      <>
                        <input
                          ref={fileInputRef}
                          type="file"
                          accept={BOARD_MEDIA_ACCEPT_ATTR}
                          aria-label="Upload board cover"
                          className="sr-only"
                          disabled={isCoverDisabled || busy}
                          onChange={(e) => {
                            void handleCoverFileChange(e);
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={isCoverDisabled || busy}
                          title={isCoverDisabled ? coverDisabledReason : undefined}
                          onClick={() => fileInputRef.current?.click()}
                          className="h-8 gap-1.5 rounded-lg text-xs"
                        >
                          {isUpdatingCover ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                          ) : (
                            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                          )}
                          <span>{coverUrl ? "Replace Cover" : "Upload Cover"}</span>
                        </Button>
                      </>
                    )}

                    {onDeleteCover && coverUrl && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={isCoverDisabled || busy}
                        title={isCoverDisabled ? coverDisabledReason : undefined}
                        onClick={() => {
                          void handleRemoveCover();
                        }}
                        className="hover:text-error-700 h-8 gap-1.5 rounded-lg text-xs text-error-600 hover:bg-error-50"
                      >
                        <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Remove Cover</span>
                      </Button>
                    )}
                  </div>
                )}

                {coverError && (
                  <p role="alert" className="text-xs font-medium text-error-600">
                    {coverError}
                  </p>
                )}
              </div>
            )}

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
                disabled={busy}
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
                disabled={busy}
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
              disabled={busy}
              className="h-9 rounded-lg px-4 text-xs"
            >
              Cancel
            </Button>

            <Button
              type="submit"
              size="sm"
              disabled={busy}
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
