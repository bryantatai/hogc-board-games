import { defineConfig, devices, type Project } from '@playwright/test';

// `npm run e2e:devices` (DEVICES=1) adds these phones: Android on Chromium (as Telegram's Android WebView),
// iPhones on WebKit (as Telegram's iOS WKWebView). Sizes are the space a Mini App gets, smallest to largest.
const edge = process.env.PW_CHANNEL ? { channel: process.env.PW_CHANNEL } : {};
const android = (name: string, width: number, height: number, deviceScaleFactor: number): Project => ({
  name,
  use: { ...devices['Pixel 7'], ...edge, browserName: 'chromium', viewport: { width, height }, deviceScaleFactor, isMobile: true, hasTouch: true },
});
const iphone = (name: string, preset: string, height: number): Project => ({
  name,
  use: { ...devices[preset], browserName: 'webkit', viewport: { width: devices[preset]!.viewport.width, height }, isMobile: true, hasTouch: true },
});
const PHONES: Project[] = [
  android('android-small-320', 320, 640, 3), // small / older Android, or large display size
  android('galaxy-s24-360', 360, 740, 3),
  android('pixel-8-412', 412, 860, 2.625),
  android('galaxy-ultra-480', 480, 980, 2.25),
  iphone('iphone-se', 'iPhone SE', 560), // smallest iPhone, short screen
  iphone('iphone-15', 'iPhone 15', 760),
  iphone('iphone-15-pro-max', 'iPhone 15 Pro Max', 840),
];

// Phone-sized Chromium against the Vite dev server in mock mode (?mock=1). Port 5174 keeps it apart from `npm run dev`.
const PORT = Number(process.env.PW_PORT ?? 5174);

export default defineConfig({
  testDir: 'web/e2e',
  outputDir: 'test-results/',
  timeout: 30_000,
  fullyParallel: true,
  retries: 0,
  reporter: [['list']],
  // Screenshot baselines (quality.spec.ts): saved when missing, kept per OS under web/e2e/__screenshots__.
  updateSnapshots: 'missing',
  snapshotPathTemplate: 'web/e2e/__screenshots__/{arg}-{projectName}-{platform}{ext}',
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
    ...(process.env.DEVICES ? PHONES : []),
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
