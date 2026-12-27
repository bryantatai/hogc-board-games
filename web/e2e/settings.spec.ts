// Dashboard → Settings (ICs): who is crew, and the invite link a new crew member opens.
import { expect, test, type Page } from '@playwright/test';
import { main } from './screens.ts';

const INVITE = 'j_zik0zj-aaaaaaaaaaaaaaaaaaaa';
const settings = async (page: Page) => {
  await page.goto('?mock=1&as=ic');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible();
};

for (const width of [320, 360, 390])
  test(`the dashboard buttons fit at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto('?mock=1&as=ic');
    await page.getByRole('button', { name: /Crew dashboard/ }).click();
    const b = (await page.locator('.dhead-acts').boundingBox())!;
    const tiles = (await page.locator('.tiles').boundingBox())!;
    expect(b.x + b.width).toBeLessThanOrEqual(tiles.x + tiles.width + 1);
    const gear = (await page.getByRole('button', { name: 'Settings' }).boundingBox())!;
    expect(Math.min(gear.width, gear.height)).toBeGreaterThanOrEqual(36);
  });

test('crew who are not ICs have no Settings button', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.getByRole('button', { name: /Help/ })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
});

test('add someone who uses the app, then remove them: two taps each', async ({ page }) => {
  await settings(page);
  await page.getByLabel('Their name').fill('jun');
  await page.getByRole('button', { name: 'Add Jun Hao to crew' }).click();
  await page.getByRole('button', { name: 'Tap again: add Jun Hao to crew' }).click();
  await expect(page.getByRole('status')).toContainText('Jun Hao is crew now');
  await page.getByRole('button', { name: 'Remove Jun Hao from crew' }).click();
  await page.getByRole('button', { name: 'Tap again: remove Jun Hao from crew' }).click();
  await expect(page.getByRole('button', { name: /Jun Hao from crew/ })).toHaveCount(0);
});

test('make a link for someone new, send it, cancel it', async ({ page }) => {
  await settings(page);
  await page.getByLabel('Their name').fill('Sarah');
  await page.getByRole('button', { name: 'Make a link for Sarah' }).click();
  await expect(page.getByText(/^Works once, until \d+ \w{3}$/)).toBeVisible();
  await page.getByRole('button', { name: /Send on Telegram/ }).click();
  await expect.poll(() => page.evaluate(() => (window.__tgMockCalls ?? []).join(' '))).toMatch(/openTelegramLink:https:\/\/t\.me\/share\/url\?url=https%3A%2F%2Ft\.me%2F\S*startapp%3Dj_/);
  await page.getByRole('button', { name: 'Cancel link' }).click();
  await page.getByRole('button', { name: 'Tap again' }).click();
  await expect(page.getByRole('status')).toContainText('Link cancelled');
  await expect(page.getByRole('heading', { name: /Waiting to join/ })).toHaveCount(0);
});

test('Copy link copies it', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'clipboard permission is Chromium only');
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await settings(page);
  await page.getByLabel('Their name').fill('Sarah');
  await page.getByRole('button', { name: 'Make a link for Sarah' }).click();
  await page.getByRole('button', { name: 'Copy link' }).click();
  await expect(page.getByRole('button', { name: /Copied/ })).toBeVisible();
  expect(await page.evaluate(() => navigator.clipboard.readText())).toMatch(/^https:\/\/t\.me\/\S+startapp=j_[\w-]+$/);
});

test('someone who never used the app opens the link, joins, and gets the dashboard', async ({ page }) => {
  await page.goto(`?mock=1&fresh=1#tgWebAppStartParam=${INVITE}`);
  await expect(page.getByRole('heading', { name: 'Join the Helpdesk crew' })).toBeVisible();
  await expect(main(page)).toHaveText('Join');
  await main(page).click();
  await expect(page.getByRole('heading', { name: "You're crew now" })).toBeVisible();
  await main(page).click();
  await expect(page.locator('.tiles')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Settings' })).toHaveCount(0);
});

test('a link that was used or cancelled says so', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=j_zik0zj-bbbbbbbbbbbbbbbbbbbb');
  await main(page).click();
  await expect(page.getByRole('heading', { name: "This link doesn't work" })).toBeVisible();
  await expect(page.getByText(/already used, taken back or has expired/)).toBeVisible();
});

test('Back: Settings to the dashboard, and an invite to My games without joining', async ({ page }) => {
  await settings(page);
  await page.getByRole('button', { name: /Back/ }).first().click();
  await expect(page.locator('.tiles')).toBeVisible();
  await page.goto('about:blank');
  await page.goto(`?mock=1#tgWebAppStartParam=${INVITE}`);
  await expect(main(page)).toHaveText('Join');
  await page.getByRole('button', { name: /Back/ }).first().click();
  await expect(page.locator('.mycard').first()).toBeVisible();
  await expect(page.getByRole('button', { name: /Crew dashboard/ })).toHaveCount(0);
});
