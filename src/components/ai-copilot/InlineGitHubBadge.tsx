import * as React from "react";
import {
  ExternalLink,
  FileCode2,
  FolderGit2,
  GitCommitHorizontal,
  GitPullRequest,
} from "lucide-react";
import { isSafeGitHubUrl } from "@/apis/ai.api";
import { cn } from "@/lib/utils";
import type { GitHubReference, GitHubReferenceKind } from "@/types/ai";

export interface InlineGitHubBadgeProps {
  label: string;
  reference?: GitHubReference;
  className?: string;
}

function getKindIcon(kind: GitHubReferenceKind) {
  switch (kind) {
    case "file":
      return FileCode2;
    case "commit":
      return GitCommitHorizontal;
    case "pull_request":
      return GitPullRequest;
    default:
      return FolderGit2;
  }
}

export const InlineGitHubBadge: React.FC<InlineGitHubBadgeProps> = ({
  label,
  reference,
  className,
}) => {
  if (!reference) {
    return (
      <span
        title="GitHub reference unavailable"
        className={cn(
          "mx-0.5 my-0.5 inline-flex items-center gap-1 rounded-md border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-500",
          className
        )}
      >
        <FolderGit2 className="h-3 w-3 shrink-0 text-neutral-400" />
        <span className="font-semibold">{label}</span>
      </span>
    );
  }

  const Icon = getKindIcon(reference.kind);
  const safeUrl = isSafeGitHubUrl(reference.url) ? reference.url! : null;
  const displayName = reference.path || reference.identifier || reference.title || reference.repo;
  const tooltip = `${reference.repo}${reference.path ? ` · ${reference.path}` : ""}${reference.identifier ? ` · ${reference.identifier}` : ""}`;

  if (!safeUrl) {
    return (
      <span
        title={tooltip}
        className={cn(
          "mx-0.5 my-0.5 inline-flex items-center gap-1 rounded-md border border-neutral-200/90 bg-neutral-100 px-1.5 py-0.5 text-[11px] font-medium text-neutral-600",
          className
        )}
      >
        <Icon className="h-3 w-3 shrink-0 text-neutral-400" />
        <span className="font-semibold">{label}</span>
        <span className="max-w-[130px] truncate">{displayName}</span>
      </span>
    );
  }

  return (
    <a
      href={safeUrl}
      target="_blank"
      rel="noopener noreferrer"
      title={tooltip}
      aria-label={`${label} ${displayName}`}
      className={cn(
        "mx-0.5 my-0.5 inline-flex items-center gap-1 rounded-md border border-indigo-200/80 bg-indigo-50 px-1.5 py-0.5 text-[11px] font-medium text-indigo-800 transition-[background-color,border-color] duration-150 ease-out hover:border-indigo-300 hover:bg-indigo-100 focus:outline-none focus:ring-2 focus:ring-indigo-500/20",
        className
      )}
    >
      <Icon className="h-3 w-3 shrink-0 text-indigo-600" />
      <span className="font-semibold">{label}</span>
      <span className="max-w-[130px] truncate">{displayName}</span>
      <ExternalLink className="h-2.5 w-2.5 shrink-0 text-indigo-500" aria-hidden="true" />
    </a>
  );
};
