import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'e2e',
  testMatch: ['**/screenshots.spec.ts'],
  timeout: 60_000,
  workers: 1,
  reporter: 'list',
  use: {
    baseURL: 'http://localhost:5402',
    channel: 'chrome',
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: 'pnpm build && pnpm preview',
    url: 'http://localhost:5402',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
