import * as React from "react";
import { Users } from "lucide-react";
import { cn } from "@/lib/utils";
import type { MentionCandidate } from "@/utils/mentions";

export interface MentionAutocompleteProps {
  id: string;
  includeAll: boolean;
  allRecipientCount: number;
  members: readonly MentionCandidate[];
  activeIndex: number;
  onHighlight: (index: number) => void;
  onSelectAll: () => void;
  onSelectMember: (member: MentionCandidate) => void;
}

export const MentionAutocomplete: React.FC<MentionAutocompleteProps> = ({
  id,
  includeAll,
  allRecipientCount,
  members,
  activeIndex,
  onHighlight,
  onSelectAll,
  onSelectMember,
}) => {
  const memberOffset = includeAll ? 1 : 0;
  const listRef = React.useRef<HTMLDivElement | null>(null);
  const [openUpward, setOpenUpward] = React.useState(false);

  React.useLayoutEffect(() => {
    const parent = listRef.current?.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const spaceBelow = window.innerHeight - rect.bottom;
    setOpenUpward(rect.bottom > 0 && spaceBelow < 248 && rect.top > spaceBelow);
  }, []);

  React.useEffect(() => {
    const optionEl = document.getElementById(`${id}-opt-${activeIndex}`);
    optionEl?.scrollIntoView?.({ block: "nearest" });
  }, [activeIndex, id]);

  return (
    <div
      ref={listRef}
      id={id}
      role="listbox"
      aria-label="Mention suggestions"
      className={cn(
        "absolute left-2 right-2 z-30 max-h-60 max-w-xs overflow-y-auto rounded-lg border border-neutral-200 bg-white p-1 shadow-lg",
        openUpward ? "bottom-full mb-1" : "top-full mt-1"
      )}
    >
      {includeAll && (
        <button
          id={`${id}-opt-0`}
          type="button"
          role="option"
          tabIndex={-1}
          aria-selected={activeIndex === 0}
          onMouseDown={(event) => event.preventDefault()}
          onMouseEnter={() => onHighlight(0)}
          onClick={onSelectAll}
          className={cn(
            "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
            activeIndex === 0
              ? "bg-amber-50 text-amber-900"
              : "text-neutral-800 hover:bg-neutral-50"
          )}
        >
          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700">
            <Users className="h-3.5 w-3.5" />
          </span>
          <span className="min-w-0 flex-1">
            <span className="block font-semibold">@all</span>
            <span className="block truncate text-[11px] text-neutral-500">
              Notify {allRecipientCount}{" "}
              {allRecipientCount === 1 ? "member" : "members"}
            </span>
          </span>
        </button>
      )}

      {members.map((member, idx) => {
        const optionIndex = memberOffset + idx;
        const isActive = activeIndex === optionIndex;
        const hasCollisionSuffix = member.displayToken !== member.name;
        const suffixPart = hasCollisionSuffix
          ? member.displayToken.slice(member.name.length)
          : "";
        const sublabel = [
          suffixPart || null,
          member.githubUsername ? `@${member.githubUsername}` : null,
          member.specialty || member.role || null,
        ]
          .filter(Boolean)
          .join(" · ");

        return (
          <button
            key={member.id}
            id={`${id}-opt-${optionIndex}`}
            type="button"
            role="option"
            tabIndex={-1}
            aria-selected={isActive}
            onMouseDown={(event) => event.preventDefault()}
            onMouseEnter={() => onHighlight(optionIndex)}
            onClick={() => onSelectMember(member)}
            className={cn(
              "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-xs transition-colors",
              isActive
                ? "bg-primary-50 text-primary-900"
                : "text-neutral-800 hover:bg-neutral-50"
            )}
          >
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary-100 text-[10px] font-semibold text-primary-700">
              {member.initials}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate font-medium">{member.name}</span>
              {sublabel && (
                <span className="block truncate text-[11px] text-neutral-500">
                  {sublabel}
                </span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
};
