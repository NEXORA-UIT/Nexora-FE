import { describe, expect, it } from "vitest";
import {
  checkHitlPrerequisites,
  loadHitlE2eEnv,
} from "../../tests/e2e/hitl/env";
import {
  buildScorecardReport,
  formatScorecardMarkdown,
} from "../../tests/e2e/hitl/scorecard";

describe("HITL E2E env helper", () => {
  it("parses defaults and truthy opt-in flags cleanly", () => {
    const defaults = loadHitlE2eEnv({}, "C:/repo/Frontend");
    expect(defaults.frontendUrl).toBe("http://localhost:5173");
    expect(defaults.backendUrl).toBe("http://localhost:3000");
    expect(defaults.databaseUrl).toBeNull();
    expect(defaults.runLiveLlm).toBe(false);
    expect(defaults.allowGlobalKillSwitch).toBe(false);
    expect(defaults.strictMode).toBe(false);

    const configured = loadHitlE2eEnv(
      {
        HITL_E2E_FRONTEND_URL: "http://127.0.0.1:4173/",
        HITL_E2E_BACKEND_URL: "http://127.0.0.1:3001///",
        HITL_E2E_DATABASE_URL: "postgresql://user:pass@localhost:5432/nexora_test",
        HITL_E2E_RUN_LIVE_LLM: "1",
        HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH: "true",
        HITL_E2E_STRICT: "yes",
      },
      "C:/repo/Frontend"
    );
    expect(configured.frontendUrl).toBe("http://127.0.0.1:4173");
    expect(configured.backendUrl).toBe("http://127.0.0.1:3001");
    expect(configured.databaseUrl).toBe("postgresql://user:pass@localhost:5432/nexora_test");
    expect(configured.runLiveLlm).toBe(true);
    expect(configured.allowGlobalKillSwitch).toBe(true);
    expect(configured.strictMode).toBe(true);
  });

  it("reports missing prerequisites truthfully when services or DB env are absent", async () => {
    const env = loadHitlE2eEnv({
      HITL_E2E_BACKEND_DIR: "C:/does-not-exist/be",
    });
    const fakeFetch: typeof fetch = async () => {
      throw new Error("ECONNREFUSED");
    };

    const result = await checkHitlPrerequisites(env, fakeFetch);
    expect(result.ok).toBe(false);
    expect(result.details.frontendReachable).toBe(false);
    expect(result.details.backendReachable).toBe(false);
    expect(result.details.backendDirExists).toBe(false);
    expect(result.details.databaseUrlConfigured).toBe(false);
    expect(result.missing.length).toBe(4);
  });
});

describe("HITL E2E scorecard helper", () => {
  it("computes accurate totals and renders markdown scorecard table", () => {
    const report = buildScorecardReport(
      "hitl-test-01",
      {
        frontendUrl: "http://localhost:5173",
        backendUrl: "http://localhost:3000",
        runLiveLlm: false,
        allowGlobalKillSwitch: true,
      },
      [
        {
          caseId: "TC-HITL-01",
          title: "Approve CREATE_CARD",
          mode: "SEEDED",
          status: "PASS",
          durationMs: 1234.4,
          assertions: ["UI APPROVED", "ActivityLog AI_PROPOSAL_APPROVED"],
        },
        {
          caseId: "TC-HITL-04",
          title: "OCC conflict",
          mode: "SEEDED",
          status: "FAIL",
          durationMs: 850,
          assertions: ["409 OCC_CONFLICT"],
          note: "Refresh button missing",
        },
        {
          caseId: "TC-HITL-06",
          title: "Global AI Kill-Switch",
          mode: "SEEDED",
          status: "SKIP",
          durationMs: 0,
          assertions: [],
          note: "HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH=0",
        },
      ],
      "2026-12-26T10:00:00.000Z"
    );

    expect(report.totals).toEqual({
      total: 3,
      passed: 1,
      failed: 1,
      skipped: 1,
    });

    const md = formatScorecardMarkdown(report);
    expect(md).toContain("**1 PASS** / **1 FAIL** / **1 SKIP** (total 3)");
    expect(md).toContain("`TC-HITL-01`");
    expect(md).toContain("`TC-HITL-04`");
    expect(md).toContain("Refresh button missing");
    expect(md).toContain("HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH=0");
  });
});
