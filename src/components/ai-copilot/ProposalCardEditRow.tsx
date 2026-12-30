import React from "react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { cn } from "@/lib/utils";
import type { BoardMember, KanbanCard, KanbanList } from "@/types";
import type { AiCardPriority } from "@/types/ai";
import type { ProposalDraftItem } from "./proposal-utils";

export interface ProposalCardEditRowProps {
  actionType: string;
  draftItem: ProposalDraftItem;
  lists: KanbanList[];
  members: BoardMember[];
  cardsById: Map<string, KanbanCard>;
  isBatch: boolean;
  isEditing: boolean;
  canInteract: boolean;
  onToggleSelected: () => void;
  onChange: (patch: Partial<ProposalDraftItem>) => void;
}

const PRIORITIES: AiCardPriority[] = ["LOW", "MEDIUM", "HIGH", "URGENT"];

function formatCardLabel(cardId: string, cardsById: Map<string, KanbanCard>): string {
  const card = cardsById.get(cardId);
  if (!card) return cardId ? `Card (${cardId.slice(0, 8)})` : "Unknown card";
  return card.code ? `${card.code}: ${card.title}` : card.title;
}

function formatListName(listId: string, lists: KanbanList[]): string {
  if (!listId) return "Default list";
  return lists.find((l) => l.id === listId)?.name ?? `List (${listId.slice(0, 8)})`;
}

function isDoneList(listId: string, lists: KanbanList[]): boolean {
  const list = lists.find((l) => l.id === listId);
  if (!list) return false;
  return list.category === "DONE" || list.name.trim().toLowerCase() === "done";
}

export const ProposalCardEditRow: React.FC<ProposalCardEditRowProps> = ({
  actionType,
  draftItem,
  lists,
  members,
  cardsById,
  isBatch,
  isEditing,
  canInteract,
  onToggleSelected,
  onChange,
}) => {
  const membersById = new Map(members.map((m) => [m.id, m]));
  const toggleAssignee = (memberId: string) => {
    const exists = draftItem.assigneeIds.includes(memberId);
    const next = exists
      ? draftItem.assigneeIds.filter((id) => id !== memberId)
      : [...draftItem.assigneeIds, memberId];
    onChange({ assigneeIds: next });
  };

  const showDoneWarning = actionType === "MOVE_CARD" && isDoneList(draftItem.listId, lists);

  return (
    <div
      className={cn(
        "py-2 text-xs transition-opacity",
        !draftItem.selected && "opacity-50"
      )}
    >
      <div className="flex items-start gap-2.5">
        {isBatch && (
          <input
            type="checkbox"
            checked={draftItem.selected}
            disabled={!canInteract}
            onChange={onToggleSelected}
            aria-label={`Select ${draftItem.title || draftItem.dependsOnCardId || "item"}`}
            className="mt-0.5 h-3.5 w-3.5 rounded border-neutral-300 text-primary-600 focus:ring-primary-500 disabled:cursor-not-allowed"
          />
        )}

        <div className="min-w-0 flex-1 space-y-1">
          {/* Read-only summary view */}
          {!isEditing && (
            <>
              {(actionType === "CREATE_CARD" || actionType === "CREATE_CARDS_BATCH") && (
                <div className="space-y-0.5">
                  <p className="font-medium text-neutral-900">
                    {draftItem.title || "(Untitled card)"}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    {[
                      draftItem.priority || null,
                      formatListName(draftItem.listId, lists),
                      draftItem.dueDate ? `Due ${draftItem.dueDate}` : null,
                      draftItem.assigneeIds.length > 0
                        ? draftItem.assigneeIds
                            .map((id) => membersById.get(id)?.name ?? id.slice(0, 6))
                            .join(", ")
                        : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                </div>
              )}

              {actionType === "BREAKDOWN_CARD_TASKS" && (
                <p className="font-medium text-neutral-800">{draftItem.title}</p>
              )}

              {actionType === "RESCHEDULE_CARD" && (() => {
                const current = cardsById.get(draftItem.cardId);
                const prevStart = current?.startDate ? current.startDate.slice(0, 10) : "—";
                const prevDue = current?.dueDate ? current.dueDate.slice(0, 10) : "—";
                return (
                  <div className="space-y-0.5">
                    <p className="font-medium text-neutral-900">
                      {formatCardLabel(draftItem.cardId, cardsById)}
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      Start:{" "}
                      {current && <span className="text-neutral-400 line-through">{prevStart}</span>}
                      {current && " → "}
                      <span className="font-medium text-neutral-900">{draftItem.startDate || "—"}</span>
                      {" · "}Due:{" "}
                      {current && <span className="text-neutral-400 line-through">{prevDue}</span>}
                      {current && " → "}
                      <span className="font-medium text-neutral-900">{draftItem.dueDate || "—"}</span>
                    </p>
                  </div>
                );
              })()}

              {actionType === "REASSIGN_CARD" && (() => {
                const current = cardsById.get(draftItem.cardId);
                const prevAssignees = current?.assignees?.map((a) => a.name).join(", ") || "Unassigned";
                const nextAssignees =
                  draftItem.assigneeIds.length > 0
                    ? draftItem.assigneeIds
                        .map((id) => membersById.get(id)?.name ?? id.slice(0, 6))
                        .join(", ")
                    : "Unassigned";
                return (
                  <div className="space-y-0.5">
                    <p className="font-medium text-neutral-900">
                      {formatCardLabel(draftItem.cardId, cardsById)}
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      Assignees:{" "}
                      {current && <span className="text-neutral-400 line-through">{prevAssignees}</span>}
                      {current && " → "}
                      <span className="font-medium text-neutral-900">{nextAssignees}</span>
                    </p>
                  </div>
                );
              })()}

              {actionType === "MOVE_CARD" && (() => {
                const currentList = lists.find((l) =>
                  l.cards.some((c) => c.id === draftItem.cardId)
                );
                return (
                  <div className="space-y-0.5">
                    <p className="font-medium text-neutral-900">
                      {formatCardLabel(draftItem.cardId, cardsById)}
                    </p>
                    <p className="text-[11px] text-neutral-600">
                      List:{" "}
                      {currentList && (
                        <>
                          <span className="text-neutral-400 line-through">{currentList.name}</span>
                          {" → "}
                        </>
                      )}
                      <span className="font-medium text-neutral-900">
                        {formatListName(draftItem.listId, lists)}
                      </span>
                    </p>
                  </div>
                );
              })()}

              {actionType === "UPDATE_CARD" && (() => {
                const current = cardsById.get(draftItem.cardId);
                return (
                  <div className="space-y-0.5">
                    <p className="font-medium text-neutral-900">
                      {formatCardLabel(draftItem.cardId, cardsById)}
                    </p>
                    <div className="space-y-0.5 text-[11px] text-neutral-600">
                      {draftItem.title && (
                        <p>
                          Title:{" "}
                          {current && current.title !== draftItem.title && (
                            <>
                              <span className="text-neutral-400 line-through">{current.title}</span>
                              {" → "}
                            </>
                          )}
                          <span className="font-medium text-neutral-900">{draftItem.title}</span>
                        </p>
                      )}
                      {draftItem.priority && (
                        <p>
                          Priority:{" "}
                          {current && current.priority !== draftItem.priority && (
                            <>
                              <span className="text-neutral-400 line-through">{current.priority}</span>
                              {" → "}
                            </>
                          )}
                          <span className="font-medium text-neutral-900">{draftItem.priority}</span>
                        </p>
                      )}
                      {draftItem.dueDate && (
                        <p>
                          Due: <span className="font-medium text-neutral-900">{draftItem.dueDate}</span>
                        </p>
                      )}
                      {draftItem.description && (
                        <p className="line-clamp-2 text-neutral-500">{draftItem.description}</p>
                      )}
                    </div>
                  </div>
                );
              })()}

              {actionType === "ADD_CARD_COMMENT" && (
                <div className="space-y-0.5">
                  <p className="font-medium text-neutral-900">
                    Comment on {formatCardLabel(draftItem.cardId, cardsById)}
                  </p>
                  <p className="rounded-md border border-neutral-100 bg-neutral-50 px-2 py-1 text-[11px] text-neutral-700">
                    {draftItem.description || "(Empty comment)"}
                  </p>
                </div>
              )}

              {actionType === "CREATE_QUICK_NOTE" && (
                <div className="space-y-0.5">
                  <p className="font-medium text-neutral-900">
                    {draftItem.title || "(Untitled quick note)"}
                  </p>
                  {draftItem.description && (
                    <p className="line-clamp-3 text-[11px] text-neutral-600">
                      {draftItem.description}
                    </p>
                  )}
                </div>
              )}

              {actionType === "ARCHIVE_CARD" && (
                <div className="space-y-0.5">
                  <p className="font-medium text-rose-700">
                    Archive {formatCardLabel(draftItem.cardId, cardsById)}
                  </p>
                  <p className="text-[11px] text-neutral-500">
                    The card will be moved out of active columns.
                  </p>
                </div>
              )}

              {(actionType === "UPDATE_CARD" ||
                actionType === "CREATE_QUICK_NOTE") && (
                <div className="space-y-1.5">
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">Title</span>
                    <input
                      type="text"
                      value={draftItem.title}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ title: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">
                      {actionType === "CREATE_QUICK_NOTE" ? "Content" : "Description"}
                    </span>
                    <textarea
                      rows={2}
                      value={draftItem.description}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ description: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {actionType === "ADD_CARD_COMMENT" && (
                <label className="block space-y-0.5">
                  <span className="text-[10px] font-medium text-neutral-500">Comment</span>
                  <textarea
                    rows={2}
                    value={draftItem.description}
                    disabled={!canInteract}
                    onChange={(e) => onChange({ description: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                  />
                </label>
              )}

              {actionType === "LINK_DEPENDENCIES" && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-800">
                  <span className="font-medium">
                    {formatCardLabel(draftItem.cardId, cardsById)}
                  </span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-neutral-400" />
                  <span className="text-neutral-500">depends on</span>
                  <span className="font-medium">
                    {formatCardLabel(draftItem.dependsOnCardId, cardsById)}
                  </span>
                </div>
              )}
            </>
          )}

          {/* Editable form view */}
          {isEditing && draftItem.selected && (
            <div className="space-y-2">
              {(actionType === "CREATE_CARD" || actionType === "CREATE_CARDS_BATCH") && (
                <>
                  <div className="grid gap-1.5 sm:grid-cols-2">
                    <label className="space-y-0.5 sm:col-span-2">
                      <span className="text-[10px] font-medium text-neutral-500">Title</span>
                      <input
                        type="text"
                        value={draftItem.title}
                        disabled={!canInteract}
                        onChange={(e) => onChange({ title: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-0.5 sm:col-span-2">
                      <span className="text-[10px] font-medium text-neutral-500">Description</span>
                      <textarea
                        rows={2}
                        value={draftItem.description}
                        disabled={!canInteract}
                        onChange={(e) => onChange({ description: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-medium text-neutral-500">Priority</span>
                      <select
                        value={draftItem.priority}
                        disabled={!canInteract}
                        onChange={(e) =>
                          onChange({ priority: e.target.value as AiCardPriority | "" })
                        }
                        className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      >
                        <option value="">Default (MEDIUM)</option>
                        {PRIORITIES.map((p) => (
                          <option key={p} value={p}>
                            {p}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-medium text-neutral-500">List</span>
                      <select
                        value={draftItem.listId}
                        disabled={!canInteract}
                        onChange={(e) => onChange({ listId: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      >
                        <option value="">Default list (TODO)</option>
                        {lists.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name}
                          </option>
                        ))}
                      </select>
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-medium text-neutral-500">Start date</span>
                      <input
                        type="date"
                        value={draftItem.startDate}
                        disabled={!canInteract}
                        onChange={(e) => onChange({ startDate: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      />
                    </label>
                    <label className="space-y-0.5">
                      <span className="text-[10px] font-medium text-neutral-500">Due date</span>
                      <input
                        type="date"
                        value={draftItem.dueDate}
                        disabled={!canInteract}
                        onChange={(e) => onChange({ dueDate: e.target.value })}
                        className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                      />
                    </label>
                  </div>
                  {members.length > 0 && (
                    <div className="space-y-1">
                      <span className="text-[10px] font-medium text-neutral-500">Assignees</span>
                      <div className="flex flex-wrap gap-1.5">
                        {members.map((member) => {
                          const checked = draftItem.assigneeIds.includes(member.id);
                          return (
                            <button
                              key={member.id}
                              type="button"
                              disabled={!canInteract}
                              onClick={() => toggleAssignee(member.id)}
                              className={cn(
                                "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                                checked
                                  ? "border-primary-300 bg-primary-50 text-primary-700"
                                  : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                              )}
                            >
                              {member.name}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </>
              )}

              {actionType === "BREAKDOWN_CARD_TASKS" && (
                <label className="block space-y-0.5">
                  <span className="text-[10px] font-medium text-neutral-500">Task title</span>
                  <input
                    type="text"
                    value={draftItem.title}
                    disabled={!canInteract}
                    onChange={(e) => onChange({ title: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                  />
                </label>
              )}

              {actionType === "RESCHEDULE_CARD" && (
                <div className="grid gap-1.5 sm:grid-cols-2">
                  <p className="text-[11px] font-medium text-neutral-700 sm:col-span-2">
                    {formatCardLabel(draftItem.cardId, cardsById)}
                  </p>
                  <label className="space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">Start date</span>
                    <input
                      type="date"
                      value={draftItem.startDate}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ startDate: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                  <label className="space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">Due date</span>
                    <input
                      type="date"
                      value={draftItem.dueDate}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ dueDate: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {actionType === "REASSIGN_CARD" && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-neutral-700">
                    {formatCardLabel(draftItem.cardId, cardsById)}
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {members.map((member) => {
                      const checked = draftItem.assigneeIds.includes(member.id);
                      return (
                        <button
                          key={member.id}
                          type="button"
                          disabled={!canInteract}
                          onClick={() => toggleAssignee(member.id)}
                          className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-medium transition-colors",
                            checked
                              ? "border-primary-300 bg-primary-50 text-primary-700"
                              : "border-neutral-200 bg-white text-neutral-600 hover:bg-neutral-50"
                          )}
                        >
                          {member.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {actionType === "MOVE_CARD" && (
                <div className="space-y-1">
                  <p className="text-[11px] font-medium text-neutral-700">
                    {formatCardLabel(draftItem.cardId, cardsById)}
                  </p>
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">Target list</span>
                    <select
                      value={draftItem.listId}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ listId: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 bg-white px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    >
                      {lists.map((l) => (
                        <option key={l.id} value={l.id}>
                          {l.name}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
              )}

              {(actionType === "UPDATE_CARD" ||
                actionType === "CREATE_QUICK_NOTE") && (
                <div className="space-y-1.5">
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">Title</span>
                    <input
                      type="text"
                      value={draftItem.title}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ title: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                  <label className="block space-y-0.5">
                    <span className="text-[10px] font-medium text-neutral-500">
                      {actionType === "CREATE_QUICK_NOTE" ? "Content" : "Description"}
                    </span>
                    <textarea
                      rows={2}
                      value={draftItem.description}
                      disabled={!canInteract}
                      onChange={(e) => onChange({ description: e.target.value })}
                      className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                    />
                  </label>
                </div>
              )}

              {actionType === "ADD_CARD_COMMENT" && (
                <label className="block space-y-0.5">
                  <span className="text-[10px] font-medium text-neutral-500">Comment</span>
                  <textarea
                    rows={2}
                    value={draftItem.description}
                    disabled={!canInteract}
                    onChange={(e) => onChange({ description: e.target.value })}
                    className="w-full rounded-md border border-neutral-300 px-2 py-1 text-xs focus:border-primary-500 focus:outline-none"
                  />
                </label>
              )}

              {actionType === "LINK_DEPENDENCIES" && (
                <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-neutral-700">
                  <span className="font-medium">
                    {formatCardLabel(draftItem.cardId, cardsById)}
                  </span>
                  <ArrowRight className="h-3 w-3 shrink-0 text-neutral-400" />
                  <span className="text-neutral-500">depends on</span>
                  <span className="font-medium">
                    {formatCardLabel(draftItem.dependsOnCardId, cardsById)}
                  </span>
                </div>
              )}
            </div>
          )}

          {showDoneWarning && (
            <p className="flex items-center gap-1 text-[11px] text-amber-700">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              Moving to Done requires all upstream dependencies to be completed.
            </p>
          )}

          {draftItem.reason && (
            <p className="text-[11px] text-neutral-500">{draftItem.reason}</p>
          )}

          {draftItem.assignmentWarning && (
            <p className="flex items-center gap-1 text-[11px] text-amber-700">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {draftItem.assignmentWarning}
            </p>
          )}
        </div>
      </div>
    </div>
  );
};
