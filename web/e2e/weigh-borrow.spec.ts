// Weighing before borrowing (Settings borrow_weigh, &weigh=1), against `vite` dev in mock mode with a pretend scale:
// &scale=on right · heavy 20 g too much · far 40 g · stuck the last box is never taken off · empty · off.
import { expect, test, type Page } from '@playwright/test';
import { giveCamera, snap } from './fake-camera.ts';
import { openCheckAfterBorrow } from './screens.ts';

const mainButton = (page: Page) => page.locator('#tgm-main');
const sheet = (page: Page) => page.getByRole('dialog', { name: 'When will you bring it back?' });
const SCAN = (code: string) => `&scan=https://bryantatai.github.io/hogc-board-games/c/${code}`;

test.beforeEach(async ({ page }) => {
  await giveCamera(page);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
  await page.route((url) => url.protocol === 'https:' && url.hostname !== 'telegram.org', (route) => (route.request().resourceType() === 'image' ? route.abort() : route.continue()));
});

async function noGramsShown(page: Page): Promise<void> {
  await expect(page.locator('body')).not.toContainText(/\d\s?g\b/);
}
async function type(page: Page, digits: string): Promise<void> {
  for (const d of digits) await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: d, exact: true }).click();
}

test('one game on the connected scale: weigh, pick a day, borrow; then return it', async ({ page }) => {
  await page.goto(`?mock=1&weigh=1&scale=on${SCAN('CDN-B')}#tgWebAppStartParam=c_CDN-B`);
  await page.locator('.borrow-top').click();
  await expect(page.getByRole('heading', { name: 'Weigh it first' })).toBeVisible();
  await expect(page.locator('.steps .step b')).toHaveText(['Put the game on the scale', 'Tap Weigh now']);
  await expect(mainButton(page)).toBeHidden(); // one clear action on the page
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(sheet(page)).toBeVisible();
  await noGramsShown(page);
  await sheet(page).getByRole('button', { name: /^Borrow/ }).click();
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  await page.locator('.mycard').filter({ hasText: 'Codenames' }).getByRole('button', { name: 'Return' }).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await snap(page);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
});

test('several games: each is weighed, the bag says so, and Borrow takes them all', async ({ page }) => {
  await page.goto(`?mock=1&weigh=1&scale=on${SCAN('SPL-A')}#tgWebAppStartParam=c_CDN-B`);
  await page.getByRole('button', { name: /Add another game/ }).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();

  // The scanner opened by itself and found the next box.
  await expect(page.getByRole('heading', { name: 'Splendor', exact: true })).toBeVisible();
  await expect(page.locator('.bag-item').filter({ hasText: 'Codenames' })).toContainText('Weighed');
  await expect(mainButton(page)).toHaveText('Borrow 2 games');
  await mainButton(page).click();
  await expect(page.locator('.steps .step b').first()).toHaveText('Take the last game off, then put this one on');
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await sheet(page).getByRole('button', { name: 'Borrow 2 games' }).click();
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.mycard')).toHaveCount(3);
});

test('a game taken out of the bag is weighed again next time', async ({ page }) => {
  await page.goto(`?mock=1&weigh=1&scale=on${SCAN('CDN-B')}#tgWebAppStartParam=c_CDN-B`);
  await page.getByRole('button', { name: /Add another game/ }).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.locator('.weighed')).toHaveText('✅ Weighed');
  await page.locator('#tgm-back').click();
  await page.getByRole('button', { name: 'Remove Codenames' }).click();
  await page.getByRole('button', { name: 'Scan a sticker' }).first().click();
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await expect(page.locator('.weighed')).toHaveCount(0);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Weigh it first' })).toBeVisible();
});

test('the last box is still on the scale: asks to swap them', async ({ page }) => {
  await page.goto(`?mock=1&weigh=1&scale=stuck${SCAN('SPL-A')}#tgWebAppStartParam=c_CDN-B`);
  await page.getByRole('button', { name: /Add another game/ }).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('heading', { name: 'Splendor', exact: true })).toBeVisible();
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toHaveText('Take the other game off, then put this one on.');
  await expect(page.getByRole('button', { name: 'Weigh now' })).toBeEnabled();
});

test('not the usual weight: count and weigh once more, then it can be borrowed', async ({ page }) => {
  await page.goto('?mock=1&weigh=1&scale=far#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toHaveText("That's not the usual weight. Count the pieces, then weigh it again.");
  await noGramsShown(page);
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(sheet(page)).toBeVisible();
});

test('empty scale: asks for the box', async ({ page }) => {
  await page.goto('?mock=1&weigh=1&scale=empty#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toHaveText('Put the game on the scale, then tap Weigh now.');
});

test('scale off: type it instead, or go on without a scale', async ({ page }) => {
  for (const way of ['type', 'none'] as const) {
    await page.goto(`?mock=1&weigh=1&scale=off&x=${way}#tgWebAppStartParam=c_CDN-B`);
    await mainButton(page).click();
    await expect(page.getByRole('button', { name: 'No scale here' })).toHaveCount(0); // only once the scale is really off
    await page.getByRole('button', { name: 'Weigh now' }).click();
    await expect(page.getByRole('alert')).toContainText("The scale isn't ready");
    if (way === 'type') {
      await page.getByRole('button', { name: 'Type the weight instead' }).click();
      await type(page, '5');
      await mainButton(page).click();
      await expect(page.getByRole('alert')).toContainText('not the usual weight');
    } else await page.getByRole('button', { name: 'No scale here' }).click();
    if (way === 'none') {
      await sheet(page).getByRole('button', { name: /^Borrow/ }).click();
      await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
    }
  }
});

test('kitchen scale: the number pad, Save weight, and Back at every step', async ({ page }) => {
  await page.goto('?mock=1&weigh=1#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await expect(page.locator('.steps .step b')).toHaveText(['Put the game on the scale', 'Type the weight in grams']);
  await page.getByRole('button', { name: "I've weighed the game" }).click();
  await expect(page.getByRole('heading', { name: 'Type the weight' })).toBeVisible();
  await expect(mainButton(page)).toHaveText('Save weight');
  await expect(mainButton(page)).toBeDisabled();
  await page.locator('#tgm-back').click();
  await expect(page.getByRole('heading', { name: 'Weigh it first' })).toBeVisible();
  await page.locator('#tgm-back').click();
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();

  await mainButton(page).click();
  for (let i = 0; i < 2; i++) {
    await page.getByRole('button', { name: "I've weighed the game" }).click();
    await type(page, '42');
    await mainButton(page).click();
  }
  await expect(sheet(page)).toBeVisible();
  // Changed their mind about the day: the weight is kept, so Borrow does not ask again.
  await sheet(page).page().keyboard.press('Escape');
  await expect(page.locator('.weighed')).toHaveText('✅ Weighed');
  await mainButton(page).click();
  await expect(sheet(page)).toBeVisible();
});

test('first time: weigh, then the welcome (its rules say both), then borrow', async ({ page }) => {
  await page.goto('?mock=1&as=new&weigh=1&scale=on#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('heading', { name: 'New player' })).toBeVisible();
  await page.getByRole('button', { name: 'rules' }).click();
  await expect(page.getByText('Weigh it when you borrow and return')).toBeVisible();
  await page.getByRole('button', { name: 'Close rules' }).last().click();
  await page.getByPlaceholder('Your CG, e.g. BE5').fill('BE5');
  await page.locator('label[for=agree]').click();
  await mainButton(page).click();
  await sheet(page).getByRole('button', { name: /^Borrow/ }).click();
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
});

test('someone else took it meanwhile: says so', async ({ page }) => {
  await page.goto('?mock=1&weigh=1&scale=on&race=CDN-B#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await sheet(page).getByRole('button', { name: /^Borrow/ }).click();
  await expect(page.getByRole('heading', { name: 'Just taken' })).toBeVisible();
});

test('crew lend: weigh it, or skip it', async ({ page }) => {
  for (const way of ['Weigh now', 'Crew: skip weighing']) {
    await page.goto(`?mock=1&as=crew&weigh=1&scale=on&x=${way.length}#tgWebAppStartParam=c_CDN-B`);
    await page.getByRole('button', { name: /Lend to someone/ }).click();
    await page.getByRole('button', { name: way }).click();
    await page.getByPlaceholder('Their name').fill('Guest');
    await page.getByPlaceholder('Their CG, e.g. BE5').fill('BE5');
    await mainButton(page).click();
    await expect(page.getByRole('heading', { name: 'Lent to Guest' })).toBeVisible();
  }
});

test('members and crew borrowing for themselves cannot skip while the scale is on', async ({ page }) => {
  for (const as of ['', '&as=crew']) {
    await page.goto(`?mock=1&weigh=1&scale=on${as}#tgWebAppStartParam=c_CDN-B`);
    await mainButton(page).click();
    await expect(page.getByRole('button', { name: 'Weigh now' })).toBeVisible();
    await expect(page.getByRole('button', { name: /skip|No scale/ })).toHaveCount(0);
  }
});

test('crew check: shows the before weight, and saves the new crew weight only when ticked', async ({ page }) => {
  await openCheckAfterBorrow(page);
  const card = page.locator('.dcard.check').filter({ hasText: 'Codenames' });
  await expect(card).toContainText('Before borrowing:');
  await expect(card).toContainText('Weighed the same before borrowing, so probably not this borrower.');
  const tick = card.getByRole('checkbox', { name: /as new crew weight/ });
  await expect(tick).not.toBeChecked();
  const grams = /Save (\d+) g/.exec((await card.locator('.new-weight').textContent())!)![1]!;
  await tick.check();
  await card.getByRole('button', { name: /All pieces here/ }).click();
  await expect(card).toHaveCount(0);
  await page.getByRole('tab', { name: /^Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('Codenames');
  await page.locator('.grow').first().click();
  await expect(page.locator('.cc[data-copy=CDN-B]').getByLabel('Weight (g)')).toHaveValue(grams);
});

test('crew: Out now marks a game that was off before borrowing', async ({ page }) => {
  await page.goto('?mock=1&as=crew&weigh=1&scale=far#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await page.getByRole('button', { name: 'Weigh now' }).click();
  await sheet(page).getByRole('button', { name: /^Borrow/ }).click();
  await page.getByRole('button', { name: 'Done' }).click();
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.locator('#d-out li').filter({ hasText: 'Codenames' })).toContainText('Off before borrowing');
  await expect(page.locator('#d-out').getByText('Off before borrowing')).toHaveCount(1);
});

test('no limit of three: a fourth and fifth game can be added', async ({ page }) => {
  const next = ['SPL-A', 'RMK-A', 'JNS-A', 'UNF-A'].map((c) => `https://bryantatai.github.io/hogc-board-games/c/${c}`).join(',');
  await page.goto(`?mock=1&scan=${next}#tgWebAppStartParam=c_CDN-B`);
  for (const n of [2, 3, 4, 5]) {
    await page.getByRole('button', { name: /Add another game/ }).click();
    await expect(mainButton(page)).toHaveText(`Borrow ${n} games`);
  }
  await mainButton(page).click();
  await sheet(page).getByRole('button', { name: 'Borrow 5 games' }).click();
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();
  await expect(page.locator('.mycard')).toHaveCount(6);
});

test('with the setting off, borrowing is exactly as before', async ({ page }) => {
  await page.goto('?mock=1&scale=on#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  await expect(sheet(page)).toBeVisible();
});

test('the next game opens at the top, however far down the last page was', async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 560 });
  await page.goto('?mock=1&weigh=1&scale=on&scan=https://bryantatai.github.io/hogc-board-games/c/SPL-A,https://bryantatai.github.io/hogc-board-games/c/AZL-A#tgWebAppStartParam=c_CDN-B');
  const main = page.locator('main.scroll');
  const down = async () => {
    await main.evaluate((el) => (el.scrollTop = 9999));
    await expect.poll(() => main.evaluate((el) => el.scrollTop)).toBeGreaterThan(20);
    await page.waitForTimeout(100); // the app has noted the place
  };
  for (const next of ['Splendor', 'Azul']) {
    await expect(page.getByRole('button', { name: /Add another game/ })).toBeVisible();
    await down();
    await page.getByRole('button', { name: /Add another game/ }).click();
    await expect(page.getByRole('button', { name: 'Weigh now' })).toBeVisible();
    expect(await main.evaluate((el) => el.scrollTop), 'weighing page').toBe(0);
    await page.getByRole('button', { name: 'Weigh now' }).click();
    await expect(page.getByRole('heading', { name: next, exact: true })).toBeVisible();
    await page.waitForTimeout(150);
    expect(await main.evaluate((el) => el.scrollTop), next).toBe(0);
  }
});
