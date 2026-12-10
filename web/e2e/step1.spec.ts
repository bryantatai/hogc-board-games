// Step ① walking skeleton on a 390×844 phone, against `vite` dev in mock mode (?mock=1).
// `npm run screens` also copies the screenshots to docs/04-technical/screens-step1/.
import { copyFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const SCREENS_DIR = 'docs/04-technical/screens-step1';
const ORIGIN = `http://localhost:${process.env.PW_PORT ?? 5174}`;

async function shot(page: Page, name: string, info: TestInfo): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  if (process.env.SAVE_SCREENS) {
    mkdirSync(SCREENS_DIR, { recursive: true });
    copyFileSync(path, `${SCREENS_DIR}/${name}.png`);
  }
}

const calls = (page: Page) => page.evaluate(() => window.__tgMockCalls ?? []);
const mainButton = (page: Page) => page.locator('#tgm-main');

let outside: string[];

test.beforeEach(async ({ page }) => {
  outside = [];
  // No real network: Telegram's script is stubbed (the mock stands in for Telegram) and anything else is recorded.
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // Publisher cover images may come from outside (CSP img-src https:); tests block them, so the generated cover shows.
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (route) => (route.request().resourceType() === 'image' ? route.abort() : route.continue()));
  page.on('request', (req) => {
    if (req.resourceType() === 'image') return;
    const url = req.url();
    if (!url.startsWith(ORIGIN) && !url.startsWith('https://telegram.org/js/telegram-web-app.js') && !url.startsWith('data:')) {
      outside.push(url);
    }
  });
});

test.afterEach(() => {
  expect(outside, 'requests to other sites').toEqual([]);
});

test('copy screen (light): a free copy from its sticker', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await expect(page.getByText('Available · 1 of 1')).toBeVisible();
  await expect(page.getByText('Shelf ?')).toBeVisible();
  await expect(page.getByRole('button', { name: /Tonight/ })).toHaveCount(0); // asked after Borrow
  await expect(page.getByRole('img', { name: 'Codenames box' })).toBeVisible();
  await expect(mainButton(page)).toHaveText('Borrow');
  await expect(mainButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  expect(await calls(page)).toEqual(
    expect.arrayContaining(['ready', 'expand', 'setBackgroundColor:secondary_bg_color', 'setHeaderColor:#111111', 'setBottomBarColor:secondary_bg_color']),
  );
  await shot(page, 'copy-light', info);
});

test('copy screen (dark): follows the Telegram theme, and switches live', async ({ page }, info) => {
  await page.goto('?mock=1&theme=dark#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'dark');
  expect(await page.evaluate(() => getComputedStyle(document.body).backgroundColor)).toBe('rgb(24, 24, 24)');
  await shot(page, 'copy-dark', info);
  await page.locator('#tgm-theme').click();
  await expect(page.locator('html')).toHaveAttribute('data-scheme', 'light');
});

test('a copy out with someone else shows their initials and offers Return it for them', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_TTR-A');
  await expect(page.getByRole('heading', { name: 'Ticket to Ride' })).toBeVisible();
  await expect(page.getByText('Out · with J.H.')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Return it for them');
  await shot(page, 'copy-out', info);
});

test('the code in the sticker is not case-sensitive', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_cdn-b');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
});

test('unknown sticker', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_ZZZ-9');
  await expect(page.getByRole('heading', { name: "We don't know this sticker" })).toBeVisible();
  await expect(page.getByText('Check the code on the box, or ask the Helpdesk.')).toBeVisible();
  await expect(page.getByText('Sticker ZZZ-9')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Scan another sticker');
  expect(await calls(page)).toContain('haptic:notify:warning');
  await shot(page, 'unknown', info);
});

test('outside Telegram: a link back into Telegram with the same start parameter', async ({ page }, info) => {
  await page.goto('?startapp=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Open in Telegram' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Open in Telegram' })).toHaveAttribute(
    'href',
    'https://t.me/hogc_boardgames_bot?startapp=c_CDN-B',
  );
  await expect(page.getByText('Sticker CDN-B')).toBeVisible();
  await shot(page, 'outside', info);
});

test('loading skeleton, then "Still loading…" after 3 s, then the copy', async ({ page }, info) => {
  await page.goto('?mock=1&delay=6000#tgWebAppStartParam=c_CDN-B');
  await expect(page.locator('[data-screen="loading"]')).toBeVisible();
  await expect(page.getByText('Still loading…')).toBeHidden();
  await expect(page.getByText('Still loading…')).toBeVisible({ timeout: 5000 });
  await shot(page, 'loading', info);
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible({ timeout: 8000 });
});

test('home: the in-app scanner opens a copy, and Back returns home', async ({ page }, info) => {
  await page.goto('?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/jns-b');
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
  await shot(page, 'home', info);
  await expect(page.locator('#tgm-bar')).toBeHidden();
  await page.getByRole('button', { name: 'Scan a sticker' }).click();
  await expect(page.getByRole('heading', { name: 'Jungle Speed' })).toBeVisible();
  await expect(page.getByText('Available · 3 of 3')).toBeVisible();
  expect(await calls(page)).toEqual(expect.arrayContaining(['showScanQrPopup:Scan the QR sticker on the box', 'haptic:impact:light']));
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test('an old Telegram (6.0) skips newer features but still works', async ({ page }) => {
  await page.goto('?mock=1&tgv=6.0#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  const made = await calls(page);
  expect(made).toEqual(expect.arrayContaining(['ready', 'expand']));
  expect(made.filter((c) => /^(setHeaderColor|setBackgroundColor|setBottomBarColor|haptic)/.test(c))).toEqual([]);
});

test('crew see a Crew badge (role from the Crew tab)', async ({ page }) => {
  await page.goto('?mock=1&as=crew#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByText('Crew', { exact: true })).toBeVisible();
});
