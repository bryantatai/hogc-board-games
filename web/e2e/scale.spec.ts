// Returns with the connected scale (Settings scale_returns), against `vite` dev in mock mode with a pretend scale:
// &scale=on the box weighs what it should · heavy 20 g too much · empty nothing on the plate · off not reporting.
// Avalon (AVL-B) is out with the mock user. The member never sees a number.
import { mkdirSync, copyFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { giveCamera, snap } from './fake-camera.ts';

const SCREENS_DIR = 'docs/04-technical/screens-scale';
const mainButton = (page: Page) => page.locator('#tgm-main');

async function shot(page: Page, name: string, info: TestInfo): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  if (process.env.SAVE_SCREENS) {
    mkdirSync(SCREENS_DIR, { recursive: true });
    copyFileSync(path, `${SCREENS_DIR}/${name}.png`);
  }
}

test.beforeEach(async ({ page }) => {
  await giveCamera(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (route) => (route.request().resourceType() === 'image' ? route.abort() : route.continue()));
});

/** No digits followed by "g" anywhere on screen: members never see a weight. */
async function noGramsShown(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\d\s?g\b/);
}

test('scale on: Weigh now, photo, Thanks; no number pad and no number', async ({ page }, info) => {
  await page.goto('?mock=1&scale=on#tgWebAppStartParam=c_AVL-B');
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
  await expect(page.locator('.steps .step b')).toHaveText(['Put the game on the scale', 'Tap Weigh now', 'Take a photo of it on the scale']);
  await shot(page, 'scale-return', info);
  await page.getByRole('button', { name: 'Weigh now' }).click();

  await snap(page);
  await expect(page.getByRole('heading', { name: 'Is the game in the photo?' })).toBeVisible();
  await expect(page.getByRole('group', { name: 'Number pad' })).toHaveCount(0);
  await noGramsShown(page);
  await shot(page, 'scale-photo', info);
  await mainButton(page).click();

  await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
  await noGramsShown(page);
});

test('scale heavy: weight looks off, weigh again, then crew', async ({ page }) => {
  await page.goto('?mock=1&scale=heavy#tgWebAppStartParam=c_AVL-B');
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await snap(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Weight looks off' })).toBeVisible();
  await noGramsShown(page);
  await expect(mainButton(page)).toHaveText('Weigh again · 1 try left');
  await mainButton(page).click();

  await page.getByRole('button', { name: 'Weigh now' }).click();
  await snap(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Crew will check' })).toBeVisible();
});

test('scale empty: asks to put the box on the scale', async ({ page }, info) => {
  await page.goto('?mock=1&scale=empty#tgWebAppStartParam=c_AVL-B');
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toHaveText('Put the game on the scale, then tap Weigh now.');
  await expect(page.getByRole('button', { name: 'Weigh now' })).toBeEnabled();
  await shot(page, 'scale-empty', info);
});

test('scale off: says crew will check, and the return goes to crew', async ({ page }) => {
  await page.goto('?mock=1&scale=off#tgWebAppStartParam=c_AVL-B');
  await page.getByRole('button', { name: 'Weigh now' }).click();
  // The camera opens over the photo step, which says the scale is off.
  await expect(page.getByText("The scale isn't ready. Crew will check your photo.")).toBeAttached();
  await snap(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Crew will check' })).toBeVisible();
});

test('crew dashboard: the scale card, and Zero the scale takes two taps', async ({ page }, info) => {
  await page.goto('?mock=1&as=crew&scale=on');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const card = page.getByRole('region', { name: 'Scale' });
  await expect(card).toContainText('0 g');
  await expect(card).toContainText('Empty');
  await shot(page, 'scale-card', info);
  await card.getByRole('button', { name: 'Zero', exact: true }).click();
  await card.getByRole('button', { name: 'Empty? Tap again' }).click();
  await expect(card.getByRole('button', { name: 'Zeroing…' })).toBeDisabled();
  await expect(card.getByRole('status')).toHaveText('Zeroed ✓', { timeout: 10_000 });
});

test('crew dashboard: the Borrowed today tile opens Recent filtered to today\'s borrows', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const tile = page.locator('.tiles').getByRole('button', { name: /Borrowed today/ });
  await tile.click();
  await expect(tile).toHaveAttribute('aria-pressed', 'true');
  const pills = page.getByRole('group', { name: 'Show' });
  await expect(pills.getByRole('button', { name: /Borrowed/ })).toHaveAttribute('aria-pressed', 'true');
  const feed = page.locator('#d-recent .feed li');
  await expect(feed.first()).toContainText('borrowed');
  for (const t of await feed.allTextContents()) expect(t).toContain('borrowed');
  await pills.getByRole('button', { name: /Returned/ }).click();
  for (const t of await feed.allTextContents()) expect(t).not.toMatch(/ borrowed /);
  // Today shows only today; earlier days on request.
  await pills.getByRole('button', { name: 'Today' }).click();
  await expect(pills.getByRole('button', { name: 'Today' })).toHaveAttribute('aria-pressed', 'true');
  const before = await feed.count();
  await page.getByRole('button', { name: 'Show earlier days' }).click();
  expect(await feed.count()).toBeGreaterThan(before);
});

test('crew dashboard without a scale shows no scale card', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await page.waitForTimeout(800);
  await expect(page.getByRole('region', { name: 'Scale' })).toHaveCount(0);
});

test('without the scale setting, returns still use the number pad', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await expect(page.getByRole('button', { name: "I've weighed the game" })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Weigh now' })).toHaveCount(0);
});

test('crew dashboard: tapping a tile scrolls the list, never the whole page', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.locator('.tiles').getByRole('button', { name: /Overdue/ }).click();
  await expect.poll(() => page.locator('main.scroll').evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
  expect(await page.evaluate(() => [window.scrollY, document.documentElement.scrollHeight - window.innerHeight])).toEqual([0, 0]);
});
