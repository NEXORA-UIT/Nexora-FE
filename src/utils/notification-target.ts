import type { NotificationDto } from "@/apis/notifications.api";
import { boardApi, cardApi, listApi } from "@/apis";
import { ApiError } from "@/apis/client";
import { captureAuthSession, isCurrentAuthSession } from "./auth-session-generation";

export type NotificationTargetInput = Pick<NotificationDto, "boardId" | "cardId">;
export type NotificationTargetResult =
  | { kind: "none" }
  | { kind: "active"; boardId: string; cardId: null; listId: null }
  | { kind: "active"; boardId: string; cardId: string; listId: string }
  | { kind: "unavailable"; reason: "archived" | "not-found-or-denied" | "missing-parent" }
  | {
      kind: "retryable";
      reason: "transport" | "inconsistent-data" | "verification-error";
      status?: number;
    }
  | { kind: "cancelled" };

export type NotificationActivationOutcome =
  | { kind: "navigated"; path: string }
  | { kind: "no-target" }
  | { kind: "unavailable" }
  | { kind: "retryable"; stage: "mark-read" | "target" }
  | { kind: "cancelled" };

const validId = (id: unknown): id is string => typeof id === "string" && id.trim().length > 0;

export async function verifyNotificationTarget(
  input: NotificationTargetInput,
  options?: { isCurrent?: () => boolean }
): Promise<NotificationTargetResult> {
  const session = captureAuthSession();
  const isCurrent = () => isCurrentAuthSession(session) && (options?.isCurrent?.() ?? true);
  if (!isCurrent()) return { kind: "cancelled" };
  if (input.cardId === null && input.boardId === null) return { kind: "none" };

  let missingParent: { boardId: string; listId: string } | undefined;
  try {
    // Separate REST reads are not an atomic snapshot. Only relationship
    // inconsistencies get one bounded whole-chain recheck; HTTP errors do not.
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!isCurrent()) return { kind: "cancelled" };
      if (input.cardId === null) {
        if (!validId(input.boardId)) continue;
        const board = await boardApi.getBoard(input.boardId);
        if (!isCurrent()) return { kind: "cancelled" };
        if (!board || board.id !== input.boardId) continue;
        if (board.status === "archived") return { kind: "unavailable", reason: "archived" };
        if (board.status === "active")
          return { kind: "active", boardId: board.id, cardId: null, listId: null };
        continue;
      }

      if (!validId(input.cardId)) continue;
      const card = await cardApi.getCardById(input.cardId);
      if (!isCurrent()) return { kind: "cancelled" };
      if (
        !card ||
        card.id !== input.cardId ||
        !validId(card.boardId) ||
        !validId(card.listId) ||
        (card.status !== "ACTIVE" && card.status !== "ARCHIVED")
      )
        continue;
      if (card.status === "ARCHIVED") return { kind: "unavailable", reason: "archived" };

      const [boardResult, listsResult] = await Promise.allSettled([
        boardApi.getBoard(card.boardId),
        listApi.getBoardLists(card.boardId, { includeArchived: true }),
      ]);
      if (!isCurrent()) return { kind: "cancelled" };

      // A sibling transport failure must not hide confirmed unavailability.
      // Both reads retain the API client's timeout; this adds no retry.
      for (const result of [boardResult, listsResult]) {
        if (
          result.status === "rejected" &&
          result.reason instanceof ApiError &&
          (result.reason.status === 403 || result.reason.status === 404)
        )
          return { kind: "unavailable", reason: "not-found-or-denied" };
      }
      if (
        boardResult.status === "fulfilled" &&
        boardResult.value?.id === card.boardId &&
        boardResult.value.status === "archived"
      )
        return { kind: "unavailable", reason: "archived" };

      const lists = listsResult.status === "fulfilled" ? listsResult.value : undefined;
      const ids = new Set<string>();
      const coherent =
        Array.isArray(lists) &&
        lists.every((list) => {
          if (
            !list ||
            !validId(list.id) ||
            list.boardId !== card.boardId ||
            (list.status !== "ACTIVE" && list.status !== "ARCHIVED") ||
            ids.has(list.id)
          )
            return false;
          ids.add(list.id);
          return true;
        });
      const parent = coherent ? lists?.find((list) => list.id === card.listId) : undefined;
      if (parent?.status === "ARCHIVED") return { kind: "unavailable", reason: "archived" };

      if (boardResult.status === "rejected") throw boardResult.reason;
      if (listsResult.status === "rejected") throw listsResult.reason;
      const board = boardResult.value;
      if (
        !board ||
        board.id !== card.boardId ||
        (board.status !== "active" && board.status !== "archived") ||
        !coherent
      )
        continue;
      if (!parent) {
        if (missingParent?.boardId === card.boardId && missingParent.listId === card.listId) {
          return { kind: "unavailable", reason: "missing-parent" };
        }
        missingParent = { boardId: card.boardId, listId: card.listId };
        continue;
      }
      return { kind: "active", boardId: card.boardId, cardId: card.id, listId: card.listId };
    }
    return { kind: "retryable", reason: "inconsistent-data" };
  } catch (error) {
    if (!isCurrent()) return { kind: "cancelled" };
    if (error instanceof ApiError) {
      if (error.status === 403 || error.status === 404)
        return { kind: "unavailable", reason: "not-found-or-denied" };
      return {
        kind: "retryable",
        reason:
          error.status === 0 || error.status === 408 || (error.status >= 500 && error.status < 600)
            ? "transport"
            : "verification-error",
        status: error.status,
      };
    }
    return { kind: "retryable", reason: "verification-error" };
  }
}
