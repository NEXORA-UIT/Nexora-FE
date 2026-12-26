import fs from "node:fs";
import path from "node:path";

export type ScorecardStatus = "PASS" | "FAIL" | "SKIP";

export interface ScorecardEntry {
  caseId: string;
  title: string;
  mode: "SEEDED" | "LIVE_LLM";
  status: ScorecardStatus;
  durationMs: number;
  assertions: string[];
  note?: string;
  evidencePath?: string;
}

export interface ScorecardReport {
  runId: string;
  generatedAt: string;
  environment: {
    frontendUrl: string;
    backendUrl: string;
    runLiveLlm: boolean;
    allowGlobalKillSwitch: boolean;
  };
  totals: {
    total: number;
    passed: number;
    failed: number;
    skipped: number;
  };
  entries: ScorecardEntry[];
}

export function buildScorecardReport(
  runId: string,
  environment: ScorecardReport["environment"],
  entries: ScorecardEntry[],
  generatedAt: string = new Date().toISOString()
): ScorecardReport {
  const passed = entries.filter((e) => e.status === "PASS").length;
  const failed = entries.filter((e) => e.status === "FAIL").length;
  const skipped = entries.filter((e) => e.status === "SKIP").length;

  return {
    runId,
    generatedAt,
    environment,
    totals: {
      total: entries.length,
      passed,
      failed,
      skipped,
    },
    entries,
  };
}

export function formatScorecardMarkdown(report: ScorecardReport): string {
  const lines: string[] = [
    `# HITL E2E Acceptance Scorecard`,
    ``,
    `- **Run ID:** \`${report.runId}\``,
    `- **Generated at:** \`${report.generatedAt}\``,
    `- **Frontend URL:** \`${report.environment.frontendUrl}\``,
    `- **Backend URL:** \`${report.environment.backendUrl}\``,
    `- **Live LLM:** \`${report.environment.runLiveLlm ? "ON" : "OFF"}\``,
    `- **Global Kill-Switch Test:** \`${report.environment.allowGlobalKillSwitch ? "ON" : "OFF"}\``,
    `- **Summary:** **${report.totals.passed} PASS** / **${report.totals.failed} FAIL** / **${report.totals.skipped} SKIP** (total ${report.totals.total})`,
    ``,
    `| Case ID | Scenario | Mode | Status | Duration (ms) | Assertions / Note |`,
    `| --- | --- | --- | --- | ---: | --- |`,
  ];

  for (const entry of report.entries) {
    const detailParts = [...entry.assertions];
    if (entry.note) detailParts.push(entry.note);
    if (entry.evidencePath) detailParts.push(`evidence: \`${entry.evidencePath}\``);
    const detail = detailParts.join("; ").replace(/\|/g, "\\|") || "—";
    lines.push(
      `| \`${entry.caseId}\` | ${entry.title.replace(/\|/g, "\\|")} | ${entry.mode} | **${entry.status}** | ${Math.round(entry.durationMs)} | ${detail} |`
    );
  }

  lines.push("");
  return lines.join("\n");
}

export function writeScorecardFiles(outputDir: string, report: ScorecardReport): {
  jsonPath: string;
  markdownPath: string;
} {
  fs.mkdirSync(outputDir, { recursive: true });
  const jsonPath = path.join(outputDir, "scorecard.json");
  const markdownPath = path.join(outputDir, "scorecard.md");
  fs.writeFileSync(jsonPath, JSON.stringify(report, null, 2), "utf8");
  fs.writeFileSync(markdownPath, formatScorecardMarkdown(report), "utf8");
  return { jsonPath, markdownPath };
}
