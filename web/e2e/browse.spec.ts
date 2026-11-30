// My games (home), Find and Where is it, with the bottom tab bar. Mock: Avalon (AVL-B) is out with the mock user.
// `npm run screens` also copies the screenshots to docs/04-technical/screens-browse/.
import { copyFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const SCREENS_DIR = 'docs/04-technical/screens-browse';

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

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
});

test('My games lists my loan; Return asks to scan that sticker', async ({ page }, info) => {
  await page.goto('?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/AVL-B');
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
  const card = page.locator('.mycard');
  await expect(card.locator('b', { hasText: 'Avalon' })).toBeVisible();
  await expect(card.getByText('End of day')).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Library' }).getByText('1')).toBeVisible();
  await shot(page, 'home', info);
  await card.getByRole('button', { name: 'Return' }).click();
  expect(await calls(page)).toContain('showScanQrPopup:Scan the sticker on Avalon');
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
});

test('a first-timer with nothing borrowed sees "Scan a sticker to borrow"', async ({ page }) => {
  await page.goto('?mock=1&as=new');
  await expect(page.getByRole('heading', { name: 'Scan a sticker to borrow' })).toBeVisible();
  await expect(page.locator('.mycard')).toHaveCount(0);
});

test('Find: moods, a mood, search, and Where is it', async ({ page }, info) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search games' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^\d+ Brainy$/ })).toBeVisible();
  await expect(page.getByText('🎲 68 games')).toBeVisible();
  await shot(page, 'find', info);

  await page.getByRole('button', { name: /^\d+ Brainy$/ }).click();
  await expect(page.getByRole('heading', { name: /Brainy/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Codenames/ })).toHaveCount(0);
  await shot(page, 'results', info);
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('button', { name: /^\d+ Party$/ })).toBeVisible();

  await page.getByRole('searchbox', { name: 'Search games' }).fill('splen');
  await expect(page.getByText('🎲 1 found')).toBeVisible();
  await page.getByRole('button', { name: /^Splendor/ }).click();
  await expect(page.getByRole('heading', { name: 'Splendor' })).toBeVisible();
  await expect(page.getByLabel('Where it is')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Scan it to borrow');
  await shot(page, 'spot', info);
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search games' })).toBeVisible();
});

test('a game that is out shows Out in Find', async ({ page }) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('ticket');
  await expect(page.getByRole('button', { name: 'Ticket to Ride, Out' })).toBeVisible();
});

test('Return from My games: the wrong sticker says so, with Scan again', async ({ page }, info) => {
  await page.goto('?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/JNS-A');
  await page.locator('.mycard').getByRole('button', { name: 'Return' }).click();
  await expect(page.getByRole('heading', { name: 'Wrong sticker' })).toBeVisible();
  await expect(page.getByText(/That's Jungle Speed \(JNS-A\)\. Scan the sticker on Avalon \(AVL-B\)\./)).toBeVisible();
  await expect(mainButton(page)).toHaveText('Scan again');
  await shot(page, 'wrong-sticker', info);
});

test('scanning a QR that is not ours says so, with Scan again', async ({ page }) => {
  await page.goto('?mock=1&scan=https://example.com/hello');
  await page.getByRole('button', { name: 'Scan a sticker' }).click();
  await expect(page.getByRole('heading', { name: 'Not our sticker' })).toBeVisible();
  await expect(mainButton(page)).toHaveText('Scan again');
});

test('My games shows the copy code next to the title', async ({ page }) => {
  await page.goto('?mock=1');
  await expect(page.locator('.mycard b')).toHaveText('Avalon AVL-B');
});

test('crew: view photos, then All good clears the check', async ({ page }, info) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const check = page.locator('.dcard.check');
  await check.getByRole('button', { name: /View photos/ }).click();
  await expect(check.getByText('Try 1 · Typed 901 g')).toBeVisible();
  await check.getByRole('button', { name: /Pieces missing/ }).click();
  await expect(check.getByRole('button', { name: /Tap again to mark Missing/ })).toBeVisible();
  await shot(page, 'crew-check', info);
  await check.getByRole('button', { name: /All good/ }).click();
  await expect(check.getByText('Back on the shelf')).toBeVisible();
  await expect(page.getByText('Nothing to check.')).toBeVisible();
});

test('crew: the Overdue tile filters the list; On shelf opens Games', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('button', { name: /Overdue/ }).first().click();
  await expect(page.getByRole('heading', { name: /^Overdue 1/ })).toBeVisible();
  await expect(page.locator('#d-out .dcard')).toHaveCount(1);
  await page.getByRole('button', { name: 'Show all' }).click();
  await expect(page.locator('#d-out .dcard')).toHaveCount(3);
  await page.getByRole('button', { name: /On shelf/ }).click();
  await expect(page.getByRole('tab', { name: /Games/ })).toHaveAttribute('aria-selected', 'true');
});
