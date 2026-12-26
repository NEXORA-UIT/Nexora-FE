import fs from "node:fs";
import path from "node:path";

export interface HitlE2eEnv {
  frontendUrl: string;
  backendUrl: string;
  backendDir: string;
  databaseUrl: string | null;
  runLiveLlm: boolean;
  allowGlobalKillSwitch: boolean;
  strictMode: boolean;
  outputDir: string;
}

export interface PrerequisiteCheckResult {
  ok: boolean;
  missing: string[];
  details: {
    frontendReachable: boolean;
    backendReachable: boolean;
    backendDirExists: boolean;
    databaseUrlConfigured: boolean;
  };
}

function isTruthyFlag(raw: string | undefined): boolean {
  if (!raw) return false;
  return ["1", "true", "yes", "on"].includes(raw.trim().toLowerCase());
}

export function loadHitlE2eEnv(
  rawEnv: Record<string, string | undefined> = process.env,
  cwd: string = process.cwd()
): HitlE2eEnv {
  const frontendUrl = (rawEnv.HITL_E2E_FRONTEND_URL || "http://localhost:5173").replace(
    /\/+$/,
    ""
  );
  const backendUrl = (rawEnv.HITL_E2E_BACKEND_URL || "http://localhost:3000").replace(
    /\/+$/,
    ""
  );
  const backendDirRaw = rawEnv.HITL_E2E_BACKEND_DIR || "../Backend/be";
  const backendDir = path.isAbsolute(backendDirRaw)
    ? backendDirRaw
    : path.resolve(cwd, backendDirRaw);
  const databaseUrl = rawEnv.HITL_E2E_DATABASE_URL?.trim() || null;

  return {
    frontendUrl,
    backendUrl,
    backendDir,
    databaseUrl,
    runLiveLlm: isTruthyFlag(rawEnv.HITL_E2E_RUN_LIVE_LLM),
    allowGlobalKillSwitch: isTruthyFlag(rawEnv.HITL_E2E_ALLOW_GLOBAL_KILL_SWITCH),
    strictMode: isTruthyFlag(rawEnv.HITL_E2E_STRICT),
    outputDir: path.resolve(cwd, rawEnv.HITL_E2E_OUTPUT_DIR || "test-results/hitl-e2e"),
  };
}

export async function isHttpReachable(
  url: string,
  timeoutMs = 3000,
  fetchImpl: typeof fetch = fetch
): Promise<boolean> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetchImpl(url, { method: "GET", signal: controller.signal });
    // Any HTTP response confirms the server is listening (even 401/404 on root).
    return response.status > 0;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

export async function checkHitlPrerequisites(
  env: HitlE2eEnv,
  fetchImpl: typeof fetch = fetch
): Promise<PrerequisiteCheckResult> {
  const [frontendReachable, backendReachable] = await Promise.all([
    isHttpReachable(env.frontendUrl, 3000, fetchImpl),
    isHttpReachable(`${env.backendUrl}/api/v1/auth/me`, 3000, fetchImpl),
  ]);
  const backendDirExists = fs.existsSync(path.join(env.backendDir, "package.json"));
  const databaseUrlConfigured = Boolean(env.databaseUrl);

  const missing: string[] = [];
  if (!frontendReachable) missing.push(`Frontend unreachable at ${env.frontendUrl}`);
  if (!backendReachable) missing.push(`Backend unreachable at ${env.backendUrl}`);
  if (!backendDirExists) {
    missing.push(`Backend directory missing package.json at ${env.backendDir}`);
  }
  if (!databaseUrlConfigured) {
    missing.push("HITL_E2E_DATABASE_URL is not set (isolated test Postgres required)");
  }

  return {
    ok: missing.length === 0,
    missing,
    details: {
      frontendReachable,
      backendReachable,
      backendDirExists,
      databaseUrlConfigured,
    },
  };
}
