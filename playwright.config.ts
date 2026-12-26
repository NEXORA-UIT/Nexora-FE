import { defineConfig } from "@playwright/test";

const frontendUrl = process.env.HITL_E2E_FRONTEND_URL || "http://localhost:5173";

export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 60_000,
  expect: {
    timeout: 15_000,
  },
  // Sequential execution prevents global Kill-Switch (TC-HITL-06) from racing other tests.
  workers: 1,
  fullyParallel: false,
  // Zero retries avoids hiding flaky idempotency or OCC conflict behavior.
  retries: 0,
  reporter: [
    ["list"],
    ["html", { outputFolder: "playwright-report/hitl-e2e", open: "never" }],
  ],
  outputDir: "test-results/hitl-e2e/artifacts",
  use: {
    baseURL: frontendUrl,
    trace: "retain-on-failure",
    screenshot: "on",
    video: process.env.HITL_E2E_VIDEO === "1" ? "retain-on-failure" : "off",
    viewport: { width: 1440, height: 900 },
    ...(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH
      ? { launchOptions: { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH } }
      : {}),
  },
});
