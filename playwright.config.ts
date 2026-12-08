import { defineConfig } from "@playwright/test";

// Test-only credentials: the provisioner M2M client and the seeded test user.
process.loadEnvFile(".env.provisioner");
process.loadEnvFile(".env.test-user");
process.loadEnvFile("app/.env.local");

export default defineConfig({
  testDir: "tests/e2e",
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [["list"], ["html", { open: "never", outputFolder: "docs/e2e-report" }]],
  use: {
    baseURL: process.env.APP_BASE_URL ?? "http://localhost:3000",
    channel: "chrome", // use the installed Chrome instead of downloading browsers
    screenshot: "on",
    trace: "retain-on-failure",
  },
  webServer: {
    command: "npm run dev --prefix app",
    url: "http://localhost:3000",
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
