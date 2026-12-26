import { execFileSync } from "node:child_process";
import path from "node:path";
import type { HitlE2eEnv } from "./env";

export interface SeededRunFixture {
  runId: string;
  workspaceId: string;
  boardId: string;
  lists: {
    todoId: string;
    inProgressId: string;
    doneId: string;
  };
  cards: {
    upstreamId: string;
    upstreamUpdatedAt: string;
    dependentId: string;
    dependentUpdatedAt: string;
  };
  users: {
    owner: { id: string; email: string };
    pm: { id: string; email: string };
    member: { id: string; email: string };
    outsider: { id: string; email: string };
    admin: { id: string; email: string };
  };
}

export interface ActivityLogRow {
  id: string;
  action: string;
  details: Record<string, unknown> | null;
  createdAt: string;
}

const BRIDGE_SCRIPT = path.resolve(process.cwd(), "tests/e2e/hitl/db-bridge.mjs");

function invokeBridge<T>(env: HitlE2eEnv, action: string, payload: Record<string, unknown>): T {
  if (!env.databaseUrl) {
    throw new Error("HITL_E2E_DATABASE_URL is not configured");
  }

  const stdout = execFileSync(process.execPath, [BRIDGE_SCRIPT], {
    input: JSON.stringify({ action, payload }),
    encoding: "utf8",
    env: {
      ...process.env,
      HITL_E2E_BACKEND_DIR: env.backendDir,
      HITL_E2E_DATABASE_URL: env.databaseUrl,
    },
    timeout: 30_000,
  });

  const parsed = JSON.parse(stdout) as { ok: boolean; data?: T; error?: string };
  if (!parsed.ok || parsed.data === undefined) {
    throw new Error(`db-bridge ${action} failed: ${parsed.error ?? "unknown error"}`);
  }
  return parsed.data;
}

export function seedRunFixture(
  env: HitlE2eEnv,
  runId: string,
  password: string
): SeededRunFixture {
  return invokeBridge<SeededRunFixture>(env, "seed-run", { runId, password });
}

export function createProposalFixture(
  env: HitlE2eEnv,
  input: {
    boardId: string;
    requestedBy: string;
    actionType:
      | "CREATE_CARD"
      | "CREATE_CARDS_BATCH"
      | "BREAKDOWN_CARD_TASKS"
      | "RESCHEDULE_CARD"
      | "REASSIGN_CARD"
      | "MOVE_CARD"
      | "LINK_DEPENDENCIES";
    summary: string;
    payloadJson: Record<string, unknown>;
    targetSnapshotsJson?: Array<{ cardId: string; updatedAt: string }>;
    expiresOffsetMs?: number;
  }
): { id: string; status: string; expiresAt: string } {
  return invokeBridge(env, "create-proposal", input);
}

export function getCardUpdatedAt(
  env: HitlE2eEnv,
  cardId: string
): { id: string; listId: string; title: string; updatedAt: string } | null {
  return invokeBridge(env, "get-card-updated-at", { cardId });
}

export function getProposalFromDb(
  env: HitlE2eEnv,
  proposalId: string
): {
  id: string;
  status: string;
  actionType: string;
  messageId?: string | null;
  decisionResultJson: unknown;
  expiresAt: string;
} | null {
  return invokeBridge(env, "get-proposal", { proposalId });
}

export function countCardsInBoard(
  env: HitlE2eEnv,
  boardId: string,
  titleContains?: string
): number {
  return invokeBridge<{ count: number }>(env, "count-cards", {
    boardId,
    ...(titleContains ? { titleContains } : {}),
  }).count;
}

export function getActivityLogsForProposal(
  env: HitlE2eEnv,
  boardId: string,
  proposalId: string,
  action?: string
): ActivityLogRow[] {
  return invokeBridge<{ logs: ActivityLogRow[] }>(env, "get-activity-logs", {
    boardId,
    proposalId,
    ...(action ? { action } : {}),
  }).logs;
}

export function cleanupRunFixture(env: HitlE2eEnv, fixture: SeededRunFixture): void {
  const userIds = Object.values(fixture.users).map((u) => u.id);
  invokeBridge(env, "cleanup-run", {
    workspaceId: fixture.workspaceId,
    boardId: fixture.boardId,
    userIds,
  });
}
