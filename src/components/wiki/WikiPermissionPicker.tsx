import * as React from "react";
import { ChevronDown, Globe, Kanban, Loader2, Lock, ShieldCheck, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { getUserFacingApiError } from "@/utils/api-error-message";
import type { FunctionalRole } from "@/types/board";
import type { UpdateWikiPageInput, WikiPageDetail, WikiVisibility } from "@/types/wiki";

const ALL_FUNCTIONAL_ROLES: Array<{ value: FunctionalRole; label: string }> = [
  { value: "PM", label: "PM" },
  { value: "BA", label: "BA" },
  { value: "BE_DEV", label: "BE Dev" },
  { value: "FE_DEV", label: "FE Dev" },
  { value: "QA_TESTER", label: "QA Tester" },
  { value: "DEVOPS", label: "DevOps" },
  { value: "DESIGNER", label: "Designer" },
];

export interface WikiVisibilityBadgeProps {
  visibility: WikiVisibility;
}

export const WikiVisibilityBadge: React.FC<WikiVisibilityBadgeProps> = ({ visibility }) => {
  if (visibility === "BOARD") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-sky-200 bg-sky-50 px-2.5 py-0.5 text-[11px] font-semibold text-sky-700">
        <Kanban className="h-3 w-3" aria-hidden="true" />
        Board
      </span>
    );
  }
  if (visibility === "RESTRICTED") {
    return (
      <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2.5 py-0.5 text-[11px] font-semibold text-amber-800">
        <Lock className="h-3 w-3" aria-hidden="true" />
        Restricted
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-neutral-200 bg-neutral-100 px-2.5 py-0.5 text-[11px] font-semibold text-neutral-700">
      <Globe className="h-3 w-3" aria-hidden="true" />
      Workspace
    </span>
  );
};

export interface WikiPermissionPickerProps {
  page: WikiPageDetail;
  canEdit: boolean;
  boards: Array<{ id: string; name: string }>;
  members: Array<{ id: string; name: string; email?: string }>;
  onSave: (payload: UpdateWikiPageInput) => Promise<void>;
}

export const WikiPermissionPicker: React.FC<WikiPermissionPickerProps> = ({
  page,
  canEdit,
  boards,
  members,
  onSave,
}) => {
  const firstBoardId = boards[0]?.id ?? "";
  const [isOpen, setIsOpen] = React.useState(false);
  const [visibility, setVisibility] = React.useState<WikiVisibility>(page.visibility);
  const [boardId, setBoardId] = React.useState<string>(page.boardId ?? firstBoardId);
  const [allowedUserIds, setAllowedUserIds] = React.useState<string[]>(page.allowedUserIds ?? []);
  const [allowedRoles, setAllowedRoles] = React.useState<string[]>(
    page.allowedFunctionalRoles ?? []
  );
  const [isSaving, setIsSaving] = React.useState(false);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    if (isOpen) {
      setVisibility(page.visibility);
      setBoardId(page.boardId ?? firstBoardId);
      setAllowedUserIds(page.allowedUserIds ?? []);
      setAllowedRoles(page.allowedFunctionalRoles ?? []);
      setError("");
    }
  }, [
    isOpen,
    page.id,
    firstBoardId,
    page.visibility,
    page.boardId,
    page.allowedUserIds,
    page.allowedFunctionalRoles,
  ]);

  if (!canEdit) {
    return <WikiVisibilityBadge visibility={page.visibility} />;
  }

  const toggleUser = (userId: string) => {
    setAllowedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const toggleRole = (role: string) => {
    setAllowedRoles((prev) =>
      prev.includes(role) ? prev.filter((r) => r !== role) : [...prev, role]
    );
  };

  const handleSave = async () => {
    if (visibility === "BOARD" && !boardId) {
      setError("Please select a board for Board visibility.");
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      await onSave({
        version: page.version,
        visibility,
        boardId: visibility === "BOARD" ? boardId : null,
        allowedUserIds: visibility === "RESTRICTED" ? allowedUserIds : [],
        allowedFunctionalRoles: visibility === "RESTRICTED" ? allowedRoles : [],
      });
      setIsOpen(false);
    } catch (err) {
      setError(getUserFacingApiError(err, "Failed to update page permissions."));
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className="relative">
      <button
        type="button"
        onClick={() => setIsOpen((open) => !open)}
        aria-label="Edit page permissions"
        aria-expanded={isOpen}
        title="Change page visibility"
        className="inline-flex items-center gap-1 rounded-full transition hover:ring-2 hover:ring-primary-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
      >
        <WikiVisibilityBadge visibility={page.visibility} />
        <ChevronDown className="h-3.5 w-3.5 text-neutral-400" aria-hidden="true" />
      </button>

      {isOpen && (
        <div
          role="dialog"
          aria-label="Page permissions"
          className="fixed inset-0 z-50 flex items-center justify-center bg-neutral-900/35 p-4 backdrop-blur-xs"
          onClick={() => setIsOpen(false)}
        >
          <div
            className="w-full max-w-md max-h-[85vh] overflow-y-auto rounded-2xl border border-neutral-200 bg-white p-5 shadow-xl"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
              <div className="flex items-center gap-2">
                <ShieldCheck className="h-4 w-4 text-primary-600" aria-hidden="true" />
                <h3 className="text-sm font-bold text-neutral-900">Page Visibility</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsOpen(false)}
                aria-label="Close permissions dialog"
                className="rounded-lg p-1 text-neutral-400 hover:bg-neutral-100 hover:text-neutral-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 space-y-2.5">
              {(
                [
                  {
                    value: "WORKSPACE",
                    title: "Workspace",
                    desc: "All active members of this workspace can read.",
                  },
                  {
                    value: "BOARD",
                    title: "Board",
                    desc: "Only workspace owners and members of the selected board.",
                  },
                  {
                    value: "RESTRICTED",
                    title: "Restricted",
                    desc: "Only selected users or functional roles (plus owner & creator).",
                  },
                ] as const
              ).map((option) => (
                <label
                  key={option.value}
                  className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 transition ${
                    visibility === option.value
                      ? "border-primary-500 bg-primary-50/40"
                      : "border-neutral-200 hover:border-neutral-300"
                  }`}
                >
                  <input
                    type="radio"
                    name="wiki-visibility"
                    value={option.value}
                    checked={visibility === option.value}
                    onChange={() => setVisibility(option.value)}
                    className="mt-0.5 accent-primary-600"
                  />
                  <div>
                    <div className="text-xs font-semibold text-neutral-900">{option.title}</div>
                    <div className="text-[11px] text-neutral-500">{option.desc}</div>
                  </div>
                </label>
              ))}
            </div>

            {visibility === "BOARD" && (
              <div className="mt-4 space-y-1.5">
                <label
                  htmlFor="wiki-permission-board"
                  className="block text-xs font-semibold text-neutral-700"
                >
                  Select board
                </label>
                <select
                  id="wiki-permission-board"
                  value={boardId}
                  onChange={(event) => setBoardId(event.target.value)}
                  className="h-9 w-full rounded-lg border border-neutral-300 bg-white px-2.5 text-xs text-neutral-800 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
                >
                  {boards.length === 0 && <option value="">No boards available</option>}
                  {boards.map((board) => (
                    <option key={board.id} value={board.id}>
                      {board.name}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {visibility === "RESTRICTED" && (
              <div className="mt-4 space-y-4">
                <div>
                  <span className="mb-1.5 block text-xs font-semibold text-neutral-700">
                    Functional roles
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_FUNCTIONAL_ROLES.map((role) => {
                      const active = allowedRoles.includes(role.value);
                      return (
                        <button
                          key={role.value}
                          type="button"
                          onClick={() => toggleRole(role.value)}
                          aria-pressed={active}
                          className={`rounded-lg border px-2.5 py-1 text-[11px] font-medium transition ${
                            active
                              ? "border-primary-500 bg-primary-50 text-primary-700"
                              : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                          }`}
                        >
                          {role.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {members.length > 0 && (
                  <div>
                    <span className="mb-1.5 block text-xs font-semibold text-neutral-700">
                      Specific members
                    </span>
                    <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-neutral-200 p-2">
                      {members.map((member) => {
                        const checked = allowedUserIds.includes(member.id);
                        return (
                          <label
                            key={member.id}
                            className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1 text-xs text-neutral-700 hover:bg-neutral-50"
                          >
                            <input
                              type="checkbox"
                              checked={checked}
                              onChange={() => toggleUser(member.id)}
                              className="accent-primary-600"
                            />
                            <span className="truncate font-medium">{member.name}</span>
                          </label>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {error && (
              <p role="alert" className="mt-3 text-xs font-medium text-error-600">
                {error}
              </p>
            )}

            <div className="mt-5 flex items-center justify-end gap-2 border-t border-neutral-100 pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setIsOpen(false)}
                disabled={isSaving}
                className="h-8 rounded-lg text-xs"
              >
                Cancel
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => void handleSave()}
                disabled={isSaving}
                className="h-8 rounded-lg bg-primary-600 text-xs text-white hover:bg-primary-700"
              >
                {isSaving && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                Save permissions
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
