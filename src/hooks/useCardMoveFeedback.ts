import * as React from "react";
import { toast } from "sonner";
import type { CardMoveResult, KanbanList, MoveCardInput } from "@/types";
import { captureAuthSession, isCurrentAuthSession } from "@/utils/auth-session-generation";

interface MoveAttempt {
  token: number;
  state: "pending" | "failed";
  targetListId: string;
  previousId?: string;
  nextId?: string;
  originalListId: string;
  originalPosition: number;
  updatedAt: string;
  checking?: boolean;
}

function isTimestampNewer(candidate: string, previous: string): boolean {
  const candidateMs = Date.parse(candidate);
  const previousMs = Date.parse(previous);
  if (!Number.isFinite(candidateMs) || !Number.isFinite(previousMs)) return false;
  return candidateMs > previousMs;
}

export function useCardMoveFeedback({
  lists,
  refreshVersion = 0,
  onCheckMove,
  onCommitMoveCard,
}: {
  lists: KanbanList[];
  refreshVersion?: number;
  onCheckMove?: () => Promise<void>;
  onCommitMoveCard: (
    cardId: string,
    payload: MoveCardInput
  ) => Promise<CardMoveResult> | CardMoveResult;
}) {
  const [attempts, setAttempts] = React.useState<Record<string, MoveAttempt>>({});
  const attemptsRef = React.useRef(attempts);
  const sequence = React.useRef(0);
  const mounted = React.useRef(true);
  const session = React.useRef(captureAuthSession());
  const checkRef = React.useRef<Promise<void> | null>(null);
  const update = React.useCallback((next: Record<string, MoveAttempt>) => {
    attemptsRef.current = next;
    setAttempts(next);
  }, []);
  const current = React.useCallback(
    () => mounted.current && isCurrentAuthSession(session.current),
    []
  );
  React.useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);
  const dismiss = React.useCallback(
    (id: string) => {
      const next = { ...attemptsRef.current };
      delete next[id];
      update(next);
    },
    [update]
  );

  const commit = async (id: string, payload: MoveCardInput, preview: KanbanList[]) => {
    if (!current() || attemptsRef.current[id]?.state === "pending")
      return { status: "cancelled" } as const;
    const original = lists.flatMap((l) => l.cards).find((c) => c.id === id);
    const destination = preview.find((l) => l.id === payload.targetListId);
    if (!original || !destination) return { status: "cancelled" } as const;
    const index = destination.cards.findIndex((c) => c.id === id);
    const token = ++sequence.current;
    update({
      ...attemptsRef.current,
      [id]: {
        token,
        state: "pending",
        targetListId: payload.targetListId,
        previousId: destination.cards[index - 1]?.id,
        nextId: destination.cards[index + 1]?.id,
        originalListId: original.listId,
        originalPosition: original.position,
        updatedAt: original.updatedAt,
      },
    });
    let result: CardMoveResult;
    try {
      result = await onCommitMoveCard(id, payload);
    } catch {
      result = { status: "failed" };
    }
    if (!current() || attemptsRef.current[id]?.token !== token)
      return { status: "cancelled" } as const;
    if (result.status === "failed") {
      update({ ...attemptsRef.current, [id]: { ...attemptsRef.current[id], state: "failed" } });
    } else dismiss(id);
    return result;
  };

  // Only a newly applied successful GET snapshot may confirm an uncertain move.
  const versionRef = React.useRef(refreshVersion);
  React.useEffect(() => {
    if (versionRef.current === refreshVersion || !current()) return;
    versionRef.current = refreshVersion;
    const next = { ...attemptsRef.current };
    let changed = false;
    for (const [id, attempt] of Object.entries(next)) {
      if (attempt.state !== "failed") continue;
      const list = lists.find((l) => l.cards.some((c) => c.id === id));
      const card = list?.cards.find((c) => c.id === id);
      if (!list || !card) {
        delete next[id];
        changed = true;
        continue;
      }
      const index = list.cards.findIndex((c) => c.id === id);
      const matchesOrder =
        list.cards[index - 1]?.id === attempt.previousId &&
        list.cards[index + 1]?.id === attempt.nextId;
      if (
        list.id === attempt.targetListId &&
        matchesOrder &&
        isTimestampNewer(card.updatedAt, attempt.updatedAt)
      ) {
        delete next[id];
        changed = true;
        toast.success("Move confirmed saved");
      } else if (list.id !== attempt.originalListId || card.position !== attempt.originalPosition) {
        // Report once per attempt; keep the dismissible error until another drag.
        if (attempt.originalListId !== list.id || attempt.originalPosition !== card.position) {
          next[id] = { ...attempt, originalListId: list.id, originalPosition: card.position };
          changed = true;
          toast.info("Card position changed. Check it before dragging again.");
        }
      }
    }
    if (changed) update(next);
  }, [refreshVersion, lists, current, update]);

  const check = React.useCallback(
    async (id?: string) => {
      if (!onCheckMove || !current()) return;
      if (checkRef.current) return checkRef.current;
      const failed = Object.entries(attemptsRef.current).filter(
        ([key, a]) => a.state === "failed" && (!id || key === id)
      );
      if (!failed.length) return;
      const next = { ...attemptsRef.current };
      for (const [key, attempt] of failed) next[key] = { ...attempt, checking: true };
      update(next);
      const job = (async () => {
        try {
          await onCheckMove();
        } catch {
          /* Keep the error label for manual checking. */
        } finally {
          if (current()) {
            const after = { ...attemptsRef.current };
            for (const [key, attempt] of failed) {
              if (after[key]?.token === attempt.token)
                after[key] = { ...after[key], checking: false };
            }
            update(after);
          }
          checkRef.current = null;
        }
      })();
      checkRef.current = job;
      return job;
    },
    [onCheckMove, current, update]
  );
  React.useEffect(() => {
    const online = () => {
      void check();
    };
    window.addEventListener("online", online);
    return () => window.removeEventListener("online", online);
  }, [check]);

  return {
    attempts,
    commit,
    dismiss,
    check,
    isPending: (id: string) => attemptsRef.current[id]?.state === "pending",
  };
}
