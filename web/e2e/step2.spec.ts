// Step ② borrow on a 390×844 phone, against `vite` dev in mock mode (?mock=1).
// `npm run screens` also copies the screenshots to docs/04-technical/screens-step2/.
import { copyFileSync, mkdirSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';

const SCREENS_DIR = 'docs/04-technical/screens-step2';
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

/** Borrow, then confirm the return-day popup (Tonight is already chosen). */
const borrowTap = async (page: Page) => {
  await mainButton(page).click();
  await page.getByRole('dialog', { name: 'When will you bring it back?' }).getByRole('button', { name: /^Borrow/ }).click();
};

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
    if (!url.startsWith(ORIGIN) && !url.startsWith('https://telegram.org/js/telegram-web-app.js') && !url.startsWith('data:')) {
      outside.push(url);
    }
  });
});

test.afterEach(() => {
  expect(outside, 'requests to other sites').toEqual([]);
});

test('a returning member borrows in one tap', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await borrowTap(page);
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await expect(page.getByText('End of day')).toBeVisible();
  await expect(page.getByText('Reminder on Telegram')).toBeVisible();
  await expect(page.locator('#tgm-bar')).toBeHidden();
  const made = await calls(page);
  expect(made).toContain('haptic:notify:success');
  expect(made).not.toContain('requestWriteAccess');
  await shot(page, 'borrowed', info);

  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test('after borrowing, scanning that copy again opens Return', async ({ page }) => {
  await page.goto('?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/CDN-B#tgWebAppStartParam=c_CDN-B');
  await borrowTap(page);
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: 'Scan a sticker' }).click();
  await expect(page.getByRole('heading', { name: 'Return' })).toBeVisible();
  await expect(page.locator('#tgm-bar')).toBeHidden();
});

test('first time: welcome, CG, rules, agree, then borrow and allow reminders', async ({ page }, info) => {
  await page.goto('?mock=1&as=new&pm=0#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await mainButton(page).click();

  await expect(page.getByRole('heading', { name: 'New player' })).toBeVisible();
  await expect(page.getByText('Jia Hui')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Borrow');
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true');
  await shot(page, 'welcome', info);

  await page.getByRole('button', { name: 'rules' }).click();
  const sheet = page.getByRole('dialog', { name: 'rules' });
  await expect(sheet).toBeVisible();
  await expect(sheet.getByText('Back by end of day')).toBeVisible();
  await expect(sheet.getByText('We keep only your name and CG')).toBeVisible();
  await shot(page, 'welcome-rules', info);
  await page.keyboard.press('Escape');
  await expect(sheet).toBeHidden();

  await page.getByText('I agree to the').click();
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true'); // CG still empty
  await page.getByPlaceholder('Your CG, e.g. BE5').fill('be5');
  await expect(mainButton(page)).not.toHaveAttribute('aria-disabled', 'true');
  await borrowTap(page);

  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  // One line says why first; Telegram's pop-up opens a moment later.
  await expect(page.getByText('Telegram will ask to message you. Tap Allow to get a reminder to return your game.')).toBeVisible();
  expect(await calls(page)).not.toContain('requestWriteAccess');
  await expect.poll(() => calls(page)).toContain('requestWriteAccess');
  await expect(page.getByText(/Telegram will ask to message you/)).toBeHidden();
  await expect(page.getByText('Reminder on Telegram')).toBeVisible();
});

test('first time, reminders declined: no reminder chip', async ({ page }) => {
  await page.goto('?mock=1&as=new&pm=0&wa=deny#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByPlaceholder('Your CG, e.g. BE5').fill('BE5');
  await page.getByText('I agree to the').click();
  await borrowTap(page);
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await expect.poll(() => calls(page)).toContain('requestWriteAccess');
  await expect(page.getByText('Reminder on Telegram')).toBeHidden();
  // Declined: the button stays, to ask again later.
  await expect(page.getByRole('button', { name: 'Remind me on Telegram to return it' })).toBeVisible();
});

test('Back on the welcome returns to the copy', async ({ page }) => {
  await page.goto('?mock=1&as=new#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'New player' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
});

test('someone else takes it first: "Just taken"', async ({ page }, info) => {
  await page.goto('?mock=1&race=CDN-B#tgWebAppStartParam=c_CDN-B');
  await borrowTap(page);
  await expect(page.getByRole('heading', { name: 'Just taken' })).toBeVisible();
  await expect(page.getByText('Someone borrowed it first. Try another copy.')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Scan another sticker');
  expect(await calls(page)).toContain('haptic:notify:warning');
  await shot(page, 'taken', info);
});

test('a slow save shows progress, then "Still saving…"', async ({ page }, info) => {
  await page.goto('?mock=1&delay=4500#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible({ timeout: 10000 });
  await borrowTap(page);
  await expect(page.locator('#tgm-main.busy')).toBeVisible();
  await expect(mainButton(page)).toHaveText('Still saving…', { timeout: 5000 });
  await shot(page, 'saving', info);
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible({ timeout: 8000 });
});

test('a copy opened from a sticker has Back, which goes home', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
  await expect(page.getByRole('button', { name: '‹ Back' })).toBeHidden();
});

test("borrow two games in one go, back on a chosen day", async ({ page }, info) => {
  await page.goto("?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/SPL-A#tgWebAppStartParam=c_CDN-B");
  await expect(page.getByRole("heading", { name: "Codenames", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Tonight/ })).toHaveCount(0); // the day is asked after Borrow
  await page.getByRole("button", { name: /Add another game/ }).click();
  await expect(page.getByRole("heading", { name: "Splendor" })).toBeVisible();
  await expect(page.getByRole("region", { name: "In your bag · 1" })).toContainText("Codenames");
  await expect(mainButton(page)).toHaveText("Borrow 2 games");
  // (the day is picked in the popup after Borrow)
  await shot(page, "bag", info);
  await mainButton(page).click();
  const sheet = page.getByRole("dialog", { name: "When will you bring it back?" });
  await expect(sheet.getByRole("button", { name: /Tonight/ })).toHaveAttribute("aria-pressed", "true");
  await sheet.getByRole("button", { name: /^Tomorrow/ }).click();
  await expect(sheet.getByRole("button", { name: "Borrow 2 games" })).toBeVisible();
  await shot(page, "due-popup", info);
  await sheet.getByRole("button", { name: /^Borrow/ }).click();
  await expect(page.getByRole("heading", { name: "Have fun!" })).toBeVisible();
  await expect(page.locator('.due-big')).toHaveText(/Due [A-Z][a-z]{2} \d+ [A-Z][a-z]{2}/);
  await expect(page.getByText("Also: Splendor")).toBeVisible();
  await page.getByRole("button", { name: "Done" }).click();
  await expect(page.locator(".mycard")).toHaveCount(3);
  await expect(page.locator('.mycard .st-warn', { hasText: /Due [A-Z][a-z]{2} \d+/ })).toHaveCount(2);
});

test("a bag game taken meanwhile is reported; the others are borrowed", async ({ page }) => {
  await page.goto("?mock=1&race=CDN-B&scan=https://bryantatai.github.io/hogc-board-games/c/SPL-A#tgWebAppStartParam=c_CDN-B");
  await page.getByRole("button", { name: /Add another game/ }).click();
  await expect(mainButton(page)).toHaveText("Borrow 2 games");
  await borrowTap(page);
  await expect(page.getByRole("heading", { name: "Have fun!" })).toBeVisible();
  await expect(page.getByText(/Not borrowed: Codenames/)).toBeVisible();
});

test("remove a game from the bag", async ({ page }) => {
  await page.goto("?mock=1&scan=https://bryantatai.github.io/hogc-board-games/c/SPL-A#tgWebAppStartParam=c_CDN-B");
  await page.getByRole("button", { name: /Add another game/ }).click();
  await page.getByRole("button", { name: "Remove Codenames" }).click();
  await expect(mainButton(page)).toHaveText("Borrow");
});

test('reminders declined: the chip offers to turn them on', async ({ page }) => {
  await page.goto('?mock=1&as=new&pm=0&wa=deny#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByPlaceholder('Your CG, e.g. BE5').fill('BE5');
  await page.getByText('I agree to the').click();
  await borrowTap(page);
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Remind me on Telegram to return it' })).toBeVisible();
});
