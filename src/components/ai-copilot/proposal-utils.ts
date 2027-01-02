import { ApiError } from "@/apis/client";
import type {
  AiActionType,
  AiCardPriority,
  AiProposalDecision,
  AiProposalSummary,
  ProposalActionError,
} from "@/types/ai";

export interface ProposalDraftItem {
  key: string;
  selected: boolean;
  // Card / batch card fields
  title: string;
  description: string;
  priority: AiCardPriority | "";
  listId: string;
  startDate: string;
  dueDate: string;
  assigneeIds: string[];
  assigneeKey: "assigneeIds" | "suggestedAssigneeIds";
  // Task breakdown metadata
  clientKey?: string;
  position?: number;
  // Dependency link / target card metadata
  cardId: string;
  dependsOnCardId: string;
  // Per-item AI metadata
  assignmentWarning: string | null;
  reason: string | null;
}

export interface ProposalDraft {
  updateFields?: Record<string, unknown>;
  actionType: string;
  collectionKey: "items" | "cards" | "tasks" | "dependsOnCardIds" | "links" | null;
  rootCardId: string;
  position?: number;
  items: ProposalDraftItem[];
  isBatch: boolean;
  initialSignature: string;
}

export interface BuiltEditedPayload {
  payload: Record<string, unknown> | null;
  isDirty: boolean;
  selectedCount: number;
  totalCount: number;
}

const ACTION_LABELS: Record<AiActionType, string> = {
  CREATE_CARD: "Create Card",
  CREATE_CARDS_BATCH: "Create Cards Batch",
  BREAKDOWN_CARD_TASKS: "Breakdown Card Tasks",
  RESCHEDULE_CARD: "Reschedule Card",
  REASSIGN_CARD: "Reassign Card",
  MOVE_CARD: "Move Card",
  LINK_DEPENDENCIES: "Link Dependencies",
  UPDATE_CARD: "Update Card",
  ADD_CARD_COMMENT: "Add Card Comment",
  CREATE_QUICK_NOTE: "Create Quick Note",
  ARCHIVE_CARD: "Archive Card",
};

const VALID_PRIORITIES = new Set<AiCardPriority>(["LOW", "MEDIUM", "HIGH", "URGENT"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function asNonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function toDateInputValue(value: unknown): string {
  if (typeof value !== "string") return "";
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) return trimmed.slice(0, 10);
  return trimmed;
}

function asStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === "string" && v.trim().length > 0);
}

function asPriority(value: unknown): AiCardPriority | "" {
  if (typeof value !== "string") return "";
  const upper = value.toUpperCase() as AiCardPriority;
  return VALID_PRIORITIES.has(upper) ? upper : "";
}

function readReason(obj: Record<string, unknown> | null | undefined): string | null {
  if (!obj) return null;
  return asNonEmptyString(obj.reason) ?? asNonEmptyString(obj.rationale);
}

function readWarning(obj: Record<string, unknown> | null | undefined): string | null {
  if (!obj) return null;
  return asNonEmptyString(obj.assignmentWarning) ?? asNonEmptyString(obj.assignment_warning);
}

function createEmptyItem(key: string): ProposalDraftItem {
  return {
    key,
    selected: true,
    title: "",
    description: "",
    priority: "",
    listId: "",
    startDate: "",
    dueDate: "",
    assigneeIds: [],
    assigneeKey: "assigneeIds",
    cardId: "",
    dependsOnCardId: "",
    assignmentWarning: null,
    reason: null,
  };
}

function mapCardRecordToItem(key: string, raw: Record<string, unknown>): ProposalDraftItem {
  const hasSuggested = Array.isArray(raw.suggestedAssigneeIds);
  const assignees = hasSuggested
    ? asStringArray(raw.suggestedAssigneeIds)
    : asStringArray(raw.assigneeIds);
  return {
    ...createEmptyItem(key),
    title: typeof raw.title === "string" ? raw.title : "",
    description: typeof raw.description === "string" ? raw.description : "",
    priority: asPriority(raw.priority),
    listId: typeof raw.listId === "string" ? raw.listId : "",
    startDate: toDateInputValue(raw.startDate),
    dueDate: toDateInputValue(raw.dueDate),
    assigneeIds: assignees,
    assigneeKey: hasSuggested ? "suggestedAssigneeIds" : "assigneeIds",
    assignmentWarning: readWarning(raw),
    reason: readReason(raw),
  };
}

function serializeCardItem(item: ProposalDraftItem): Record<string, unknown> {
  const out: Record<string, unknown> = { title: item.title.trim() };
  if (item.description !== "") out.description = item.description;
  if (item.priority) out.priority = item.priority;
  if (item.listId) out.listId = item.listId;
  if (item.startDate) out.startDate = item.startDate;
  if (item.dueDate) out.dueDate = item.dueDate;
  if (item.assigneeIds.length > 0) {
    out[item.assigneeKey] = item.assigneeIds;
  }
  return out;
}

function stableSortValue(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(stableSortValue);
  if (isRecord(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      if (value[key] !== undefined) {
        sorted[key] = stableSortValue(value[key]);
      }
    }
    return sorted;
  }
  return value;
}

export function canonicalizeDecisionSignature(
  decision: AiProposalDecision,
  editedPayload?: Record<string, unknown>
): string {
  return JSON.stringify(stableSortValue({ decision, editedPayload: editedPayload ?? null }));
}

export function generateIdempotencyKey(): string {
  if (typeof globalThis.crypto?.randomUUID === "function") {
    return globalThis.crypto.randomUUID();
  }
  // RFC 4122 v4 fallback for environments lacking randomUUID
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const r = Math.floor(Math.random() * 16);
    const v = char === "x" ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function formatActionTypeLabel(actionType: string): string {
  return ACTION_LABELS[actionType as AiActionType] ?? actionType.replace(/_/g, " ");
}

export function extractProposalMeta(
  proposal: AiProposalSummary,
  nowMs: number = Date.now()
): { reason: string | null; assignmentWarning: string | null; isExpired: boolean } {
  const payload = isRecord(proposal.payloadJson) ? proposal.payloadJson : null;
  const reason = asNonEmptyString(proposal.reason) ?? readReason(payload);
  const assignmentWarning = asNonEmptyString(proposal.assignmentWarning) ?? readWarning(payload);
  const expiresAtMs = proposal.expiresAt ? Date.parse(proposal.expiresAt) : Number.NaN;
  const isExpired =
    proposal.status === "EXPIRED" ||
    (proposal.status === "PENDING" && Number.isFinite(expiresAtMs) && expiresAtMs <= nowMs);
  return { reason, assignmentWarning, isExpired };
}

function serializeDraftPayload(draft: ProposalDraft): Record<string, unknown> | null {
  const selected = draft.items.filter((item) => item.selected);
  if (draft.isBatch && selected.length === 0) return null;

  switch (draft.actionType) {
    case "CREATE_CARD": {
      const item = draft.items[0];
      return item ? serializeCardItem(item) : {};
    }
    case "CREATE_CARDS_BATCH": {
      const key = draft.collectionKey === "cards" ? "cards" : "items";
      return { [key]: selected.map(serializeCardItem) };
    }
    case "BREAKDOWN_CARD_TASKS": {
      if (draft.collectionKey === "tasks") {
        return {
          cardId: draft.rootCardId,
          tasks: selected.map((item) => item.title.trim()),
        };
      }
      return {
        cardId: draft.rootCardId,
        items: selected.map((item) => ({
          ...(item.clientKey !== undefined ? { clientKey: item.clientKey } : {}),
          title: item.title.trim(),
          ...(item.position !== undefined ? { position: item.position } : {}),
        })),
      };
    }
    case "RESCHEDULE_CARD": {
      const item = draft.items[0];
      const out: Record<string, unknown> = { cardId: draft.rootCardId };
      if (item) {
        out.startDate = item.startDate || null;
        out.dueDate = item.dueDate || null;
      }
      return out;
    }
    case "REASSIGN_CARD": {
      const item = draft.items[0];
      const key = item?.assigneeKey ?? "assigneeIds";
      return {
        cardId: draft.rootCardId,
        [key]: item?.assigneeIds ?? [],
      };
    }
    case "MOVE_CARD": {
      const item = draft.items[0];
      return {
        cardId: draft.rootCardId,
        targetListId: item?.listId ?? "",
        ...(draft.position !== undefined ? { position: draft.position } : {}),
      };
    }
    case "LINK_DEPENDENCIES": {
      if (draft.collectionKey === "links") {
        return {
          links: selected.map((item) => ({
            cardId: item.cardId,
            dependsOnCardId: item.dependsOnCardId,
          })),
        };
      }
      return {
        cardId: draft.rootCardId,
        dependsOnCardIds: selected.map((item) => item.dependsOnCardId),
      };
    }
    case "UPDATE_CARD": {
      const item = draft.items[0];
      const out: Record<string, unknown> = { ...draft.updateFields, cardId: draft.rootCardId };
      if (item?.title.trim()) out.title = item.title.trim();
      if (item?.description || "description" in out) out.description = item?.description || null;
      if (item?.priority) out.priority = item.priority;
      if (
        !["title", "description", "priority", "labelIds", "toggleTaskIds"].some((key) => key in out)
      )
        return null;
      return out;
    }
    case "ADD_CARD_COMMENT": {
      const item = draft.items[0];
      return item?.description.trim()
        ? { cardId: draft.rootCardId, content: item.description.trim() }
        : null;
    }
    case "CREATE_QUICK_NOTE": {
      const item = draft.items[0];
      return item?.description.trim() ? { content: item.description.trim() } : null;
    }
    case "ARCHIVE_CARD": {
      return {
        cardId: draft.rootCardId,
      };
    }
    default:
      return {};
  }
}

export function buildInitialDraft(
  actionType: string,
  payloadJson?: Record<string, unknown>
): ProposalDraft {
  const payload = isRecord(payloadJson) ? payloadJson : {};
  let collectionKey: ProposalDraft["collectionKey"] = null;
  let rootCardId = typeof payload.cardId === "string" ? payload.cardId : "";
  let position = typeof payload.position === "number" ? payload.position : undefined;
  let isBatch = false;
  let items: ProposalDraftItem[] = [];

  switch (actionType) {
    case "CREATE_CARD": {
      items = [mapCardRecordToItem("card-0", payload)];
      break;
    }
    case "CREATE_CARDS_BATCH": {
      isBatch = true;
      const hasItems = Array.isArray(payload.items);
      collectionKey = hasItems ? "items" : Array.isArray(payload.cards) ? "cards" : "items";
      const rows = (
        Array.isArray(payload[collectionKey]) ? payload[collectionKey] : []
      ) as unknown[];
      items = rows.filter(isRecord).map((row, idx) => mapCardRecordToItem(`batch-${idx}`, row));
      break;
    }
    case "BREAKDOWN_CARD_TASKS": {
      isBatch = true;
      const hasItems = Array.isArray(payload.items);
      collectionKey = hasItems ? "items" : Array.isArray(payload.tasks) ? "tasks" : "items";
      if (collectionKey === "items") {
        const rows = (Array.isArray(payload.items) ? payload.items : []) as unknown[];
        items = rows.filter(isRecord).map((row, idx) => ({
          ...createEmptyItem(`task-${idx}`),
          title: typeof row.title === "string" ? row.title : "",
          clientKey: typeof row.clientKey === "string" ? row.clientKey : undefined,
          position: typeof row.position === "number" ? row.position : undefined,
          cardId: rootCardId,
        }));
      } else {
        const rows = Array.isArray(payload.tasks) ? payload.tasks : [];
        items = rows
          .filter((t): t is string => typeof t === "string")
          .map((title, idx) => ({
            ...createEmptyItem(`task-${idx}`),
            title,
            cardId: rootCardId,
          }));
      }
      break;
    }
    case "RESCHEDULE_CARD": {
      items = [
        {
          ...createEmptyItem("reschedule-0"),
          cardId: rootCardId,
          startDate: toDateInputValue(payload.startDate),
          dueDate: toDateInputValue(payload.dueDate),
          assignmentWarning: readWarning(payload),
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "REASSIGN_CARD": {
      const hasSuggested = Array.isArray(payload.suggestedAssigneeIds);
      const assigneeIds = hasSuggested
        ? asStringArray(payload.suggestedAssigneeIds)
        : asStringArray(payload.assigneeIds);
      items = [
        {
          ...createEmptyItem("reassign-0"),
          cardId: rootCardId,
          assigneeIds,
          assigneeKey: hasSuggested ? "suggestedAssigneeIds" : "assigneeIds",
          assignmentWarning: readWarning(payload),
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "MOVE_CARD": {
      items = [
        {
          ...createEmptyItem("move-0"),
          cardId: rootCardId,
          listId: typeof payload.targetListId === "string" ? payload.targetListId : "",
          assignmentWarning: readWarning(payload),
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "LINK_DEPENDENCIES": {
      isBatch = true;
      if (Array.isArray(payload.links)) {
        collectionKey = "links";
        items = payload.links.filter(isRecord).map((row, idx) => ({
          ...createEmptyItem(`link-${idx}`),
          cardId: typeof row.cardId === "string" ? row.cardId : "",
          dependsOnCardId: typeof row.dependsOnCardId === "string" ? row.dependsOnCardId : "",
        }));
      } else {
        collectionKey = "dependsOnCardIds";
        const deps = asStringArray(payload.dependsOnCardIds);
        items = deps.map((depId, idx) => ({
          ...createEmptyItem(`link-${idx}`),
          cardId: rootCardId,
          dependsOnCardId: depId,
        }));
      }
      break;
    }
    case "UPDATE_CARD": {
      items = [
        {
          ...createEmptyItem("update-0"),
          cardId: rootCardId,
          title: typeof payload.title === "string" ? payload.title : "",
          description: typeof payload.description === "string" ? payload.description : "",
          priority: asPriority(payload.priority),
          dueDate: toDateInputValue(payload.dueDate),
          assignmentWarning: readWarning(payload),
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "ADD_CARD_COMMENT": {
      items = [
        {
          ...createEmptyItem("comment-0"),
          cardId: rootCardId,
          description:
            typeof payload.content === "string"
              ? payload.content
              : typeof payload.body === "string"
                ? payload.body
                : "",
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "CREATE_QUICK_NOTE": {
      items = [
        {
          ...createEmptyItem("note-0"),
          title: typeof payload.title === "string" ? payload.title : "",
          description:
            typeof payload.content === "string"
              ? payload.content
              : typeof payload.body === "string"
                ? payload.body
                : "",
          reason: readReason(payload),
        },
      ];
      break;
    }
    case "ARCHIVE_CARD": {
      items = [
        {
          ...createEmptyItem("archive-0"),
          cardId: rootCardId,
          reason: readReason(payload),
        },
      ];
      break;
    }
    default: {
      rootCardId = "";
      position = undefined;
      items = [];
    }
  }

  const draft: ProposalDraft = {
    updateFields:
      actionType === "UPDATE_CARD"
        ? Object.fromEntries(
            ["labelIds", "toggleTaskIds", "expectedUpdatedAt", "description"]
              .filter((key) => key in payload)
              .map((key) => [key, payload[key]])
          )
        : undefined,
    actionType,
    collectionKey,
    rootCardId,
    position,
    items,
    isBatch,
    initialSignature: "",
  };
  draft.initialSignature = JSON.stringify(stableSortValue(serializeDraftPayload(draft)));
  return draft;
}

export function buildEditedPayload(draft: ProposalDraft): BuiltEditedPayload {
  const selectedCount = draft.items.filter((item) => item.selected).length;
  const totalCount = draft.items.length;
  const payload = serializeDraftPayload(draft);
  const currentSignature = JSON.stringify(stableSortValue(payload));
  return {
    payload,
    isDirty: currentSignature !== draft.initialSignature,
    selectedCount,
    totalCount,
  };
}

export function formatDecisionResult(
  actionType: string,
  result?: Record<string, unknown> | null
): { summary: string; primaryCardId: string | null } {
  if (!result) return { summary: "Decision recorded.", primaryCardId: null };
  if (result.rejected === true) {
    return { summary: "Proposal rejected. No board changes were made.", primaryCardId: null };
  }

  if (actionType === "CREATE_QUICK_NOTE" && isRecord(result.quickNote))
    return { summary: "Quick note created.", primaryCardId: null };
  if (actionType === "ADD_CARD_COMMENT" && isRecord(result.comment))
    return { summary: "Comment added.", primaryCardId: asNonEmptyString(result.comment.cardId) };
  if (isRecord(result.card)) {
    const id = asNonEmptyString(result.card.id);
    const key = asNonEmptyString(result.card.cardKey);
    const title = asNonEmptyString(result.card.title);
    if (actionType === "UPDATE_CARD") return { summary: "Card updated.", primaryCardId: id };
    if (actionType === "ARCHIVE_CARD") return { summary: "Card archived.", primaryCardId: id };
    if (actionType === "CREATE_CARD") {
      return {
        summary: `Created ${key ? `${key}: ` : ""}${title ?? "card"}`.trim(),
        primaryCardId: id,
      };
    }
    if (actionType === "RESCHEDULE_CARD") {
      return { summary: "Card schedule updated.", primaryCardId: id };
    }
    if (actionType === "MOVE_CARD") {
      return { summary: "Card moved to target list.", primaryCardId: id };
    }
  }

  if (Array.isArray(result.cards)) {
    return { summary: `Created ${result.cards.length} card(s).`, primaryCardId: null };
  }

  if (Array.isArray(result.tasks)) {
    const cardId = asNonEmptyString(result.cardId);
    return { summary: `Added ${result.tasks.length} task(s).`, primaryCardId: cardId };
  }

  if (Array.isArray(result.assigneeIds)) {
    const cardId = asNonEmptyString(result.cardId);
    return {
      summary: `Updated assignees (${result.assigneeIds.length} member(s)).`,
      primaryCardId: cardId,
    };
  }

  if (typeof result.linkedCount === "number") {
    return {
      summary: `Linked ${result.linkedCount} dependency relationship(s).`,
      primaryCardId: null,
    };
  }

  return { summary: "Proposal executed successfully.", primaryCardId: null };
}

export function mapProposalError(err: unknown): ProposalActionError {
  if (err instanceof ApiError) {
    const code = err.code || "UNKNOWN_ERROR";
    const status = err.status;
    switch (code) {
      case "VALIDATION_ERROR":
        return {
          kind: code,
          message: err.message || "Invalid proposal payload. Please review your edits.",
          status,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "FORBIDDEN":
        return {
          kind: code,
          message: "Only board Owners or PMs can approve or reject proposals.",
          status,
          shouldRefresh: false,
          lockActions: true,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "NOT_FOUND":
        return {
          kind: code,
          message: err.message || "The proposal or target board item no longer exists.",
          status,
          shouldRefresh: true,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "OCC_CONFLICT":
        return {
          kind: code,
          message:
            err.message ||
            "A target card changed after this proposal was generated. Refresh before retrying.",
          status,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "DEPENDENCIES_UNSATISFIED":
        return {
          kind: code,
          message:
            err.message ||
            "Cannot move card to Done while upstream dependencies are still incomplete.",
          status,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "PROPOSAL_ALREADY_DECIDED":
        return {
          kind: code,
          message: err.message || "This proposal has already been decided.",
          status,
          shouldRefresh: true,
          lockActions: true,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "PROPOSAL_EXPIRED":
        return {
          kind: code,
          message: err.message || "This proposal has expired (24h TTL exceeded).",
          status,
          shouldRefresh: true,
          lockActions: true,
          disableAi: false,
          preserveIdempotencyKey: false,
        };
      case "AI_SERVICE_DISABLED":
        return {
          kind: code,
          message: err.message || "AI features are temporarily disabled by an administrator.",
          status,
          shouldRefresh: false,
          lockActions: true,
          disableAi: true,
          preserveIdempotencyKey: false,
        };
      default: {
        const isTransient = status === 0 || status >= 500 || code === "NETWORK_ERROR";
        return {
          kind: code,
          message: err.message || "Failed to submit proposal decision. Please try again.",
          status,
          shouldRefresh: false,
          lockActions: false,
          disableAi: false,
          preserveIdempotencyKey: isTransient,
        };
      }
    }
  }

  return {
    kind: "NETWORK_ERROR",
    message:
      err instanceof Error && err.message
        ? err.message
        : "Network error while submitting proposal decision. Please retry.",
    shouldRefresh: false,
    lockActions: false,
    disableAi: false,
    preserveIdempotencyKey: true,
  };
}

export interface PartitionedConversationProposals {
  byMessageId: Map<string, AiProposalSummary[]>;
  unassignedPending: AiProposalSummary[];
  unassignedResolved: AiProposalSummary[];
}

export function partitionConversationProposals(
  messages: ReadonlyArray<{ id: string; proposalIds?: string[] }>,
  conversationProposals: ReadonlyArray<AiProposalSummary>,
  proposalsLookup?: ReadonlyMap<string, AiProposalSummary>
): PartitionedConversationProposals {
  const byId = new Map<string, AiProposalSummary>();
  if (proposalsLookup) {
    proposalsLookup.forEach((value, key) => byId.set(key, value));
  }
  for (const prop of conversationProposals) {
    if (!byId.has(prop.id)) byId.set(prop.id, prop);
  }

  const byMessageId = new Map<string, AiProposalSummary[]>();
  const assignedIds = new Set<string>();

  for (const msg of messages) {
    const items: AiProposalSummary[] = [];
    const candidateIds: string[] = [...(msg.proposalIds ?? [])];
    for (const prop of conversationProposals) {
      if (prop.messageId === msg.id && !candidateIds.includes(prop.id)) {
        candidateIds.push(prop.id);
      }
    }
    for (const id of candidateIds) {
      if (assignedIds.has(id)) continue;
      const resolved = byId.get(id);
      if (!resolved) continue;
      assignedIds.add(id);
      items.push(resolved);
    }
    if (items.length > 0) byMessageId.set(msg.id, items);
  }

  const unassignedPending: AiProposalSummary[] = [];
  const unassignedResolved: AiProposalSummary[] = [];
  for (const prop of conversationProposals) {
    if (assignedIds.has(prop.id)) continue;
    assignedIds.add(prop.id);
    const meta = extractProposalMeta(prop);
    if (prop.status === "PENDING" && !meta.isExpired) {
      unassignedPending.push(prop);
    } else {
      unassignedResolved.push(prop);
    }
  }

  return { byMessageId, unassignedPending, unassignedResolved };
}
