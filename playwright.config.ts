import { defineConfig, devices } from "@playwright/test";

import { APP_URL } from "./e2e/app-url";

const baseURL = "http://127.0.0.1:4324";

export default defineConfig({
  testDir: "./e2e",
  testMatch: ["**/*.spec.ts"],
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  workers: process.env.CI ? 2 : 1,
  // Keep Playwright output out of the repo root, under the gitignored .artifacts/ folder.
  outputDir: ".artifacts/test-results",
  reporter: process.env.CI
    ? [["html", { open: "never", outputFolder: ".artifacts/playwright-report" }], ["dot"]]
    : [["line"], ["html", { open: "never", outputFolder: ".artifacts/playwright-report" }]],
  timeout: 60000,
  // Fail a hung suite fast instead of waiting on the job timeout (healthy CI run: ~2 min).
  globalTimeout: process.env.CI ? 5 * 60_000 : undefined,
  expect: { timeout: 10000 },
  use: {
    baseURL,
    trace: process.env.CI ? "on-first-retry" : "off",
    screenshot: process.env.CI ? "only-on-failure" : "off",
    navigationTimeout: 30000,
    actionTimeout: 10000,
  },
  projects: [
    {
      name: "chromium",
      use: {
        ...devices["Desktop Chrome"],
        launchOptions: {
          args: [
            "--disable-dev-shm-usage",
            "--disable-gpu",
            "--no-sandbox",
            "--disable-setuid-sandbox",
          ],
        },
      },
    },
  ],
  // The site and the dedicated app are separate Workers (`apps/site/cloudflare.config.ts`, `apps/web/cloudflare.config.ts`).
  webServer: [
    {
      command: process.env.CI ? "bun run preview" : "bun run build:site && bun run preview",
      url: baseURL,
      reuseExistingServer: !process.env.CI || !!process.env.PLAYWRIGHT_REUSE_SERVER,
      timeout: process.env.CI ? 120_000 : 180_000,
      stdout: "pipe",
      stderr: "pipe",
      env: {
        DISABLE_ASTRO_TOOLBAR: "true",
        NODE_ENV: "production",
        ASTRO_TELEMETRY_DISABLED: "1",
        PUBLIC_ACCOUNT_URL: baseURL,
        PUBLIC_APP_URL: APP_URL,
      },
    },
    {
      // Builds separate outputs (`apps/site/dist/`, `apps/web/dist/`), so the two servers can start together.
      command: process.env.CI ? "bun run preview:app" : "bun run build:web && bun run preview:app",
      url: APP_URL,
      reuseExistingServer: !process.env.CI || !!process.env.PLAYWRIGHT_REUSE_SERVER,
      timeout: process.env.CI ? 120_000 : 240_000,
      stdout: "pipe",
      stderr: "pipe",
    },
  ],
});
