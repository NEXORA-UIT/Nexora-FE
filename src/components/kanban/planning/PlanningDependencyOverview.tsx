import * as React from "react";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  CheckCircle2,
  Circle,
  Clock,
  Link2,
  Loader2,
  Plus,
  Search,
  Unlink,
  X,
} from "lucide-react";
import {
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogRoot,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { KanbanCard } from "@/types";
import {
  getPrerequisiteStatusInfo,
  isCardOverdue,
  type PrerequisiteStatusInfo,
} from "@/utils";
import { AddDependencyDialog } from "./AddDependencyDialog";

export interface PlanningDependencyOverviewProps {
  cards: KanbanCard[];
  allCards?: KanbanCard[];
  cardCategories?: ReadonlyMap<string, string>;
  onCardClick: (cardId: string) => void;
  canManage?: boolean;
  hasActiveFilter?: boolean;
  isHydrating?: boolean;
  onAddDependency?: (cardId: string, prerequisiteCardId: string) => Promise<void>;
  onDeleteDependency?: (cardId: string, dependencyId: string) => Promise<void>;
}

interface DependencyLinkRow {
  depId: string;
  dependentCardId: string;
  peerCardId: string;
  peerCode: string;
  peerTitle: string;
  peerExists: boolean;
  statusInfo: PrerequisiteStatusInfo;
  isOverdue: boolean;
}

interface CardDependencyGroup {
  card: KanbanCard;
  blockedBy: DependencyLinkRow[];
  blocking: DependencyLinkRow[];
}

function StatusBadge({ statusInfo }: { statusInfo: PrerequisiteStatusInfo }) {
  if (statusInfo.key === "DONE") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
        <CheckCircle2 className="h-3 w-3" />
        <span>{statusInfo.label}</span>
      </span>
    );
  }
  if (statusInfo.key === "IN_PROGRESS") {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700">
        <Clock className="h-3 w-3" />
        <span>{statusInfo.label}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-md border border-neutral-200 bg-neutral-100 px-2 py-0.5 text-[11px] font-semibold text-neutral-600">
      <Circle className="h-3 w-3" />
      <span>{statusInfo.label}</span>
    </span>
  );
}

export const PlanningDependencyOverview: React.FC<PlanningDependencyOverviewProps> = ({
  cards,
  allCards,
  cardCategories,
  onCardClick,
  canManage = false,
  hasActiveFilter = false,
  isHydrating = false,
  onAddDependency,
  onDeleteDependency,
}) => {
  const [confirmingKey, setConfirmingKey] = React.useState<string | null>(null);
  const [deletingKey, setDeletingKey] = React.useState<string | null>(null);
  const [linkTargetCardId, setLinkTargetCardId] = React.useState<string | null>(null);
  const [isSourcePickerOpen, setIsSourcePickerOpen] = React.useState(false);
  const [sourceSearch, setSourceSearch] = React.useState("");

  const effectiveAllCards = allCards ?? cards;
  const linkTargetCard = React.useMemo(
    () =>
      linkTargetCardId
        ? effectiveAllCards.find((candidate) => candidate.id === linkTargetCardId && candidate.status === "ACTIVE") ?? null
        : null,
    [effectiveAllCards, linkTargetCardId]
  );

  const { groups, totalEdges, visibleEdges, validConfirmKeys, anyBoardEdges } = React.useMemo(() => {
    const allCardMap = new Map<string, KanbanCard>(effectiveAllCards.map((c) => [c.id, c]));
    const blockedByMap = new Map<string, DependencyLinkRow[]>();
    const blockingMap = new Map<string, DependencyLinkRow[]>();
    let boardEdgeCount = 0;

    for (const card of effectiveAllCards) {
      if (card.status !== "ACTIVE") continue;
      if (!card.dependencies || card.dependencies.length === 0) continue;
      const sourceCategory = cardCategories?.get(card.id) ?? card.statusGroup;
      const sourceStatusInfo = getPrerequisiteStatusInfo(sourceCategory, false);
      const sourceOverdue = isCardOverdue(card, sourceCategory ?? "TODO");

      for (const dep of card.dependencies) {
        boardEdgeCount += 1;
        const prereqCard = allCardMap.get(dep.prerequisiteCardId);
        const prereqCategory =
          cardCategories?.get(dep.prerequisiteCardId) ??
          prereqCard?.statusGroup ??
          dep.prerequisiteStatus;
        const prereqStatusInfo = getPrerequisiteStatusInfo(prereqCategory, dep.isCompleted);
        const prereqOverdue = prereqCard
          ? isCardOverdue(prereqCard, prereqCategory ?? "TODO")
          : false;

        const incomingList = blockedByMap.get(card.id) ?? [];
        incomingList.push({
          depId: dep.id,
          dependentCardId: card.id,
          peerCardId: dep.prerequisiteCardId,
          peerCode: prereqCard?.code ?? dep.prerequisiteCode,
          peerTitle: prereqCard?.title ?? dep.prerequisiteTitle,
          peerExists: Boolean(prereqCard),
          statusInfo: prereqStatusInfo,
          isOverdue: prereqOverdue,
        });
        blockedByMap.set(card.id, incomingList);

        const outgoingList = blockingMap.get(dep.prerequisiteCardId) ?? [];
        outgoingList.push({
          depId: dep.id,
          dependentCardId: card.id,
          peerCardId: card.id,
          peerCode: card.code,
          peerTitle: card.title,
          peerExists: true,
          statusInfo: sourceStatusInfo,
          isOverdue: sourceOverdue,
        });
        blockingMap.set(dep.prerequisiteCardId, outgoingList);
      }
    }

    const visibleGroups: CardDependencyGroup[] = [];
    const seenVisibleEdges = new Set<string>();
    const confirmKeys = new Set<string>();
    for (const card of cards) {
      if (card.status !== "ACTIVE") continue;
      const blockedBy = blockedByMap.get(card.id) ?? [];
      const blocking = blockingMap.get(card.id) ?? [];
      if (blockedBy.length > 0 || blocking.length > 0) {
        visibleGroups.push({ card, blockedBy, blocking });
        for (const row of blockedBy) {
          seenVisibleEdges.add(`${row.dependentCardId}:${row.depId}`);
          confirmKeys.add(`in:${row.dependentCardId}:${row.depId}`);
        }
        for (const row of blocking) {
          seenVisibleEdges.add(`${row.dependentCardId}:${row.depId}`);
          confirmKeys.add(`out:${row.dependentCardId}:${row.depId}`);
        }
      }
    }

    visibleGroups.sort((a, b) => {
      if (Boolean(a.card.isBlocked) !== Boolean(b.card.isBlocked)) {
        return a.card.isBlocked ? -1 : 1;
      }
      return a.card.code.localeCompare(b.card.code);
    });

    return {
      groups: visibleGroups,
      totalEdges: boardEdgeCount,
      visibleEdges: seenVisibleEdges.size,
      validConfirmKeys: confirmKeys,
      anyBoardEdges: boardEdgeCount > 0,
    };
  }, [cards, effectiveAllCards, cardCategories]);

  React.useEffect(() => {
    if (!canManage) {
      setConfirmingKey(null);
      setLinkTargetCardId(null);
      setIsSourcePickerOpen(false);
      return;
    }
    if (confirmingKey && !validConfirmKeys.has(confirmingKey)) {
      setConfirmingKey(null);
    }
    if (linkTargetCardId && !linkTargetCard) {
      setLinkTargetCardId(null);
    }
  }, [canManage, confirmingKey, validConfirmKeys, linkTargetCardId, linkTargetCard]);

  const pickerCandidates = React.useMemo(() => {
    const query = sourceSearch.trim().toLowerCase();
    return effectiveAllCards
      .filter((c) => c.status === "ACTIVE")
      .filter(
        (c) =>
          !query ||
          c.code.toLowerCase().includes(query) ||
          c.title.toLowerCase().includes(query)
      )
      .sort((a, b) => a.code.localeCompare(b.code));
  }, [effectiveAllCards, sourceSearch]);

  const handleConfirmUnlink = async (key: string, dependentCardId: string, depId: string) => {
    if (!onDeleteDependency || deletingKey) return;
    setDeletingKey(key);
    try {
      await onDeleteDependency(dependentCardId, depId);
      setConfirmingKey(null);
    } catch {
      // Parent mutation handler surfaces toast; keep confirmation state intact.
    } finally {
      setDeletingKey(null);
    }
  };

  const renderLinkRow = (
    row: DependencyLinkRow,
    direction: "in" | "out",
    ownerCardCode: string
  ) => {
    const key = `${direction}:${row.dependentCardId}:${row.depId}`;
    const isConfirming = confirmingKey === key;
    const isDeleting = deletingKey === key;
    const unlinkLabel =
      direction === "in"
        ? `Unlink prerequisite ${row.peerCode} from ${ownerCardCode}`
        : `Unlink ${row.peerCode} from ${ownerCardCode}`;

    return (
      <div
        key={key}
        className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-neutral-200/80 bg-neutral-50/60 px-2.5 py-2 text-xs"
      >
        {row.peerExists ? (
          <button
            type="button"
            onClick={() => onCardClick(row.peerCardId)}
            className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
          >
            <span className="shrink-0 rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-600 transition-colors group-hover:border-primary-400 group-hover:text-primary-700">
              {row.peerCode}
            </span>
            <span className="truncate font-medium text-neutral-800 transition-colors group-hover:text-primary-700">
              {row.peerTitle}
            </span>
          </button>
        ) : (
          <div className="flex min-w-0 flex-1 items-center gap-2 text-left opacity-75">
            <span className="shrink-0 rounded border border-neutral-200 bg-white px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-500">
              {row.peerCode}
            </span>
            <span className="truncate font-medium text-neutral-500">
              {row.peerTitle}
            </span>
            <span className="shrink-0 rounded border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 text-[10px] font-medium text-neutral-500">
              Unavailable
            </span>
          </div>
        )}

        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {row.isOverdue && row.statusInfo.key !== "DONE" && (
            <span className="inline-flex items-center gap-1 rounded-md border border-error-200 bg-error-50 px-1.5 py-0.5 text-[10px] font-semibold text-error-700">
              <AlertTriangle className="h-2.5 w-2.5" />
              <span>Overdue</span>
            </span>
          )}
          <StatusBadge statusInfo={row.statusInfo} />

          {canManage && onDeleteDependency && (
            isConfirming ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setConfirmingKey(null)}
                  className="cursor-pointer rounded border border-neutral-200 bg-white px-2 py-0.5 text-[11px] font-medium text-neutral-600 hover:bg-neutral-50 disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => void handleConfirmUnlink(key, row.dependentCardId, row.depId)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded bg-error-600 px-2 py-0.5 text-[11px] font-medium text-white hover:bg-error-700 disabled:opacity-50"
                >
                  {isDeleting && <Loader2 className="h-2.5 w-2.5 animate-spin" />}
                  <span>Remove</span>
                </button>
              </div>
            ) : (
              <button
                type="button"
                disabled={Boolean(deletingKey)}
                onClick={() => setConfirmingKey(key)}
                aria-label={unlinkLabel}
                title="Unlink dependency"
                className="inline-flex cursor-pointer items-center gap-1 rounded px-1.5 py-0.5 text-[11px] font-medium text-neutral-500 transition-[background-color,color] duration-150 ease-out hover:bg-error-50 hover:text-error-700 disabled:opacity-50"
              >
                <Unlink className="h-3 w-3" />
                <span>Unlink</span>
              </button>
            )
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-3 rounded-xl border border-neutral-200/80 bg-white p-4 shadow-2xs select-none">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-100 pb-3">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-neutral-100 text-neutral-600">
            <Link2 className="h-4 w-4" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-sm font-semibold tabular-nums text-neutral-900">
                Dependency Relations (
                {hasActiveFilter && visibleEdges !== totalEdges
                  ? `${visibleEdges} of ${totalEdges}`
                  : totalEdges}
                )
              </h3>
              {hasActiveFilter && (
                <span className="rounded-md border border-primary-200 bg-primary-50 px-1.5 py-0.5 text-[10px] font-semibold text-primary-700">
                  Filtered view
                </span>
              )}
              {isHydrating && (
                <span className="inline-flex items-center gap-1 text-[11px] text-neutral-400">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  <span>Syncing links…</span>
                </span>
              )}
            </div>
            <p className="text-xs text-neutral-500">
              Two-way view of Blocked by and Blocking relationships across cards.
            </p>
          </div>
        </div>

        {canManage && onAddDependency && (
          <button
            type="button"
            onClick={() => {
              setSourceSearch("");
              setIsSourcePickerOpen(true);
            }}
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg bg-primary-600 px-3 text-xs font-medium text-white transition-colors hover:bg-primary-700 focus:outline-none focus:ring-2 focus:ring-primary-500/20"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Link dependency</span>
          </button>
        )}
      </div>

      {/* Content */}
      {groups.length === 0 ? (
        <div className="space-y-2 py-8 text-center">
          <p className="text-xs italic text-neutral-400">
            {hasActiveFilter && anyBoardEdges
              ? "No dependencies match the current filter."
              : "No dependencies defined across board cards yet."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {groups.map(({ card, blockedBy, blocking }) => (
            <div
              key={card.id}
              className={`rounded-lg border p-3 ${
                card.isBlocked
                  ? "border-error-200/80 bg-error-50/20"
                  : "border-neutral-200/80 bg-white"
              }`}
            >
              {/* Group Card Header */}
              <div className="flex flex-wrap items-center justify-between gap-2 pb-2">
                <button
                  type="button"
                  onClick={() => onCardClick(card.id)}
                  className="group flex min-w-0 flex-1 cursor-pointer items-center gap-2 text-left"
                >
                  <span className="shrink-0 rounded border border-neutral-200 bg-neutral-100 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-600 transition-colors group-hover:border-primary-400 group-hover:text-primary-700">
                    {card.code}
                  </span>
                  <span className="truncate text-xs font-semibold text-neutral-900 transition-colors group-hover:text-primary-700">
                    {card.title}
                  </span>
                  {card.isBlocked && (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded border border-error-200 bg-error-50 px-1.5 py-0.5 text-[10px] font-semibold text-error-700">
                      <AlertTriangle className="h-2.5 w-2.5" />
                      <span>Blocked</span>
                    </span>
                  )}
                </button>

                {canManage && onAddDependency && (
                  <button
                    type="button"
                    onClick={() => setLinkTargetCardId(card.id)}
                    aria-label={`Link prerequisite for ${card.code}`}
                    className="inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-neutral-200 bg-white px-2 text-[11px] font-medium text-neutral-700 transition-[background-color,border-color,color] duration-150 ease-out hover:border-primary-300 hover:bg-primary-50 hover:text-primary-700"
                  >
                    <Plus className="h-3 w-3" />
                    <span>Link</span>
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {/* Blocked by (incoming prerequisites) */}
                {blockedBy.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1 text-[11px] font-semibold tabular-nums text-neutral-500">
                      <ArrowDownLeft className="h-3 w-3 text-amber-600" />
                      <span>Blocked by ({blockedBy.length})</span>
                    </p>
                    <div className="space-y-1.5">
                      {blockedBy.map((row) => renderLinkRow(row, "in", card.code))}
                    </div>
                  </div>
                )}

                {/* Blocking (outgoing dependent cards) */}
                {blocking.length > 0 && (
                  <div className="space-y-1.5">
                    <p className="flex items-center gap-1 text-[11px] font-semibold tabular-nums text-neutral-500">
                      <ArrowUpRight className="h-3 w-3 text-primary-600" />
                      <span>Blocking ({blocking.length})</span>
                    </p>
                    <div className="space-y-1.5">
                      {blocking.map((row) => renderLinkRow(row, "out", card.code))}
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Header Source Card Picker Dialog */}
      <DialogRoot open={isSourcePickerOpen} onOpenChange={setIsSourcePickerOpen}>
        <DialogContent size="md" aria-labelledby="select-dependent-card-title">
          <DialogHeader>
            <div className="min-w-0 flex-1">
              <DialogTitle
                id="select-dependent-card-title"
                className="text-sm font-semibold text-neutral-900"
              >
                Select dependent card
              </DialogTitle>
              <DialogDescription className="mt-1 text-xs text-neutral-500">
                Choose the card that waits on a prerequisite task.
              </DialogDescription>
            </div>
            <DialogClose asChild>
              <button
                type="button"
                aria-label="Close card picker"
                className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
              >
                <X className="h-4 w-4" />
              </button>
            </DialogClose>
          </DialogHeader>
          <DialogBody className="space-y-3">
            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
              <Input
                value={sourceSearch}
                onChange={(event) => setSourceSearch(event.target.value)}
                placeholder="Search cards by code or title..."
                aria-label="Search dependent cards"
                className="h-10 pl-9"
              />
            </div>
            <div className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
              {pickerCandidates.length === 0 ? (
                <p className="py-6 text-center text-sm text-neutral-500">
                  No matching active cards found.
                </p>
              ) : (
                pickerCandidates.map((candidate) => (
                  <button
                    key={candidate.id}
                    type="button"
                    onClick={() => {
                      setIsSourcePickerOpen(false);
                      setLinkTargetCardId(candidate.id);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded-lg border border-neutral-200 p-2.5 text-left text-xs text-neutral-800 transition-colors hover:border-primary-300 hover:bg-primary-50/40"
                  >
                    <span className="shrink-0 rounded border border-neutral-200 bg-neutral-50 px-1.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums text-neutral-600">
                      {candidate.code}
                    </span>
                    <span className="truncate font-medium">{candidate.title}</span>
                  </button>
                ))
              )}
            </div>
          </DialogBody>
        </DialogContent>
      </DialogRoot>

      {/* Prerequisite Selection Dialog (reused from CardDetailDependencies) */}
      {linkTargetCard && onAddDependency && (
        <AddDependencyDialog
          open={Boolean(linkTargetCard)}
          onOpenChange={(open) => {
            if (!open) setLinkTargetCardId(null);
          }}
          card={linkTargetCard}
          boardCards={effectiveAllCards}
          onAddDependency={(prereqId) => onAddDependency(linkTargetCard.id, prereqId)}
        />
      )}
    </div>
  );
};
