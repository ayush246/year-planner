import { defineConfig } from '@playwright/test';

/** Uses the Edge that comes with Windows. Set PW_CHANNEL to `chrome` or `chromium` elsewhere. */
export default defineConfig({
  testDir: 'e2e',
  // Each page draws in 3D, so more of them at once would starve each other.
  workers: 4,
  fullyParallel: true,
  timeout: 60_000,
  expect: { timeout: 8000 },
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4311',
    channel: process.env['PW_CHANNEL'] ?? 'msedge',
    viewport: { width: 1280, height: 820 },
    timezoneId: 'Europe/London',
    locale: 'en-GB',
    colorScheme: 'light',
    contextOptions: { reducedMotion: 'reduce' },
    screenshot: 'only-on-failure',
  },
  webServer: {
    command: 'npx ng serve --port 4311',
    url: 'http://localhost:4311',
    reuseExistingServer: true,
    timeout: 120_000,
  },
});
