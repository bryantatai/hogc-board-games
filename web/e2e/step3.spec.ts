// Step ③ return on a 390×844 phone, against `vite` dev in mock mode (?mock=1).
// In the mock, Avalon (AVL-B) is out with the mock user and Ticket to Ride (TTR-A) is out with J.H.
// `npm run screens` also copies the screenshots to docs/04-technical/screens-step3/.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { giveCamera, snap } from './fake-camera.ts';

const SCREENS_DIR = 'docs/04-technical/screens-step3';
const ORIGIN = `http://localhost:${process.env.PW_PORT ?? 5174}`;

/** The FAKE sample weight (data/weights.sample.csv), as the mock API uses in tests. */
function sampleWeight(game: string): number {
  const line = readFileSync('data/weights.sample.csv', 'utf8')
    .split(/\r?\n/)
    .find((l) => l.startsWith(`${game},`))!;
  return Number(line.split(',').at(-1));
}

async function shot(page: Page, name: string, info: TestInfo): Promise<void> {
  await page.evaluate(() => document.fonts.ready);
  const path = info.outputPath(`${name}.png`);
  await page.screenshot({ path });
  if (process.env.SAVE_SCREENS) {
    mkdirSync(SCREENS_DIR, { recursive: true });
    copyFileSync(path, `${SCREENS_DIR}/${name}.png`);
  }
}

const mainButton = (page: Page) => page.locator('#tgm-main');

test.beforeEach(async ({ page }) => giveCamera(page));

async function typeGrams(page: Page, grams: number): Promise<void> {
  for (const d of String(grams)) await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: d, exact: true }).click();
}

let outside: string[];

test.beforeEach(async ({ page }) => {
  outside = [];
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  // Publisher cover images may come from outside (CSP img-src https:); tests block them, so the generated cover shows.
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (route) => (route.request().resourceType() === 'image' ? route.abort() : route.continue()));
  page.on('request', (req) => {
    if (req.resourceType() === 'image') return;
    const url = req.url();
    if (!url.startsWith(ORIGIN) && !url.startsWith('https://telegram.org/js/telegram-web-app.js') && !/^(data|blob):/.test(url)) {
      outside.push(url);
    }
  });
});

test.afterEach(() => {
  expect(outside, 'requests to other sites').toEqual([]);
});

test('my own copy opens Return; the right weight closes it', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
  await expect(page.getByText('Weigh the game at the returns shelf')).toBeVisible();
  await expect(page.getByText('Take a photo of the weight')).toBeVisible();
  await expect(page.getByText('Type the weight in grams')).toBeVisible();
  // The camera button only appears after the weighing step is confirmed.
  await expect(page.getByText('Take photo')).toHaveCount(0);
  await expect(page.getByRole('button', { name: "I've weighed the game" })).toBeVisible();
  // No gallery and no file picker on a return: the photo must be taken now.
  await expect(page.getByText('Choose from gallery')).toHaveCount(0);
  await expect(page.locator('input[type="file"]')).toHaveCount(0);
  await expect(page.locator('#tgm-bar')).toBeHidden();
  await shot(page, 'return', info);

  await snap(page);
  await expect(page.getByRole('heading', { name: 'Can you read it?' })).toBeVisible();
  await expect(page.getByRole('img', { name: 'Your scale photo' })).toBeVisible();
  await expect(mainButton(page)).toHaveText('Use photo');
  await shot(page, 'photo', info);
  const size = await page.getByRole('img', { name: 'Your scale photo' }).evaluate((img) => (img as HTMLImageElement).src.length * 0.75);
  expect(size).toBeLessThan(400_000);

  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Type the number' })).toBeVisible();
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true');
  await typeGrams(page, sampleWeight('Avalon') + 3);
  await expect(mainButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  await shot(page, 'weight', info);
  await mainButton(page).click();

  await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
  await expect(page.getByText('Put it back on shelf')).toBeVisible();
  await shot(page, 'returned', info);
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test('the number pad: no leading zero, five digits at most, delete works', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await snap(page);
  await mainButton(page).click();
  const pad = page.getByRole('group', { name: 'Number pad' });
  const display = page.locator('.wdisp .d');
  await pad.getByRole('button', { name: '0', exact: true }).click();
  await expect(display).toHaveText('0');
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true');
  await typeGrams(page, 123456);
  await expect(display).toHaveText('12345');
  await pad.getByRole('button', { name: 'Delete' }).click();
  await expect(display).toHaveText('1234');
  await page.keyboard.press('Backspace');
  await page.keyboard.press('9');
  await expect(display).toHaveText('1239');
});

test('off twice: "Weight looks off", then "Crew will check"', async ({ page }, info) => {
  const off = sampleWeight('Avalon') + 80;
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await snap(page);
  await mainButton(page).click();
  await typeGrams(page, off);
  await mainButton(page).click();

  await expect(page.getByRole('heading', { name: 'Weight looks off' })).toBeVisible();
  await expect(page.getByText('Count the pieces')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Snap & type again · 1 try left');
  await shot(page, 'retry', info);

  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
  await snap(page);
  await mainButton(page).click();
  await typeGrams(page, off);
  await mainButton(page).click();

  await expect(page.getByRole('heading', { name: 'Crew will check' })).toBeVisible();
  await expect(page.getByText('Leave it at the Helpdesk')).toBeVisible();
  await shot(page, 'crew', info);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test('return it for someone else', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_TTR-A');
  await expect(page.getByText('Out · with J.H.')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Return it for them');
  await shot(page, 'someone', info);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Return for them' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Ticket to Ride' })).toBeVisible();
  await mainButton(page).click();
  await snap(page);
  await mainButton(page).click();
  await typeGrams(page, sampleWeight('Ticket to Ride'));
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
});

test('Back steps through the return: weight → photo → steps', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await snap(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Type the number' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Can you read it?' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
});

test('crew dashboard: today, checks, overdue, games and members', async ({ page }, info) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible();
  await expect(page.getByText('Overdue · 2 days')).toBeVisible();
  await expect(page.getByText('Wei Ling · YA 12', { exact: false })).toBeVisible();
  await expect(page.getByText(/Expected: \d+ g ± 10/)).toBeVisible();
  await shot(page, 'dashboard', info);
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('splen');
  await expect(page.locator('.glist').getByRole('button', { name: /Splendor/ })).toBeVisible();
  await expect(page.locator('.glist > li')).toHaveCount(1);
  await page.getByRole('tab', { name: /Members/ }).click();
  await expect(page.getByRole('rowheader', { name: /Jun Hao/ })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test('members have no dashboard button', async ({ page }) => {
  await page.goto('?mock=1');
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
  await expect(page.getByRole('button', { name: /Crew dashboard/ })).toHaveCount(0);
});

