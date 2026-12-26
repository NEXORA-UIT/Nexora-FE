import crypto from "node:crypto";
import { expect, test, type Page } from "@playwright/test";
import {
  decideProposalApi,
  getKillSwitchApi,
  injectAuthSession,
  listBoardProposals,
  loginWithPassword,
  setKillSwitchApi,
  updateCardTitleApi,
  type AuthSession,
} from "./api-helpers";
import {
  cleanupRunFixture,
  countCardsInBoard,
  createProposalFixture,
  getActivityLogsForProposal,
  getCardUpdatedAt,
  getProposalFromDb,
  seedRunFixture,
  type SeededRunFixture,
} from "./db-bridge";
import { checkHitlPrerequisites, loadHitlE2eEnv } from "./env";
import {
  buildScorecardReport,
  writeScorecardFiles,
  type ScorecardEntry,
} from "./scorecard";

const env = loadHitlE2eEnv();
const runId = `hitl-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
const testPassword = `HitlE2e!${crypto.randomBytes(6).toString("hex")}`;

const scorecardEntries: ScorecardEntry[] = [];
let fixture: SeededRunFixture | null = null;
let sessions: {
  owner: AuthSession;
  pm: AuthSession;
  member: AuthSession;
  outsider: AuthSession;
  admin: AuthSession;
} | null = null;
let skipReason: string | null = null;

async function openBoardProposals(page: Page, boardId: string, session: AuthSession) {
  await injectAuthSession(page, session);
  await page.goto(`${env.frontendUrl}/assistant?boardId=${boardId}`, {
    waitUntil: "networkidle",
  });
  const proposalsBtn = page.getByRole("button", { name: /proposals/i }).first();
  await expect(proposalsBtn).toBeVisible();
  await proposalsBtn.click();
  await expect(page.getByRole("heading", { name: "Board Proposals" })).toBeVisible();
}

function getProposalCard(page: Page, text: string) {
  return page
    .getByRole("dialog")
    .locator("div")
    .filter({ hasText: text })
    .filter({ has: page.getByRole("button", { name: /Approve|Reject|Refresh Proposals/i }) })
    .last();
}

function recordEntry(entry: ScorecardEntry) {
  const existingIdx = scorecardEntries.findIndex((e) => e.caseId === entry.caseId);
  if (existingIdx >= 0) {
    scorecardEntries[existingIdx] = entry;
  } else {
    scorecardEntries.push(entry);
  }
}

const ALL_SEEDED_CASES: Array<{ caseId: string; title: string }> = [
  { caseId: "TC-HITL-01", title: "Approve CREATE_CARD" },
  { caseId: "TC-HITL-02", title: "Reject CREATE_CARD" },
  { caseId: "TC-HITL-03", title: "Idempotency / Double-click replay" },
  { caseId: "TC-HITL-04", title: "OCC conflict (409)" },
  { caseId: "TC-HITL-05", title: "24h TTL expiration (410)" },
  { caseId: "TC-HITL-06", title: "Global AI Kill-Switch (503)" },
  { caseId: "TC-HITL-RBAC", title: "Negative RBAC checks" },
  { caseId: "TC-HITL-DEPS-409", title: "Dependency gate on MOVE_CARD to DONE (409)" },
  { caseId: "TC-HITL-SRS-PLAYBOOK", title: "SRS-to-Board Playbook HITL flow" },
];

test.describe.serial("WS-5 HITL Full-Flow Acceptance Suite", () => {
  test.beforeAll(async () => {
    const check = await checkHitlPrerequisites(env);
    if (!check.ok) {
      skipReason = `Missing prerequisites: ${check.missing.join(" | ")}`;
      for (const item of ALL_SEEDED_CASES) {
        recordEntry({
          caseId: item.caseId,
          title: item.title,
          mode: "SEEDED",
          status: "SKIP",
          durationMs: 0,
          assertions: [],
          note: skipReason,
        });
      }
      if (env.strictMode) {
        throw new Error(skipReason);
      }
      return;
    }

    fixture = seedRunFixture(env, runId, testPassword);
    const [owner, pm, member, outsider, admin] = await Promise.all([
      loginWithPassword(env.backendUrl, fixture.users.owner.email, testPassword),
      loginWithPassword(env.backendUrl, fixture.users.pm.email, testPassword),
      loginWithPassword(env.backendUrl, fixture.users.member.email, testPassword),
      loginWithPassword(env.backendUrl, fixture.users.outsider.email, testPassword),
      loginWithPassword(env.backendUrl, fixture.users.admin.email, testPassword),
    ]);
    sessions = { owner, pm, member, outsider, admin };
  });

  // Skip before Playwright initializes the browser { page } fixture.
  test.beforeEach(() => {
    test.skip(Boolean(skipReason), skipReason ?? "Prerequisites unavailable");
  });

  test.afterAll(async () => {
    if (fixture) {
      try {
        cleanupRunFixture(env, fixture);
      } catch (err) {
        console.warn("[hitl-e2e] cleanup warning:", err);
      }
    }

    const report = buildScorecardReport(
      runId,
      {
        frontendUrl: env.frontendUrl,
        backendUrl: env.backendUrl,
        runLiveLlm: env.runLiveLlm,
        allowGlobalKillSwitch: env.allowGlobalKillSwitch,
      },
      scorecardEntries
    );
    const { markdownPath } = writeScorecardFiles(env.outputDir, report);
    console.log(`[hitl-e2e] Scorecard written to: ${markdownPath}`);
  });

  test("TC-HITL-01: Approve CREATE_CARD creates card, updates UI, and writes ActivityLog", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-01",
        title: "Approve CREATE_CARD",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const cardTitle = `Approved HITL card ${runId}`;
    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `Create card "${cardTitle}"`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: cardTitle,
        description: "Created via TC-HITL-01 approval.",
        priority: "HIGH",
      },
    });

    await openBoardProposals(page, fixture.boardId, sessions.pm);
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();
    const card = getProposalCard(page, cardTitle);
    await card.getByRole("button", { name: "Approve" }).click();

    await expect
      .poll(() => getProposalFromDb(env, proposal.id)?.status, { timeout: 10_000 })
      .toBe("APPROVED");
    await page.getByRole("button", { name: "Approved" }).click();
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();
    await expect(page.getByText(/Created/i).first()).toBeVisible();
    expect(countCardsInBoard(env, fixture.boardId, cardTitle)).toBe(1);

    const logs = getActivityLogsForProposal(
      env,
      fixture.boardId,
      proposal.id,
      "AI_PROPOSAL_APPROVED"
    );
    expect(logs.length).toBe(1);

    recordEntry({
      caseId: "TC-HITL-01",
      title: "Approve CREATE_CARD",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "UI APPROVED + Created 1 card",
        "DB proposal=APPROVED & card count=1",
        "ActivityLog AI_PROPOSAL_APPROVED=1",
      ],
    });
  });

  test("TC-HITL-02: Reject CREATE_CARD keeps board unchanged and writes ActivityLog", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-02",
        title: "Reject CREATE_CARD",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const cardTitle = `Rejected HITL card ${runId}`;
    const beforeCount = countCardsInBoard(env, fixture.boardId);
    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `Reject candidate "${cardTitle}"`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: cardTitle,
        priority: "LOW",
      },
    });

    await openBoardProposals(page, fixture.boardId, sessions.pm);
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();
    const card = getProposalCard(page, cardTitle);
    await card.getByRole("button", { name: "Reject" }).click();
    await card.getByRole("button", { name: "Confirm Reject" }).click();

    await expect
      .poll(() => getProposalFromDb(env, proposal.id)?.status, { timeout: 10_000 })
      .toBe("REJECTED");
    await page.getByRole("button", { name: "Rejected" }).click();
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();
    expect(countCardsInBoard(env, fixture.boardId)).toBe(beforeCount);

    const logs = getActivityLogsForProposal(
      env,
      fixture.boardId,
      proposal.id,
      "AI_PROPOSAL_REJECTED"
    );
    expect(logs.length).toBe(1);

    recordEntry({
      caseId: "TC-HITL-02",
      title: "Reject CREATE_CARD",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "DB proposal=REJECTED",
        `Card count unchanged (${beforeCount})`,
        "ActivityLog AI_PROPOSAL_REJECTED=1",
      ],
    });
  });

  test("TC-HITL-03: Idempotency replay creates exactly one card and one ActivityLog", async () => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-03",
        title: "Idempotency / Double-click replay",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const cardTitle = `Idempotent HITL card ${runId}`;
    const idempotencyKey = `idem-${runId}-${crypto.randomBytes(4).toString("hex")}`;
    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `Idempotent create "${cardTitle}"`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: cardTitle,
        priority: "MEDIUM",
      },
    });

    const first = await decideProposalApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE", idempotencyKey }
    );
    const second = await decideProposalApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE", idempotencyKey }
    );

    expect(first.status).toBe(200);
    expect(first.body.data?.idempotentReplay).toBe(false);
    expect(second.status).toBe(200);
    expect(second.body.data?.idempotentReplay).toBe(true);
    expect(countCardsInBoard(env, fixture.boardId, cardTitle)).toBe(1);

    const logs = getActivityLogsForProposal(
      env,
      fixture.boardId,
      proposal.id,
      "AI_PROPOSAL_APPROVED"
    );
    expect(logs.length).toBe(1);

    recordEntry({
      caseId: "TC-HITL-03",
      title: "Idempotency / Double-click replay",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "1st call idempotentReplay=false",
        "2nd call idempotentReplay=true",
        "Exactly 1 card & 1 ActivityLog",
      ],
    });
  });

  test("TC-HITL-04: OCC conflict returns 409 and locks UI Approve with Refresh Proposals", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-04",
        title: "OCC conflict (409)",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const beforeCard = getCardUpdatedAt(env, fixture.cards.upstreamId);
    expect(beforeCard).toBeTruthy();

    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "RESCHEDULE_CARD",
      summary: `OCC stale reschedule ${runId}`,
      payloadJson: {
        cardId: fixture.cards.upstreamId,
        dueDate: "2027-01-15",
      },
      targetSnapshotsJson: [
        { cardId: fixture.cards.upstreamId, updatedAt: beforeCard!.updatedAt },
      ],
    });

    // Mutate card after proposal snapshot was captured.
    const updateRes = await updateCardTitleApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.cards.upstreamId,
      `Upstream card mutated ${runId}`,
      beforeCard!.updatedAt
    );
    expect(updateRes.status).toBe(200);

    // Verify API returns 409 OCC_CONFLICT and keeps proposal PENDING.
    const apiConflict = await decideProposalApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE" }
    );
    expect(apiConflict.status).toBe(409);
    expect(apiConflict.body.error?.code).toBe("OCC_CONFLICT");

    await openBoardProposals(page, fixture.boardId, sessions.pm);
    await expect(page.getByText(`OCC stale reschedule ${runId}`).first()).toBeVisible();
    const card = getProposalCard(page, `OCC stale reschedule ${runId}`);
    await card.getByRole("button", { name: "Approve" }).click();

    await expect(page.getByRole("button", { name: /Refresh Proposals/i })).toBeVisible();
    expect(getProposalFromDb(env, proposal.id)?.status).toBe("PENDING");

    recordEntry({
      caseId: "TC-HITL-04",
      title: "OCC conflict (409)",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "API 409 OCC_CONFLICT",
        "UI shows Refresh Proposals button",
        "DB proposal remains PENDING",
      ],
    });
  });

  test("TC-HITL-05: Expired proposal (24h TTL) returns 410 and transitions to EXPIRED", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-05",
        title: "24h TTL expiration (410)",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const cardTitle = `Expired HITL card ${runId}`;
    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `Expired create "${cardTitle}"`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: cardTitle,
      },
      expiresOffsetMs: -5 * 60 * 1000,
    });

    await openBoardProposals(page, fixture.boardId, sessions.pm);
    await page.getByRole("button", { name: "All" }).click();
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();

    const expiredRes = await decideProposalApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE" }
    );
    expect(expiredRes.status).toBe(410);
    expect(expiredRes.body.error?.code).toBe("PROPOSAL_EXPIRED");
    expect(getProposalFromDb(env, proposal.id)?.status).toBe("EXPIRED");
    expect(countCardsInBoard(env, fixture.boardId, cardTitle)).toBe(0);

    await page.getByRole("button", { name: "Expired" }).click();
    await page.getByRole("button", { name: "Refresh" }).click();
    await expect(page.getByText(cardTitle, { exact: true }).first()).toBeVisible();

    recordEntry({
      caseId: "TC-HITL-05",
      title: "24h TTL expiration (410)",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "UI lists under Expired tab",
        "API 410 PROPOSAL_EXPIRED",
        "DB proposal=EXPIRED & 0 cards created",
      ],
    });
  });

  test("TC-HITL-06: Global AI Kill-Switch returns 503 and locks UI actions (restored in finally)", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-06",
        title: "Global AI Kill-Switch (503)",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    if (!env.allowGlobalKillSwitch) {
      recordEntry({
        caseId: "TC-HITL-06",
        title: "Global AI Kill-Switch (503)",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: "Set HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH=1 on isolated test DB to enable",
      });
      test.skip(true, "HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH is disabled");
      return;
    }

    const previous = await getKillSwitchApi(env.backendUrl, sessions.admin.accessToken);
    const wasDisabled = Boolean(previous.body.data?.isAiDisabled);

    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `Kill-switch guarded card ${runId}`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: `Kill-switch card ${runId}`,
      },
    });

    try {
      const enabledRes = await setKillSwitchApi(
        env.backendUrl,
        sessions.admin.accessToken,
        true,
        "E2E maintenance drill"
      );
      expect(enabledRes.status).toBe(200);

      const decideRes = await decideProposalApi(
        env.backendUrl,
        sessions.pm.accessToken,
        fixture.boardId,
        proposal.id,
        { decision: "APPROVE" }
      );
      expect(decideRes.status).toBe(503);
      expect(decideRes.body.error?.code).toBe("AI_SERVICE_DISABLED");

      await openBoardProposals(page, fixture.boardId, sessions.pm);
      await expect(page.getByText(/Read-only while AI is disabled/i)).toBeVisible();
    } finally {
      await setKillSwitchApi(env.backendUrl, sessions.admin.accessToken, wasDisabled, null);
      const verifyRestored = await getKillSwitchApi(env.backendUrl, sessions.admin.accessToken);
      expect(verifyRestored.body.data?.isAiDisabled).toBe(wasDisabled);
    }

    recordEntry({
      caseId: "TC-HITL-06",
      title: "Global AI Kill-Switch (503)",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "API 503 AI_SERVICE_DISABLED",
        "UI shows Read-only while AI is disabled",
        "Kill-Switch restored in finally",
      ],
    });
  });

  test("TC-HITL-RBAC: Member is read-only (403) and Outsider is blocked (403/404)", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-RBAC",
        title: "Negative RBAC checks",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "CREATE_CARD",
      summary: `RBAC guarded card ${runId}`,
      payloadJson: {
        listId: fixture.lists.todoId,
        title: `RBAC card ${runId}`,
      },
    });

    const memberDecide = await decideProposalApi(
      env.backendUrl,
      sessions.member.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE" }
    );
    expect(memberDecide.status).toBe(403);

    const outsiderList = await listBoardProposals(
      env.backendUrl,
      sessions.outsider.accessToken,
      fixture.boardId
    );
    expect([403, 404]).toContain(outsiderList.status);

    const outsiderDecide = await decideProposalApi(
      env.backendUrl,
      sessions.outsider.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE" }
    );
    expect([403, 404]).toContain(outsiderDecide.status);

    await openBoardProposals(page, fixture.boardId, sessions.member);
    await expect(
      page
        .getByTestId(`proposal-card-${proposal.id}`)
        .getByText(/Only board Owners or PMs can approve or reject proposals/i)
    ).toBeVisible();
    await expect(
      page.getByRole("button", { name: "Approve", exact: true })
    ).toHaveCount(0);
    // Double-check DB proposal status was already asserted before UI check.
    const dbProposal = getProposalFromDb(env, proposal.id);
    expect(dbProposal?.status).toBe("PENDING");

    recordEntry({
      caseId: "TC-HITL-RBAC",
      title: "Negative RBAC checks",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "MEMBER API decide=403 & UI read-only",
        `OUTSIDER list=${outsiderList.status}, decide=${outsiderDecide.status}`,
      ],
    });
  });

  test("TC-HITL-DEPS-409: Moving dependent card to DONE returns 409 DEPENDENCIES_UNSATISFIED", async () => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-DEPS-409",
        title: "Dependency gate on MOVE_CARD to DONE (409)",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const proposal = createProposalFixture(env, {
      boardId: fixture.boardId,
      requestedBy: fixture.users.pm.id,
      actionType: "MOVE_CARD",
      summary: `Blocked move to DONE ${runId}`,
      payloadJson: {
        cardId: fixture.cards.dependentId,
        targetListId: fixture.lists.doneId,
      },
    });

    const moveRes = await decideProposalApi(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      proposal.id,
      { decision: "APPROVE" }
    );
    expect(moveRes.status).toBe(409);
    expect(moveRes.body.error?.code).toBe("DEPENDENCIES_UNSATISFIED");
    expect(getProposalFromDb(env, proposal.id)?.status).toBe("PENDING");

    recordEntry({
      caseId: "TC-HITL-DEPS-409",
      title: "Dependency gate on MOVE_CARD to DONE (409)",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "API 409 DEPENDENCIES_UNSATISFIED",
        "DB proposal remains PENDING",
      ],
    });
  });

  test("TC-HITL-SRS-PLAYBOOK: BoardPlaybookModal generates 24h HITL proposals with messageId and PM approves", async ({
    page,
  }) => {
    const started = Date.now();
    if (skipReason || !fixture || !sessions) {
      recordEntry({
        caseId: "TC-HITL-SRS-PLAYBOOK",
        title: "SRS-to-Board Playbook HITL flow",
        mode: "SEEDED",
        status: "SKIP",
        durationMs: 0,
        assertions: [],
        note: skipReason ?? "Prerequisites unavailable",
      });
      test.skip(true, skipReason ?? "Prerequisites unavailable");
      return;
    }

    const srsTitle = `SRS OAuth audit log ${runId}`;
    await injectAuthSession(page, sessions.pm);
    await page.goto(`${env.frontendUrl}/boards/${fixture.boardId}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: /Playbook & SRS AI/i }).click();
    await page.getByRole("tab", { name: /SRS-to-Board HITL/i }).click();
    await page
      .getByPlaceholder(/Paste SRS requirements/i)
      .fill(`- Build REST API for ${srsTitle}`);
    await page.getByRole("button", { name: /Generate Sprint Plan \(HITL\)/i }).click();

    await expect(page.getByText(new RegExp(srsTitle, "i")).first()).toBeVisible();
    const listRes = await listBoardProposals(
      env.backendUrl,
      sessions.pm.accessToken,
      fixture.boardId,
      "PENDING"
    );
    expect(listRes.status).toBe(200);
    const createdProposal = listRes.body.data?.[0];
    expect(createdProposal?.messageId).toBeTruthy();

    await page.getByRole("button", { name: "Approve" }).first().click();
    await expect
      .poll(() => countCardsInBoard(env, fixture.boardId, srsTitle), { timeout: 10_000 })
      .toBe(1);
    await expect(page.getByText(/APPROVED/i).first()).toBeVisible();

    recordEntry({
      caseId: "TC-HITL-SRS-PLAYBOOK",
      title: "SRS-to-Board Playbook HITL flow",
      mode: "SEEDED",
      status: "PASS",
      durationMs: Date.now() - started,
      assertions: [
        "Proposal linked with assistant messageId",
        "PM approved via useAiCopilotStore",
        "Card created in DB (count=1)",
      ],
    });
  });
});
