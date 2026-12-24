// The main screens, opened in demo mode, shared by quality.spec.ts and layout.spec.ts.
import { expect, type Page } from '@playwright/test';

export const FIXED_NOW = new Date('2026-12-02T03:00:00Z'); // Wed 2 Dec, 11:00 in Singapore
export const main = (page: Page) => page.locator('#tgm-main');

export type Screen = { name: string; open: (page: Page, theme: string) => Promise<void> };

export const SCREENS: Screen[] = [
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
    name: 'crew-history',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.getByRole('button', { name: 'See all' }).click();
      await expect(page.getByText('Page 1 of 3')).toBeVisible();
    },
  },
  {
    name: 'crew-help',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.getByRole('button', { name: /Help/ }).click();
      await expect(page.getByRole('heading', { name: 'Help' })).toBeVisible();
    },
  },
  {
    name: 'crew-questions',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.getByRole('button', { name: /Help/ }).click();
      await page.getByRole('tab', { name: 'Questions' }).click();
      await page.getByText('The box is here but the app says Out').click();
    },
  },
  {
    name: 'crew-guide',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.getByRole('button', { name: /Help/ }).click();
      await page.getByRole('button', { name: /Set up the scale/ }).click();
      await expect.poll(() => page.locator('.gs-pic').first().evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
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

/** Fixed clock, reduced motion, Telegram script stubbed, outside images blocked (same picture every run). */
export async function steady(page: Page): Promise<void> {
  await page.clock.setFixedTime(FIXED_NOW);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (r) => (r.request().resourceType() === 'image' ? r.abort() : r.continue()));
}
