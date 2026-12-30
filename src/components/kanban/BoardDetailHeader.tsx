import * as React from "react";
import { Link } from "react-router-dom";
import {
  BookOpen,
  ChevronRight,
  Github,
  UserPlus,
  MoreHorizontal,
  Pencil,
  Archive,
  LogOut,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "@/components/ui/dropdown-menu";
import { ROUTES } from "@/constants/routes";
import type { BoardDetail } from "@/types";

export interface BoardDetailHeaderProps {
  board: BoardDetail;
  workspaceName?: string;
  canManageBoard?: boolean;
  isEditDisabled?: boolean;
  editDisabledReason?: string;
  canLeaveBoard?: boolean;
  leaveBoardDisabledReason?: string;
  onManageMembers?: () => void;
  onOpenGitHubConfig?: () => void;
  onOpenPlaybook?: () => void;
  onShareClick?: () => void;
  onOptionsClick?: () => void;
  onEditBoard?: () => void;
  onEditBoardClick?: () => void;
  onArchiveBoard?: () => void;
  onLeaveBoard?: () => void;
}

export const BoardDetailHeader: React.FC<BoardDetailHeaderProps> = ({
  board,
  workspaceName = "Workspace",
  canManageBoard = false,
  isEditDisabled = false,
  editDisabledReason,
  canLeaveBoard = false,
  leaveBoardDisabledReason,
  onManageMembers,
  onOpenGitHubConfig,
  onOpenPlaybook,
  onShareClick,
  onOptionsClick,
  onEditBoard,
  onEditBoardClick,
  onArchiveBoard,
  onLeaveBoard,
}) => {
  const members = board.members || [];
  const visibleMembers = members.slice(0, 4);
  const remainingCount = Math.max(0, members.length - 4);

  return (
    <div className="select-none space-y-3 rounded-2xl border border-neutral-200/80 bg-white p-3.5 shadow-sm sm:p-5">
      {/* 1. Breadcrumb Hierarchy */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-neutral-500">
        <Link
          to={ROUTES.BOARDS}
          className="font-medium text-neutral-500 transition-colors hover:text-neutral-900"
        >
          {workspaceName}
        </Link>
        <ChevronRight className="h-3 w-3 text-neutral-400" />
        <span className="font-semibold text-neutral-900">{board.name}</span>
      </nav>

      {/* 2. Title, Description, and Header Actions */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        {/* Left: Board Title & Active Badge */}
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="text-xl font-semibold tracking-tight text-neutral-900">{board.name}</h1>

            {board.status === "ACTIVE" && (
              <span className="inline-flex items-center gap-1.5 rounded-full border border-neutral-200 bg-neutral-50 px-2 py-0.5 text-[11px] font-medium text-neutral-600">
                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                Active
              </span>
            )}
          </div>

          {board.description && (
            <p className="mt-1 line-clamp-2 max-w-2xl text-xs leading-relaxed text-neutral-500 sm:line-clamp-none">
              {board.description}
            </p>
          )}
        </div>

        {/* Right: Members Stack, Share Button, and Options */}
        <div className="flex shrink-0 items-center gap-2 self-start sm:self-auto">
          {/* Avatar stack */}
          <div className="mr-1 flex items-center -space-x-1.5">
            {visibleMembers.map((member, idx) => {
              const tones = [
                "bg-neutral-800 text-white",
                "bg-neutral-200 text-neutral-800",
                "bg-primary-600 text-white",
                "bg-slate-600 text-white",
              ];
              return (
                <div
                  key={member.id}
                  title={member.name}
                  aria-label={member.name}
                  className={`flex h-7 w-7 cursor-default items-center justify-center rounded-full text-[10px] font-semibold ring-2 ring-white ${tones[idx % tones.length]}`}
                >
                  {member.initials}
                </div>
              );
            })}

            {remainingCount > 0 && (
              <div
                title={`${remainingCount} more members`}
                aria-label={`${remainingCount} more members`}
                className="flex h-7 min-w-7 cursor-default items-center justify-center rounded-full bg-neutral-100 px-1 text-[10px] font-semibold text-neutral-700 ring-2 ring-white"
              >
                +{remainingCount}
              </div>
            )}
          </div>

          {/* Playbook & SRS AI Planner */}
          {onOpenPlaybook && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenPlaybook}
              className="h-8 gap-1.5 rounded-lg border-neutral-200/80 text-xs font-medium text-neutral-700 transition-colors hover:bg-neutral-50 hover:text-neutral-900"
            >
              <BookOpen className="h-3.5 w-3.5 text-neutral-500" aria-hidden="true" />
              <span>Playbook &amp; SRS AI</span>
            </Button>
          )}

          {/* GitHub Repository Connector (Board PM / Workspace Owner) */}
          {canManageBoard && onOpenGitHubConfig && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenGitHubConfig}
              className="h-8 gap-1.5 rounded-lg border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
            >
              <Github className="h-3.5 w-3.5 text-neutral-700" aria-hidden="true" />
              <span>GitHub</span>
            </Button>
          )}

          {/* Board member management */}
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={onManageMembers ?? onShareClick}
            className="h-8 gap-1.5 rounded-lg border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-50"
          >
            <UserPlus className="h-3.5 w-3.5 text-neutral-500" />
            <span>Board members</span>
          </Button>

          {/* More options button */}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <button
                type="button"
                onClick={onOptionsClick}
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-neutral-300 text-neutral-600 transition-colors hover:bg-neutral-50"
                aria-label="Board options"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              <DropdownMenuItem
                disabled={!canManageBoard || isEditDisabled}
                title={
                  !canManageBoard
                    ? "Only Workspace Owners and Board PMs can edit board details."
                    : editDisabledReason
                }
                onSelect={() => (onEditBoard ?? onEditBoardClick)?.()}
                className="gap-2 text-xs"
              >
                <Pencil className="h-3.5 w-3.5" />
                Edit Board Details
              </DropdownMenuItem>
              {canManageBoard && (
                <DropdownMenuItem onSelect={onArchiveBoard} className="gap-2 text-xs">
                  <Archive className="h-3.5 w-3.5" />
                  {board.status === "ACTIVE" ? "Archive Board" : "Restore Board"}
                </DropdownMenuItem>
              )}
              {(canLeaveBoard || leaveBoardDisabledReason) && (
                <DropdownMenuItem
                  disabled={Boolean(leaveBoardDisabledReason)}
                  onSelect={onLeaveBoard}
                  className="text-error-700 gap-2 text-xs"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Leave Board
                </DropdownMenuItem>
              )}
              {leaveBoardDisabledReason && (
                <p className="px-2 py-1.5 text-[11px] leading-relaxed text-neutral-500">
                  {leaveBoardDisabledReason}
                </p>
              )}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </div>
  );
};
