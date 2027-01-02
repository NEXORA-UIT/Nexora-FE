import React from "react";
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

export interface GitHubReferencesBlockProps {
  references?: GitHubReference[];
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

export const GitHubReferencesBlock: React.FC<GitHubReferencesBlockProps> = ({
  references,
  className,
}) => {
  if (!references || references.length === 0) return null;

  const uniqueRefs = Array.from(
    new Map(references.map((ref, idx) => [ref.label || `[G${idx + 1}]`, ref])).values()
  );

  return (
    <div className={cn("mt-2.5 border-t border-neutral-100 pt-2.5", className)}>
      <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
        <FolderGit2 className="h-3.5 w-3.5 text-neutral-400" />
        <span className="tabular-nums">GitHub References ({uniqueRefs.length})</span>
      </div>

      <div className="space-y-1.5">
        {uniqueRefs.map((ref, idx) => {
          const Icon = getKindIcon(ref.kind);
          const safeUrl = isSafeGitHubUrl(ref.url) ? ref.url! : null;
          const secondary = ref.path || ref.identifier || ref.title || "";
          const content = (
            <div className="flex items-center justify-between gap-2 text-[11px] font-medium text-neutral-700">
              <span className="flex min-w-0 items-center gap-1.5">
                <Icon className="h-3.5 w-3.5 shrink-0 text-indigo-600" />
                <span className="shrink-0 font-semibold text-indigo-700">
                  {ref.label || `[G${idx + 1}]`}
                </span>
                <span className="truncate font-medium text-neutral-800">{ref.repo}</span>
                {secondary && (
                  <span className="truncate text-neutral-500">· {secondary}</span>
                )}
              </span>
              {safeUrl && (
                <ExternalLink
                  className="h-3 w-3 shrink-0 text-neutral-400"
                  aria-hidden="true"
                />
              )}
            </div>
          );

          if (safeUrl) {
            return (
              <a
                key={`${ref.label}-${ref.repo}-${secondary || idx}`}
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="block w-full rounded-lg border border-neutral-200/70 bg-neutral-50/40 p-2 text-left text-xs transition-[background-color,border-color] duration-150 ease-out hover:border-indigo-300 hover:bg-indigo-50/40"
              >
                {content}
              </a>
            );
          }

          return (
            <div
              key={`${ref.label}-${ref.repo}-${secondary || idx}`}
              className="rounded-lg border border-neutral-200/60 bg-neutral-50/40 p-2 text-xs"
            >
              {content}
            </div>
          );
        })}
      </div>
    </div>
  );
};
