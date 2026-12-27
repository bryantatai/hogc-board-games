// The main screens, opened in demo mode, shared by quality.spec.ts and layout.spec.ts.
import { expect, type Page } from '@playwright/test';
import { giveCamera, snap } from './fake-camera.ts';

export const FIXED_NOW = new Date('2026-12-02T03:00:00Z'); // Wed 2 Dec, 11:00 in Singapore
export const main = (page: Page) => page.locator('#tgm-main');

export type Screen = { name: string; open: (page: Page, theme: string) => Promise<void> };

/** Crew borrow a box that weighs 40 g too much, bring it back the same, and open the crew check it leads to. */
export async function openCheckAfterBorrow(page: Page, t = ''): Promise<void> {
  await page.goto(`?mock=1&as=crew&weigh=1&scale=far${t}&scan=https://bryantatai.github.io/hogc-board-games/c/CDN-B#tgWebAppStartParam=c_CDN-B`);
  await main(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toContainText('not the usual weight');
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await page.getByRole('dialog', { name: 'When will you bring it back?' }).getByRole('button', { name: /^Borrow/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.locator('.mycard').filter({ hasText: 'Codenames' }).getByRole('button', { name: 'Return' }).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await snap(page);
  await main(page).click();
  await expect(page.getByRole('heading', { name: 'Crew will check' })).toBeVisible();
  await main(page).click();
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.locator('.dcard.check').filter({ hasText: 'Codenames' })).toBeVisible();
}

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
    name: 'weigh-first',
    open: async (page, t) => {
      await page.goto(`?mock=1&weigh=1&scale=on${t}#tgWebAppStartParam=c_CDN-B`);
      await main(page).click();
      await expect(page.getByRole('heading', { name: 'Weigh it first' })).toBeVisible();
    },
  },
  {
    name: 'weigh-first-scale-off',
    open: async (page, t) => {
      await page.goto(`?mock=1&weigh=1&scale=off${t}#tgWebAppStartParam=c_CDN-B`);
      await main(page).click();
      await page.getByRole('button', { name: 'Weigh now' }).click();
      await expect(page.getByRole('button', { name: 'No scale here' })).toBeVisible();
    },
  },
  {
    name: 'weighed-bag',
    open: async (page, t) => {
      await page.goto(`?mock=1&weigh=1&scale=on${t}&scan=https://bryantatai.github.io/hogc-board-games/c/SPL-A#tgWebAppStartParam=c_CDN-B`);
      await page.getByRole('button', { name: /Add another game/ }).click();
      await page.getByRole('button', { name: 'Weigh now' }).click();
      await expect(page.getByRole('heading', { name: 'Splendor', exact: true })).toBeVisible();
      await expect(page.getByText('✅ Weighed')).toBeVisible();
    },
  },
  {
    name: 'crew-check-before',
    open: async (page, t) => {
      await openCheckAfterBorrow(page, t);
      await page.locator('.dcard.check').filter({ hasText: 'Codenames' }).scrollIntoViewIfNeeded();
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
    name: 'crew-skip-weighing',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=crew${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.locator('#d-out').getByRole('button', { name: /^Ticket to Ride.*, details$/ }).click();
      await page.getByRole('button', { name: 'Return for Jun Hao' }).click();
      await page.getByRole('button', { name: 'Crew: skip weighing' }).click();
      await expect(page.getByText('Count the pieces first')).toBeVisible();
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
    name: 'crew-settings',
    open: async (page, t) => {
      await page.goto(`?mock=1&as=ic${t}`);
      await page.getByRole('button', { name: /Crew dashboard/ }).click();
      await page.getByRole('button', { name: 'Settings' }).click();
      await page.getByLabel('Their name').fill('Sarah');
      await page.getByRole('button', { name: 'Make a link for Sarah' }).click();
      await expect(page.getByText('Works once, until')).toBeVisible();
      await page.getByLabel('Their name').fill('jun');
      await page.getByRole('button', { name: 'Add Jun Hao to crew' }).click();
    },
  },
  {
    name: 'crew-join',
    open: async (page, t) => {
      await page.goto(`?mock=1&fresh=1${t}#tgWebAppStartParam=j_zik0zj-aaaaaaaaaaaaaaaaaaaa`);
      await expect(page.getByRole('heading', { name: 'Join the Helpdesk crew' })).toBeVisible();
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
  await giveCamera(page);
  await page.clock.setFixedTime(FIXED_NOW);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (r) => r.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (r) => (r.request().resourceType() === 'image' ? r.abort() : r.continue()));
}
