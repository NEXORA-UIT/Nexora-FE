import * as React from "react";
import { Send, Loader2, AlertCircle, RotateCcw } from "lucide-react";
import type { BoardMember, CardComment } from "@/types";
import { useAuthStore } from "@/stores/auth.store";
import { MarkdownEditor } from "@/components/ui/MarkdownEditor";
import {
  MENTION_MAX_COMMENT_LENGTH,
  hydrateCommentMentions,
  serializeCommentMentions,
  type MentionCandidate,
} from "@/utils/mentions";
import { CardCommentItem } from "./CardCommentItem";

const EMPTY_MEMBERS: readonly BoardMember[] = [];

export interface CardCommentsTabProps {
  cardId: string;
  comments: CardComment[];
  members?: readonly BoardMember[];
  onAddComment: (cardId: string, content: string) => Promise<void>;
  onUpdateComment?: (commentId: string, content: string) => Promise<void>;
  onDeleteComment?: (commentId: string) => Promise<void>;
  isLoadingComments?: boolean;
  commentsError?: string | null;
  onRetryComments?: () => void;
  currentUserId?: string;
}

export const CardCommentsTab: React.FC<CardCommentsTabProps> = ({
  cardId,
  comments,
  members = EMPTY_MEMBERS,
  onAddComment,
  onUpdateComment,
  onDeleteComment,
  isLoadingComments = false,
  commentsError = null,
  onRetryComments,
  currentUserId,
}) => {
  const [commentText, setCommentText] = React.useState("");
  const [composerTrackedMentions, setComposerTrackedMentions] = React.useState<
    Map<string, string>
  >(() => new Map());
  const [composerError, setComposerError] = React.useState<string | null>(null);
  const [composerKey, setComposerKey] = React.useState(0);
  const [isSubmitting, setIsSubmitting] = React.useState(false);

  // Editing state
  const [editingCommentId, setEditingCommentId] = React.useState<string | null>(null);
  const [editText, setEditText] = React.useState<string>("");
  const [editTrackedMentions, setEditTrackedMentions] = React.useState<Map<string, string>>(
    () => new Map()
  );
  const [editError, setEditError] = React.useState<string | null>(null);
  const [isSavingEdit, setIsSavingEdit] = React.useState(false);

  // Deleting state
  const [deletingCommentId, setDeletingCommentId] = React.useState<string | null>(null);
  const [isDeleting, setIsDeleting] = React.useState(false);

  // Current logged in user ID
  const storeUserId = useAuthStore((state) => state.user?.id);
  const effectiveUserId = currentUserId || storeUserId;

  const composerSerialized = React.useMemo(
    () =>
      serializeCommentMentions(
        commentText,
        members,
        effectiveUserId,
        composerTrackedMentions
      ),
    [commentText, members, effectiveUserId, composerTrackedMentions]
  );

  // Reset composer, editing, deleting & mention draft state when cardId changes
  React.useEffect(() => {
    setCommentText("");
    setComposerTrackedMentions(new Map());
    setComposerError(null);
    setComposerKey((prev) => prev + 1);
    setEditingCommentId(null);
    setEditText("");
    setEditTrackedMentions(new Map());
    setEditError(null);
    setDeletingCommentId(null);
  }, [cardId]);

  const handleTrackComposerMention = React.useCallback((member: MentionCandidate) => {
    setComposerTrackedMentions((prev) => {
      const next = new Map(prev);
      next.set(member.displayToken, member.id);
      return next;
    });
  }, []);

  const handleTrackEditMention = React.useCallback((member: MentionCandidate) => {
    setEditTrackedMentions((prev) => {
      const next = new Map(prev);
      next.set(member.displayToken, member.id);
      return next;
    });
  }, []);

  const composerMentionsConfig = React.useMemo(
    () =>
      members.length > 0
        ? {
            members,
            currentUserId: effectiveUserId,
            onSelectMember: handleTrackComposerMention,
          }
        : undefined,
    [members, effectiveUserId, handleTrackComposerMention]
  );

  const handleCommentSubmit = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const trimmed = composerSerialized.content.trim();
    if (!trimmed || isSubmitting) return;
    if (composerSerialized.exceededMaxLength) {
      setComposerError(
        `Comment exceeds ${MENTION_MAX_COMMENT_LENGTH.toLocaleString()} characters after expanding mentions.`
      );
      return;
    }

    setComposerError(null);
    setIsSubmitting(true);
    try {
      await onAddComment(cardId, trimmed);
      setCommentText("");
      setComposerTrackedMentions(new Map());
      setComposerKey((prev) => prev + 1);
    } catch {
      // Intentionally preserve commentText on failure so user does not lose input
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleStartEdit = (commentId: string, initialContent: string | null) => {
    const { draft, trackedMentions } = hydrateCommentMentions(
      initialContent || "",
      members
    );
    setEditingCommentId(commentId);
    setEditText(draft);
    setEditTrackedMentions(trackedMentions);
    setEditError(null);
    setDeletingCommentId(null);
  };

  const handleCancelEdit = () => {
    setEditingCommentId(null);
    setEditText("");
    setEditTrackedMentions(new Map());
    setEditError(null);
  };

  const handleSaveEdit = async (commentId: string) => {
    const serialized = serializeCommentMentions(
      editText,
      members,
      effectiveUserId,
      editTrackedMentions
    );
    const trimmed = serialized.content.trim();
    if (!trimmed || isSavingEdit || !onUpdateComment) return;
    if (serialized.exceededMaxLength) {
      setEditError(
        `Comment exceeds ${MENTION_MAX_COMMENT_LENGTH.toLocaleString()} characters after expanding mentions.`
      );
      return;
    }

    setEditError(null);
    setIsSavingEdit(true);
    try {
      await onUpdateComment(commentId, trimmed);
      setEditingCommentId(null);
      setEditText("");
      setEditTrackedMentions(new Map());
    } catch {
      // Intentionally preserve editText on failure
    } finally {
      setIsSavingEdit(false);
    }
  };

  const handleToggleConfirmDelete = (commentId: string) => {
    setDeletingCommentId((prev) => (prev === commentId ? null : commentId));
    setEditingCommentId(null);
  };

  const handleCancelConfirmDelete = () => {
    setDeletingCommentId(null);
  };

  const handleConfirmDelete = async (commentId: string) => {
    if (isDeleting || !onDeleteComment) return;

    setIsDeleting(true);
    try {
      await onDeleteComment(commentId);
      setDeletingCommentId(null);
    } catch {
      // Retain confirmation state on failure
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* New Comment Input */}
      <form onSubmit={handleCommentSubmit} className="space-y-2">
        <MarkdownEditor
          key={composerKey}
          value={commentText}
          onChange={(nextValue) => {
            setCommentText(nextValue);
            if (composerError) setComposerError(null);
          }}
          ariaLabel="Write a comment"
          placeholder={
            members.length > 0
              ? "Write a comment... (Markdown · @ to mention · Ctrl+Enter to post)"
              : "Write a comment... (Markdown · Ctrl+Enter to post)"
          }
          rows={3}
          maxLength={MENTION_MAX_COMMENT_LENGTH}
          disabled={isSubmitting}
          breaks
          mentions={composerMentionsConfig}
          previewContent={composerSerialized.content}
          onSubmitShortcut={() => void handleCommentSubmit()}
          footerSlot={
            <div className="flex items-center justify-between gap-2 rounded-b-[7px] border-t border-neutral-100 bg-neutral-50/50 px-2.5 py-1.5">
              {composerSerialized.hasAllMention &&
              composerSerialized.allRecipientCount > 10 ? (
                <span className="text-[11px] font-medium text-amber-700">
                  @all will notify {composerSerialized.allRecipientCount} members
                </span>
              ) : (
                <span className="text-[11px] text-neutral-400">
                  Markdown supported · Ctrl+Enter to post
                </span>
              )}
              <button
                type="submit"
                disabled={!commentText.trim() || isSubmitting}
                className="inline-flex h-7 items-center gap-1.5 rounded-md bg-primary-600 px-2.5 text-xs font-medium text-white transition-[background-color,opacity] duration-150 ease-out hover:bg-primary-700 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary-500/20"
                aria-label="Send comment"
              >
                {isSubmitting ? (
                  <Loader2 className="h-3 w-3 animate-spin" />
                ) : (
                  <Send className="h-3 w-3" />
                )}
                <span>Send</span>
              </button>
            </div>
          }
        />
        {composerError && (
          <p role="alert" className="text-[11px] font-medium text-red-600">
            {composerError}
          </p>
        )}
      </form>

      {/* Comments Loading / Error / List */}
      {isLoadingComments ? (
        <div className="space-y-3 py-2">
          {[1, 2, 3].map((n) => (
            <div key={n} className="flex gap-2.5 animate-pulse">
              <div className="h-6 w-6 rounded-full bg-neutral-200 shrink-0" />
              <div className="flex-1 space-y-1.5">
                <div className="h-3 w-28 rounded bg-neutral-200" />
                <div className="h-8 rounded bg-neutral-100" />
              </div>
            </div>
          ))}
        </div>
      ) : commentsError ? (
        <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-700 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{commentsError}</span>
          </div>
          {onRetryComments && (
            <button
              type="button"
              onClick={onRetryComments}
              className="flex items-center gap-1 rounded bg-white px-2 py-1 text-xs font-semibold text-red-700 border border-red-300 hover:bg-red-50 cursor-pointer"
            >
              <RotateCcw className="h-3 w-3" />
              Retry
            </button>
          )}
        </div>
      ) : comments.length === 0 ? (
        <p className="text-xs text-neutral-400 italic py-2">
          No comments yet. Start the conversation!
        </p>
      ) : (
        <div className="space-y-3">
          {comments.map((comment) => (
            <CardCommentItem
              key={comment.id}
              comment={comment}
              members={members}
              effectiveUserId={effectiveUserId}
              isEditing={editingCommentId === comment.id}
              editText={editText}
              editTrackedMentions={editTrackedMentions}
              editError={editingCommentId === comment.id ? editError : null}
              isSavingEdit={isSavingEdit}
              isConfirmingDelete={deletingCommentId === comment.id}
              isDeleting={isDeleting}
              onStartEdit={handleStartEdit}
              onCancelEdit={handleCancelEdit}
              onEditTextChange={(nextValue) => {
                setEditText(nextValue);
                if (editError) setEditError(null);
              }}
              onTrackEditMention={handleTrackEditMention}
              onSaveEdit={handleSaveEdit}
              onToggleConfirmDelete={handleToggleConfirmDelete}
              onCancelConfirmDelete={handleCancelConfirmDelete}
              onConfirmDelete={handleConfirmDelete}
              canUpdateComment={Boolean(onUpdateComment)}
              canDeleteComment={Boolean(onDeleteComment)}
            />
          ))}
        </div>
      )}
    </div>
  );
};
