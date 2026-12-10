// Quality checks on the main screens, in Telegram light and dark:
//  - accessibility: axe-core WCAG 2.2 A/AA rules (contrast, labels, names, roles, focus)
//  - look: screenshot comparison, so an unintended layout or colour change fails the run.
// The clock is fixed and outside images are blocked, so screenshots are the same every day.
// After an intended design change: `npm run e2e:look:update` (baselines are per OS; they are made on Windows).
import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

const FIXED_NOW = new Date('2026-12-02T03:00:00Z'); // Wed 2 Dec, 11:00 in Singapore
const main = (page: Page) => page.locator('#tgm-main');

type Screen = { name: string; open: (page: Page, theme: string) => Promise<void> };

const SCREENS: Screen[] = [
  {
    name: 'home',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}`);
      await expect(page.locator('.mycard').first()).toBeVisible();
    },
  },
  {
    name: 'find',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}`);
      await page.getByRole('button', { name: 'Find' }).click();
      await expect(page.getByRole('searchbox', { name: 'Search games' })).toBeVisible();
    },
  },
  {
    name: 'game',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}#tgWebAppStartParam=c_CDN-B`);
      await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
    },
  },
  {
    name: 'return-day',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}#tgWebAppStartParam=c_CDN-B`);
      await main(page).click();
      await expect(page.getByRole('dialog', { name: 'When will you bring it back?' })).toBeVisible();
      await page.waitForTimeout(400); // sheet slide-up finishes
    },
  },
  {
    name: 'welcome',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=new${t}#tgWebAppStartParam=c_CDN-B`);
      await main(page).click();
      await expect(page.getByRole('heading', { name: 'New player' })).toBeVisible();
    },
  },
  {
    name: 'borrowed',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}#tgWebAppStartParam=c_CDN-B`);
      await main(page).click();
      await page.getByRole('dialog', { name: 'When will you bring it back?' }).getByRole('button', { name: /^Borrow/ }).click();
      await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
    },
  },
  {
    name: 'return-steps',
    open: async (page, t) => {
      await page.goto(`?mock=1${t}&scan=https://bryantatai.github.io/hogc-board-games/c/AVL-B`);
      await page.locator('.mycard').getByRole('button', { name: 'Return' }).click();
      await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
    },
  },
  {
    name: 'crew-dashboard',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await expect(page.locator('.dcard.check').first()).toBeVisible();
    },
  },
];

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // Publisher covers and video thumbnails come from other sites: block them so the generated covers show.
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (r) => (r.request().resourceType() === 'image' ? r.abort() : r.continue()));
});

for (const theme of ['light', 'dark'] as const) {
  const t = theme === 'dark' ? '&theme=dark' : '';
  for (const s of SCREENS) {
    test(`accessibility: ${s.name} (${theme})`, async ({ page }) => {
      await s.open(page, t);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        // The fake Telegram header and buttons are test scaffolding, not part of the app.
        .exclude('#tgm-head')
        .exclude('#tgm-bar')
        .analyze();
      const found = results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
      expect(found, 'accessibility problems').toEqual([]);
    });

    test(`look: ${s.name} (${theme})`, async ({ page }) => {
      await s.open(page, t);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${s.name}-${theme}.png`, { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 });
    });
  }
}
