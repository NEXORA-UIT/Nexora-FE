import { describe, expect, it } from "vitest";
import { ApiError } from "@/apis/client";
import type { AiProposalSummary } from "@/types/ai";
import {
  buildEditedPayload,
  buildInitialDraft,
  canonicalizeDecisionSignature,
  extractProposalMeta,
  formatActionTypeLabel,
  formatDecisionResult,
  generateIdempotencyKey,
  mapProposalError,
} from "../proposal-utils";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function makeProposal(overrides: Partial<AiProposalSummary> = {}): AiProposalSummary {
  return {
    id: "prop-1",
    boardId: "board-1",
    conversationId: "conv-1",
    requestedBy: "user-1",
    actionType: "CREATE_CARD",
    status: "PENDING",
    summary: "Create card",
    createdAt: "2026-12-20T00:00:00.000Z",
    ...overrides,
  };
}

describe("proposal-utils", () => {
  it("generates valid UUID v4 idempotency keys", () => {
    const a = generateIdempotencyKey();
    const b = generateIdempotencyKey();
    expect(UUID_RE.test(a)).toBe(true);
    expect(UUID_RE.test(b)).toBe(true);
    expect(a).not.toBe(b);
  });

  it("extracts reason, assignmentWarning, and TTL expiration defensively", () => {
    const meta1 = extractProposalMeta(
      makeProposal({
        reason: "Top reason",
        assignmentWarning: "Member overloaded",
        expiresAt: "2020-01-01T00:00:00.000Z",
      }),
      Date.parse("2026-12-20T00:00:00.000Z")
    );
    expect(meta1).toEqual({
      reason: "Top reason",
      assignmentWarning: "Member overloaded",
      isExpired: true,
    });

    const meta2 = extractProposalMeta(
      makeProposal({
        payloadJson: {
          rationale: "From payload rationale",
          assignment_warning: "Skill mismatch",
        },
        expiresAt: "2027-01-01T00:00:00.000Z",
      }),
      Date.parse("2026-12-20T00:00:00.000Z")
    );
    expect(meta2).toEqual({
      reason: "From payload rationale",
      assignmentWarning: "Skill mismatch",
      isExpired: false,
    });
  });

  it("builds drafts and omits edits when unchanged across CREATE_CARD and batch actions", () => {
    // CREATE_CARD
    const cardDraft = buildInitialDraft("CREATE_CARD", {
      title: "Build Auth",
      description: "JWT flow",
      priority: "HIGH",
      listId: "list-1",
      startDate: "2026-12-21T00:00:00.000Z",
      dueDate: "2026-12-25",
      assigneeIds: ["u-1"],
    });
    expect(buildEditedPayload(cardDraft)).toEqual({
      payload: {
        title: "Build Auth",
        description: "JWT flow",
        priority: "HIGH",
        listId: "list-1",
        startDate: "2026-12-21",
        dueDate: "2026-12-25",
        assigneeIds: ["u-1"],
      },
      isDirty: false,
      selectedCount: 1,
      totalCount: 1,
    });

    // Edited title sets isDirty = true
    const editedCardDraft = {
      ...cardDraft,
      items: [{ ...cardDraft.items[0], title: "Build Auth v2" }],
    };
    const editedResult = buildEditedPayload(editedCardDraft);
    expect(editedResult.isDirty).toBe(true);
    expect(editedResult.payload).toMatchObject({ title: "Build Auth v2" });

    // CREATE_CARDS_BATCH with legacy `cards` key
    const batchDraft = buildInitialDraft("CREATE_CARDS_BATCH", {
      cards: [
        { title: "Card A", priority: "LOW" },
        { title: "Card B", priority: "URGENT" },
      ],
    });
    expect(batchDraft.collectionKey).toBe("cards");
    const partialBatch = buildEditedPayload({
      ...batchDraft,
      items: [{ ...batchDraft.items[0], selected: false }, batchDraft.items[1]],
    });
    expect(partialBatch.isDirty).toBe(true);
    expect(partialBatch.selectedCount).toBe(1);
    expect(partialBatch.totalCount).toBe(2);
    expect(partialBatch.payload).toEqual({
      cards: [{ title: "Card B", priority: "URGENT" }],
    });

    // Deselecting all batch items returns null payload
    const emptyBatch = buildEditedPayload({
      ...batchDraft,
      items: batchDraft.items.map((item) => ({ ...item, selected: false })),
    });
    expect(emptyBatch.payload).toBeNull();
    expect(emptyBatch.selectedCount).toBe(0);
  });

  it("handles BREAKDOWN_CARD_TASKS, RESCHEDULE_CARD, REASSIGN_CARD, MOVE_CARD, and LINK_DEPENDENCIES", () => {
    // BREAKDOWN_CARD_TASKS with `tasks` string array
    const breakdownDraft = buildInitialDraft("BREAKDOWN_CARD_TASKS", {
      cardId: "c-1",
      tasks: ["Step 1", "Step 2"],
    });
    expect(breakdownDraft.collectionKey).toBe("tasks");
    expect(
      buildEditedPayload({
        ...breakdownDraft,
        items: [breakdownDraft.items[0], { ...breakdownDraft.items[1], selected: false }],
      }).payload
    ).toEqual({ cardId: "c-1", tasks: ["Step 1"] });

    // BREAKDOWN_CARD_TASKS with `items` objects
    const breakdownObjDraft = buildInitialDraft("BREAKDOWN_CARD_TASKS", {
      cardId: "c-1",
      items: [{ clientKey: "k1", title: "Alpha", position: 10 }],
    });
    expect(breakdownObjDraft.collectionKey).toBe("items");
    expect(
      buildEditedPayload({
        ...breakdownObjDraft,
        items: [{ ...breakdownObjDraft.items[0], title: "Alpha edited" }],
      }).payload
    ).toEqual({ cardId: "c-1", items: [{ clientKey: "k1", title: "Alpha edited", position: 10 }] });

    // RESCHEDULE_CARD
    const reschedDraft = buildInitialDraft("RESCHEDULE_CARD", {
      cardId: "c-1",
      startDate: "2026-12-20",
      dueDate: "2026-12-28",
    });
    expect(
      buildEditedPayload({
        ...reschedDraft,
        items: [{ ...reschedDraft.items[0], dueDate: "2026-12-30" }],
      }).payload
    ).toEqual({ cardId: "c-1", startDate: "2026-12-20", dueDate: "2026-12-30" });

    // REASSIGN_CARD preserves suggestedAssigneeIds key
    const reassignDraft = buildInitialDraft("REASSIGN_CARD", {
      cardId: "c-1",
      suggestedAssigneeIds: ["u-1"],
    });
    expect(
      buildEditedPayload({
        ...reassignDraft,
        items: [{ ...reassignDraft.items[0], assigneeIds: ["u-2"] }],
      }).payload
    ).toEqual({ cardId: "c-1", suggestedAssigneeIds: ["u-2"] });

    // MOVE_CARD
    const moveDraft = buildInitialDraft("MOVE_CARD", {
      cardId: "c-1",
      targetListId: "list-2",
      position: 0,
    });
    expect(
      buildEditedPayload({
        ...moveDraft,
        items: [{ ...moveDraft.items[0], listId: "list-3" }],
      }).payload
    ).toEqual({ cardId: "c-1", targetListId: "list-3", position: 0 });

    // LINK_DEPENDENCIES with dependsOnCardIds
    const linkIdsDraft = buildInitialDraft("LINK_DEPENDENCIES", {
      cardId: "c-main",
      dependsOnCardIds: ["c-a", "c-b"],
    });
    expect(
      buildEditedPayload({
        ...linkIdsDraft,
        items: [linkIdsDraft.items[0], { ...linkIdsDraft.items[1], selected: false }],
      }).payload
    ).toEqual({ cardId: "c-main", dependsOnCardIds: ["c-a"] });

    // LINK_DEPENDENCIES with links array
    const linksDraft = buildInitialDraft("LINK_DEPENDENCIES", {
      links: [
        { cardId: "c-1", dependsOnCardId: "c-2" },
        { cardId: "c-3", dependsOnCardId: "c-4" },
      ],
    });
    expect(
      buildEditedPayload({
        ...linksDraft,
        items: [{ ...linksDraft.items[0], selected: false }, linksDraft.items[1]],
      }).payload
    ).toEqual({ links: [{ cardId: "c-3", dependsOnCardId: "c-4" }] });
  });

  it("canonicalizes signatures independent of object key order", () => {
    const s1 = canonicalizeDecisionSignature("APPROVE", { b: 2, a: { y: 1, x: 0 } });
    const s2 = canonicalizeDecisionSignature("APPROVE", { a: { x: 0, y: 1 }, b: 2 });
    const s3 = canonicalizeDecisionSignature("REJECT", { a: { x: 0, y: 1 }, b: 2 });
    expect(s1).toBe(s2);
    expect(s1).not.toBe(s3);
  });

  it("formats action labels and decision results accurately", () => {
    expect(formatActionTypeLabel("CREATE_CARDS_BATCH")).toBe("Create Cards Batch");
    expect(
      formatDecisionResult("CREATE_CARD", { card: { id: "c-9", cardKey: "CARD-009", title: "X" } })
    ).toEqual({ summary: "Created CARD-009: X", primaryCardId: "c-9" });
    expect(
      formatDecisionResult("CREATE_CARDS_BATCH", { cards: [{ id: "1" }, { id: "2" }] })
    ).toEqual({ summary: "Created 2 card(s).", primaryCardId: null });
    expect(
      formatDecisionResult("BREAKDOWN_CARD_TASKS", { cardId: "c-1", tasks: [{ id: "t1" }] })
    ).toEqual({ summary: "Added 1 task(s).", primaryCardId: "c-1" });
    expect(formatDecisionResult("LINK_DEPENDENCIES", { linkedCount: 3 })).toEqual({
      summary: "Linked 3 dependency relationship(s).",
      primaryCardId: null,
    });
    expect(formatDecisionResult("CREATE_CARD", { rejected: true })).toEqual({
      summary: "Proposal rejected. No board changes were made.",
      primaryCardId: null,
    });
  });

  it("maps all 8 Backend error codes and transient 5xx/network errors accurately", () => {
    expect(mapProposalError(new ApiError("Bad", "VALIDATION_ERROR", 400))).toMatchObject({
      kind: "VALIDATION_ERROR",
      shouldRefresh: false,
      lockActions: false,
      preserveIdempotencyKey: false,
    });
    expect(mapProposalError(new ApiError("Denied", "FORBIDDEN", 403))).toMatchObject({
      kind: "FORBIDDEN",
      lockActions: true,
      preserveIdempotencyKey: false,
    });
    expect(mapProposalError(new ApiError("Missing", "NOT_FOUND", 404))).toMatchObject({
      kind: "NOT_FOUND",
      shouldRefresh: true,
      preserveIdempotencyKey: false,
    });
    expect(mapProposalError(new ApiError("Conflict", "OCC_CONFLICT", 409))).toMatchObject({
      kind: "OCC_CONFLICT",
      shouldRefresh: false,
      lockActions: false,
      preserveIdempotencyKey: false,
    });
    expect(
      mapProposalError(new ApiError("Blocked", "DEPENDENCIES_UNSATISFIED", 409))
    ).toMatchObject({
      kind: "DEPENDENCIES_UNSATISFIED",
      lockActions: false,
      preserveIdempotencyKey: false,
    });
    expect(
      mapProposalError(new ApiError("Already", "PROPOSAL_ALREADY_DECIDED", 409))
    ).toMatchObject({
      kind: "PROPOSAL_ALREADY_DECIDED",
      shouldRefresh: true,
      lockActions: true,
      preserveIdempotencyKey: false,
    });
    expect(mapProposalError(new ApiError("Expired", "PROPOSAL_EXPIRED", 410))).toMatchObject({
      kind: "PROPOSAL_EXPIRED",
      shouldRefresh: true,
      lockActions: true,
      preserveIdempotencyKey: false,
    });
    expect(
      mapProposalError(new ApiError("Maintenance", "AI_SERVICE_DISABLED", 503))
    ).toMatchObject({
      kind: "AI_SERVICE_DISABLED",
      lockActions: true,
      disableAi: true,
      preserveIdempotencyKey: false,
    });
    expect(mapProposalError(new ApiError("Timeout", "NETWORK_ERROR", 0))).toMatchObject({
      kind: "NETWORK_ERROR",
      lockActions: false,
      preserveIdempotencyKey: true,
    });
    expect(mapProposalError(new ApiError("Server boom", "INTERNAL_ERROR", 500))).toMatchObject({
      kind: "INTERNAL_ERROR",
      preserveIdempotencyKey: true,
    });
  });
});
