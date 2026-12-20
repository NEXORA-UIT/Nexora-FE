import * as React from "react";
import { format, parseISO } from "date-fns";
import {
  ExternalLink,
  GitBranch,
  GitCommitHorizontal,
  GitMerge,
  GitPullRequest,
  GitPullRequestClosed,
  RotateCcw,
} from "lucide-react";
import type { GitActivityItem, GitActivityFeed, PullRequestState } from "@/types";

interface CardGitActivityTabProps {
  items: GitActivityItem[];
  source?: GitActivityFeed["source"] | null;
  isLoading: boolean;
  error: string | null;
  onRetry: () => void;
}

const PR_STATE_STYLES: Record<
  PullRequestState,
  { label: PullRequestState; className: string }
> = {
  OPEN: {
    label: "OPEN",
    className: "border-emerald-200 bg-emerald-50 text-emerald-700",
  },
  MERGED: {
    label: "MERGED",
    className: "border-purple-200 bg-purple-50 text-purple-700",
  },
  CLOSED: {
    label: "CLOSED",
    className: "border-rose-200 bg-rose-50 text-rose-700",
  },
};

function renderActivityIcon(item: GitActivityItem) {
  if (item.type === "PULL_REQUEST") {
    if (item.prState === "MERGED") {
      return <GitMerge className="mt-0.5 h-4 w-4 shrink-0 text-purple-600" aria-hidden="true" />;
    }
    if (item.prState === "CLOSED") {
      return (
        <GitPullRequestClosed
          className="mt-0.5 h-4 w-4 shrink-0 text-rose-600"
          aria-hidden="true"
        />
      );
    }
    return <GitPullRequest className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden="true" />;
  }
  return (
    <GitCommitHorizontal className="mt-0.5 h-4 w-4 shrink-0 text-neutral-500" aria-hidden="true" />
  );
}

function isSafeHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "http:" || parsed.protocol === "https:";
  } catch {
    return false;
  }
}

export const CardGitActivityTab: React.FC<CardGitActivityTabProps> = ({
  items,
  isLoading,
  error,
  onRetry,
}) => {
  if (isLoading) {
    return (
      <p role="status" className="py-4 text-center text-xs text-neutral-500">
        Loading Git activity…
      </p>
    );
  }

  if (error) {
    return (
      <div
        role="alert"
        className="border-error-200 text-error-700 flex items-center justify-between gap-3 rounded-lg border bg-error-50 p-3 text-xs"
      >
        <span>{error}</span>
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex items-center gap-1 font-medium"
        >
          <RotateCcw className="h-3 w-3" />
          Try again
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <p className="py-2 text-xs italic text-neutral-500">
        No Git activity yet. Add the Card code to a commit message or pull request, for example
        #NEX-xxx.
      </p>
    );
  }

  return (
    <div className="space-y-3">
      {items.map((item) => {
        const prBadge =
          item.type === "PULL_REQUEST" && item.prState ? PR_STATE_STYLES[item.prState] : null;
        let timestamp = item.timestamp;
        try {
          timestamp = format(parseISO(item.timestamp), "MMM d, yyyy · h:mm a");
        } catch {
          /* Display the raw timestamp if parsing fails. */
        }

        return (
          <article key={item.id} className="flex gap-3 rounded-lg border border-neutral-200 p-3">
            {renderActivityIcon(item)}
            <div className="min-w-0 flex-1 space-y-1.5">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <p className="min-w-0 flex-1 break-words text-xs font-medium text-neutral-900">
                  {item.message}
                </p>
                {prBadge && (
                  <span
                    className={`inline-flex shrink-0 items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold tracking-wide ${prBadge.className}`}
                  >
                    {prBadge.label}
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-neutral-500">
                {isSafeHttpUrl(item.url) ? (
                  <a
                    href={item.url}
                    target="_blank"
                    rel="noreferrer"
                    className="hover:text-primary-700 inline-flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-neutral-700"
                  >
                    {item.identifier}
                    <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  </a>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-neutral-700">
                    {item.identifier}
                  </span>
                )}
                {item.branchName && (
                  <span className="inline-flex items-center gap-1 rounded bg-neutral-100 px-1.5 py-0.5 font-mono text-[10px] text-neutral-600">
                    <GitBranch className="h-2.5 w-2.5" aria-hidden="true" />
                    {item.branchName}
                  </span>
                )}
                <span className="inline-flex items-center gap-1">
                  {item.authorAvatarUrl && isSafeHttpUrl(item.authorAvatarUrl) && (
                    <img
                      src={item.authorAvatarUrl}
                      alt=""
                      referrerPolicy="no-referrer"
                      onError={(e) => {
                        e.currentTarget.style.display = "none";
                      }}
                      className="h-4 w-4 rounded-full object-cover"
                    />
                  )}
                  <span>{item.author}</span>
                </span>
                <time dateTime={item.timestamp}>{timestamp}</time>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
};
