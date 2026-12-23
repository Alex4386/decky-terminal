import { defineConfig } from '@playwright/test';

// UI tests against the browser harness (ui-harness/, docs/TESTING.md "UI tests").
// PLAYWRIGHT_CHROMIUM=/usr/bin/chromium uses a system browser instead of Playwright's download.
const PORT = Number(process.env.UI_HARNESS_PORT ?? 4173);

export default defineConfig({
  testDir: 'tests/ui',
  snapshotPathTemplate: '{testDir}/__screenshots__/{testFilePath}/{arg}{ext}',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : [['list']],
  expect: {
    // The container (scripts/ui-tests.sh) renders the same everywhere, so even a changed icon fails.
    // Other machines differ in fonts and anti-aliasing; there only layout changes do.
    toHaveScreenshot: { ...(process.env.UI_TESTS_PINNED ? { maxDiffPixels: 50 } : { maxDiffPixelRatio: 0.01 }), threshold: 0.2, animations: 'disabled', caret: 'hide' },
  },
  use: {
    baseURL: `http://127.0.0.1:${PORT}`,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    colorScheme: 'dark',
    locale: 'en-US',
    timezoneId: 'UTC',
    screenshot: 'on',
    trace: 'retain-on-failure',
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
  },
  // every test runs against both @decky/ui flavours the loader can inject; screenshots are shared
  projects: [
    { name: 'loader4-dfl5', metadata: { dfl: 5 }, use: { browserName: 'chromium' } },
    { name: 'loader3-dfl4', metadata: { dfl: 4 }, use: { browserName: 'chromium' } },
  ],
  webServer: {
    command: `node ui-harness/serve.mjs ${PORT}`,
    url: `http://127.0.0.1:${PORT}/`,
    reuseExistingServer: !process.env.CI,
  },
});
