import crypto from "node:crypto";
import { expect, test } from "@playwright/test";
import { injectAuthSession, listBoardProposals, loginWithPassword } from "./api-helpers";
import { cleanupRunFixture, countCardsInBoard, seedRunFixture, type SeededRunFixture } from "./db-bridge";
import { checkHitlPrerequisites, loadHitlE2eEnv } from "./env";

const env = loadHitlE2eEnv();

test.describe("WS-5 HITL Live LLM Smoke (opt-in)", () => {
  const runId = `hitl-llm-${Date.now()}-${crypto.randomBytes(2).toString("hex")}`;
  const testPassword = `HitlLlm!${crypto.randomBytes(6).toString("hex")}`;
  let fixture: SeededRunFixture | null = null;
  let liveSkipReason: string | null = null;

  test.beforeAll(async () => {
    if (!env.runLiveLlm) {
      liveSkipReason = "Set HITL_E2E_RUN_LIVE_LLM=1 to run live LLM smoke test";
      return;
    }
    const check = await checkHitlPrerequisites(env);
    if (!check.ok) {
      liveSkipReason = `Missing prerequisites: ${check.missing.join(" | ")}`;
    }
  });

  test.beforeEach(() => {
    test.skip(Boolean(liveSkipReason), liveSkipReason ?? "Live LLM smoke skipped");
  });

  test.afterAll(() => {
    if (fixture) {
      try {
        cleanupRunFixture(env, fixture);
      } catch (err) {
        console.warn("[hitl-live-llm] cleanup warning:", err);
      }
    }
  });

  test("LIVE-LLM-01: AI Assistant generates a PENDING HITL proposal and PM approves it", async ({
    page,
  }) => {
    fixture = seedRunFixture(env, runId, testPassword);
    const pmSession = await loginWithPassword(env.backendUrl, fixture.users.pm.email, testPassword);

    const cardTitle = `Live LLM Smoke ${runId}`;
    await injectAuthSession(page, pmSession);
    await page.goto(`${env.frontendUrl}/boards/${fixture.boardId}`, { waitUntil: "networkidle" });

    await page.getByRole("button", { name: "AI Copilot" }).click();
    const promptInput = page.locator("textarea").last();
    await promptInput.fill(
      `Please propose creating a new card titled "${cardTitle}" in the "To Do" list.`
    );
    await promptInput.press("Enter");

    await expect
      .poll(
        async () => {
          const res = await listBoardProposals(
            env.backendUrl,
            pmSession.accessToken,
            fixture!.boardId,
            "PENDING"
          );
          return res.body.data?.length ?? 0;
        },
        { timeout: 45_000, intervals: [2_000] }
      )
      .toBeGreaterThan(0);

    await page.getByRole("button", { name: "Approve" }).first().click();
    await expect
      .poll(() => countCardsInBoard(env, fixture!.boardId, cardTitle), {
        timeout: 15_000,
        intervals: [1_000],
      })
      .toBe(1);
  });
});
