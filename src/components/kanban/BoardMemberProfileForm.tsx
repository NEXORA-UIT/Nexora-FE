import * as React from "react";
import { Button } from "@/components/ui/button";
import { SkillTagsInput } from "@/components/common/SkillTagsInput";
import {
  BOARD_MEMBER_LIMITS,
  DOMAIN_SPECIALTY_PRESETS,
} from "@/constants/domain-specialties";
import { DOMAIN_CATEGORY_OPTIONS } from "@/constants/workspace";
import { FUNCTIONAL_ROLE_OPTIONS, type FunctionalRole } from "@/apis/board-playbook.api";
import type { BoardMember, WorkspaceDomainCategory } from "@/types";

export interface MemberEditState {
  functionalRole: FunctionalRole | "";
  domain: WorkspaceDomainCategory;
  specialty: string;
  skills: string[];
  maxActiveCards: string;
  githubUsername: string;
  errors: Record<string, string>;
}

interface BoardMemberProfileFormProps {
  member: BoardMember;
  editState: MemberEditState;
  isSaving: boolean;
  onChange: React.Dispatch<React.SetStateAction<MemberEditState | null>>;
  onCancel: () => void;
  onSave: () => void;
}

export const BoardMemberProfileForm: React.FC<BoardMemberProfileFormProps> = ({
  member,
  editState,
  isSaving,
  onChange,
  onCancel,
  onSave,
}) => {
  const preset = DOMAIN_SPECIALTY_PRESETS[editState.domain];

  return (
    <div className="mt-3 space-y-3 border-t border-neutral-100 pt-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="space-y-1">
          <label
            htmlFor={`member-role-${member.id}`}
            className="block text-xs font-medium text-neutral-700"
          >
            Functional role
          </label>
          <select
            id={`member-role-${member.id}`}
            aria-label={`Functional role for ${member.name}`}
            value={editState.functionalRole}
            disabled={isSaving}
            onChange={(event) => {
              const nextRole = event.target.value as FunctionalRole | "";
              onChange((prev) => (prev ? { ...prev, functionalRole: nextRole } : prev));
            }}
            className="h-9 w-full rounded-md border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            <option value="">No role</option>
            {FUNCTIONAL_ROLE_OPTIONS.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor={`member-domain-${member.id}`}
            className="block text-xs font-medium text-neutral-700"
          >
            Suggestion domain
          </label>
          <select
            id={`member-domain-${member.id}`}
            value={editState.domain}
            disabled={isSaving}
            onChange={(event) => {
              const nextDomain = event.target.value as WorkspaceDomainCategory;
              onChange((prev) => (prev ? { ...prev, domain: nextDomain } : prev));
            }}
            className="h-9 w-full rounded-md border border-neutral-200 bg-white px-2.5 text-xs text-neutral-900 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          >
            {DOMAIN_CATEGORY_OPTIONS.map((option) => (
              <option key={option.value} value={option.value}>
                {option.label}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1">
          <label
            htmlFor={`member-cap-${member.id}`}
            className="block text-xs font-medium text-neutral-700"
          >
            Max active cards
          </label>
          <input
            id={`member-cap-${member.id}`}
            type="number"
            min={BOARD_MEMBER_LIMITS.minActiveCards}
            max={BOARD_MEMBER_LIMITS.maxActiveCards}
            step={1}
            disabled={isSaving}
            value={editState.maxActiveCards}
            onChange={(event) =>
              onChange((prev) =>
                prev
                  ? {
                      ...prev,
                      maxActiveCards: event.target.value,
                      errors: { ...prev.errors, maxActiveCards: "" },
                    }
                  : prev
              )
            }
            className="h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 tabular-nums focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
          />
          {editState.errors.maxActiveCards && (
            <p role="alert" className="text-xs text-error-600">
              {editState.errors.maxActiveCards}
            </p>
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <label
          htmlFor={`member-specialty-${member.id}`}
          className="block text-xs font-medium text-neutral-700"
        >
          Specialty
        </label>
        <input
          id={`member-specialty-${member.id}`}
          type="text"
          maxLength={BOARD_MEMBER_LIMITS.specialtyMaxLength}
          placeholder="e.g. Backend Engineering"
          disabled={isSaving}
          value={editState.specialty}
          onChange={(event) =>
            onChange((prev) =>
              prev
                ? {
                    ...prev,
                    specialty: event.target.value,
                    errors: { ...prev.errors, specialty: "" },
                  }
                : prev
            )
          }
          className="h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
        />
        <div className="flex flex-wrap gap-1.5">
          {preset.specialties.map((item) => (
            <button
              key={item}
              type="button"
              disabled={isSaving}
              onClick={() =>
                onChange((prev) =>
                  prev
                    ? {
                        ...prev,
                        specialty: item,
                        errors: { ...prev.errors, specialty: "" },
                      }
                    : prev
                )
              }
              className="rounded-md border border-dashed border-neutral-300 px-2 py-0.5 text-[11px] text-neutral-600 transition-colors hover:border-primary-400 hover:text-primary-700"
            >
              {item}
            </button>
          ))}
        </div>
        {editState.errors.specialty && (
          <p role="alert" className="text-xs text-error-600">
            {editState.errors.specialty}
          </p>
        )}
      </div>

      <SkillTagsInput
        id={`member-skills-${member.id}`}
        label="Board skills"
        value={editState.skills}
        onChange={(nextSkills) =>
          onChange((prev) =>
            prev
              ? {
                  ...prev,
                  skills: nextSkills,
                  errors: { ...prev.errors, skills: "" },
                }
              : prev
          )
        }
        suggestions={preset.skills}
        helperText="Leave empty to fall back to the member's global profile skills."
        disabled={isSaving}
        error={editState.errors.skills}
      />

      <div className="space-y-1">
        <label
          htmlFor={`member-github-${member.id}`}
          className="block text-xs font-medium text-neutral-700"
        >
          GitHub username <span className="font-normal text-neutral-400">(optional)</span>
        </label>
        <input
          id={`member-github-${member.id}`}
          type="text"
          maxLength={BOARD_MEMBER_LIMITS.githubUsernameMaxLength}
          placeholder="e.g. octocat"
          disabled={isSaving}
          value={editState.githubUsername}
          onChange={(event) =>
            onChange((prev) =>
              prev
                ? {
                    ...prev,
                    githubUsername: event.target.value,
                    errors: { ...prev.errors, githubUsername: "" },
                  }
                : prev
            )
          }
          className="h-9 w-full rounded-md border border-neutral-200 bg-white px-3 text-sm text-neutral-900 placeholder:text-neutral-400 focus:border-primary-500 focus:outline-none focus:ring-1 focus:ring-primary-500"
        />
        {editState.errors.githubUsername && (
          <p role="alert" className="text-xs text-error-600">
            {editState.errors.githubUsername}
          </p>
        )}
      </div>

      <div className="flex items-center justify-end gap-2 pt-1">
        <Button type="button" variant="ghost" size="sm" disabled={isSaving} onClick={onCancel}>
          Cancel
        </Button>
        <Button type="button" variant="primary" size="sm" disabled={isSaving} onClick={onSave}>
          {isSaving ? "Saving..." : "Save profile"}
        </Button>
      </div>
    </div>
  );
};
