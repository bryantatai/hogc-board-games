import { defineConfig } from '@playwright/test';

// Phone-sized Chromium against the Vite dev server in mock mode (?mock=1). Port 5174 keeps it apart from `npm run dev`.
const PORT = 5174;

export default defineConfig({
  testDir: 'web/e2e',
  outputDir: 'test-results/',
  timeout: 30_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  // Screenshot baselines (quality.spec.ts): saved when missing, kept per OS under web/e2e/__screenshots__.
  updateSnapshots: 'missing',
  snapshotPathTemplate: 'web/e2e/__screenshots__/{arg}-{platform}{ext}',
  use: {
    baseURL: `http://localhost:${PORT}/hogc-board-games/`,
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'phone-chromium',
      use: {
        browserName: 'chromium',
        // PW_CHANNEL=msedge runs on an installed Edge (machines without Playwright's own Chromium).
        ...(process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {}),
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
        userAgent:
          'Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36',
      },
    },
  ],
  webServer: {
    command: `npx vite --config web/vite.config.ts --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}/hogc-board-games/`,
    // The mock API uses the FAKE sample weights in tests, even if private/weights.csv exists.
    env: { HOGC_WEIGHTS: 'sample' },
    reuseExistingServer: false,
    timeout: 60_000,
  },
});
