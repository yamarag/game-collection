import { defineConfig, devices } from "@playwright/test";
import { frontendEnv, webPort } from "../support/local-supabase";

const CI = !!process.env.CI;
const baseURL = `http://127.0.0.1:${webPort()}`;

export default defineConfig({
  testDir: ".",
  testMatch: "*.spec.ts",
  outputDir: "../.output/test-results",
  forbidOnly: CI,
  retries: CI ? 1 : 0,
  workers: CI ? 2 : undefined,
  reporter: CI
    ? [["github"], ["html", { outputFolder: "../.output/playwright-report", open: "never" }]]
    : "list",
  globalSetup: "./global-setup.ts",
  use: {
    baseURL,
    locale: "ja-JP",
    timezoneId: "Asia/Tokyo",
    // トレースにはパスワードやトークンが入る。公開リポジトリの CI の成果物に残さないよう、CI では取らない
    trace: CI ? "off" : "retain-on-failure",
    screenshot: "only-on-failure",
  },
  projects: [
    { name: "chrome", use: { ...devices["Desktop Chrome"] } },
    // iPhone の Chrome も中身は Safari と同じ WebKit なので、WebKit で iPhone の画面サイズを確かめる
    { name: "iphone", use: { ...devices["iPhone 15"] } },
  ],
  webServer: {
    // dist/ を上書きしないよう、E2E 用のビルドは dist-e2e/ に出す
    command: `bunx vite build --outDir dist-e2e --emptyOutDir && bunx vite preview --outDir dist-e2e --host 127.0.0.1 --port ${webPort()} --strictPort`,
    cwd: "../..",
    env: frontendEnv(),
    url: baseURL,
    reuseExistingServer: false,
    timeout: 180_000,
    stdout: "ignore",
    stderr: "pipe",
  },
});
