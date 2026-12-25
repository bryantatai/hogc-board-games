// My games (home), Find and Where is it, with the bottom tab bar. Mock: Avalon (AVL-B) is out with the mock user.
// `npm run screens` also copies the screenshots to docs/04-technical/screens-browse/.
import { copyFileSync, mkdirSync, readFileSync } from 'node:fs';
import { expect, test, type Page, type TestInfo } from '@playwright/test';
import { giveCamera, returnWith } from './fake-camera.ts';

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

/** Borrow, then confirm the return-day popup (Tonight is already chosen). */
const borrowTap = async (page: Page) => {
  await mainButton(page).click();
  await page.getByRole('dialog', { name: 'When will you bring it back?' }).getByRole('button', { name: /^Borrow/ }).click();
};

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
  await expect(page.getByText('🎲 79 games')).toBeVisible();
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
  await expect(page.getByRole('navigation', { name: 'Library' })).toHaveCount(0);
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
  await expect(check.getByRole('button', { name: /Tap again: pieces missing/ })).toBeVisible();
  await shot(page, 'crew-check', info);
  await check.getByRole('button', { name: /All pieces here/ }).click();
  await expect(check.getByText('All pieces here · back on the shelf')).toBeVisible();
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

test('journey: return with the wrong weight twice, crew clears it, the game can be borrowed again', async ({ page }, info) => {
  // The mock crew member also has Avalon (AVL-B) out, so one person plays both parts.
  const avalon = Number(readFileSync('data/weights.sample.csv', 'utf8').split(/\r?\n/).find((l) => l.startsWith('Avalon,'))!.split(',').at(-1));
  // A return photo comes from the in-app camera only.
  await giveCamera(page);
  const typeAndSubmit = (g: number) => returnWith(page, g);

  await page.goto('?mock=1&as=crew&scan=https://bryantatai.github.io/hogc-board-games/c/AVL-B');
  await page.locator('.mycard').getByRole('button', { name: 'Return' }).click();
  await typeAndSubmit(avalon + 90);
  await expect(page.getByRole('heading', { name: 'Weight looks off' })).toBeVisible();
  await mainButton(page).click();
  await typeAndSubmit(avalon + 91);
  await expect(page.getByRole('heading', { name: 'Crew will check' })).toBeVisible();
  await mainButton(page).click(); // Done

  // My games keeps Avalon as "Crew checking" (no Return button); Find shows it as Out (waiting for crew).
  const waiting = page.locator('.mycard', { hasText: 'Avalon' });
  await expect(waiting.getByText('Crew checking')).toBeVisible();
  await expect(waiting.getByRole('button', { name: 'Return' })).toHaveCount(0);
  await shot(page, 'journey-crew-checking', info);
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('avalon');
  await expect(page.getByRole('button', { name: 'Avalon, Out' })).toBeVisible();

  // Crew dashboard: Avalon is a crew check with both typed numbers; All good clears it.
  await page.getByRole('button', { name: 'My games' }).click();
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const check = page.locator('.dcard.check', { hasText: 'Avalon' });
  await expect(check.getByText(`Typed: ${avalon + 90} g, ${avalon + 91} g`)).toBeVisible();
  await check.getByRole('button', { name: /View photos/ }).click();
  await expect(check.getByRole('img', { name: `Try 2: ${avalon + 91} g` })).toBeVisible();
  await shot(page, 'journey-crew-check', info);
  await check.getByRole('button', { name: /All pieces here/ }).click();
  await expect(check.getByText('All pieces here · back on the shelf')).toBeVisible();
  await expect(page.locator('.dcard.check', { hasText: 'Avalon' })).toHaveCount(0);

  // Back as a member: the "Crew checking" card is gone; Avalon is available and can be borrowed again.
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.locator('.mycard', { hasText: 'Crew checking' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Scan a sticker' }).click();
  await expect(page.getByText('Available · 1 of 1')).toBeVisible();
  await borrowTap(page);
  await expect(page.getByRole('heading', { name: 'Have fun!' })).toBeVisible();
});

test('crew: photos and All good show loading states while waiting', async ({ page }) => {
  await page.goto('?mock=1&as=crew&delay=1500');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const check = page.locator('.dcard.check');
  await check.getByRole('button', { name: /View photos/ }).click({ timeout: 10000 });
  await expect(check.getByRole('button', { name: /Loading photos/ })).toBeVisible();
  await expect(check.getByRole('status', { name: 'Loading photo' }).first()).toBeVisible();
  await expect(check.getByRole('button', { name: /Hide photos/ })).toBeVisible({ timeout: 5000 });
  await check.getByRole('button', { name: /All pieces here/ }).click();
  await expect(check.getByRole('button', { name: /Saving/ })).toBeVisible();
  await expect(check.getByRole('button', { name: /Pieces missing/ })).toBeDisabled();
  await expect(check.getByText('All pieces here · back on the shelf')).toBeVisible({ timeout: 5000 });
  await page.getByRole('button', { name: /Refresh/ }).click();
  await expect(page.getByRole('button', { name: /Refreshing/ })).toBeVisible();
});

test('videos: See it in action on a copy, How to play on My games; both open with Telegram', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('button', { name: 'How to play' })).toBeVisible();
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }));
  await page.getByRole('button', { name: 'See it in action' }).click();
  const player = page.locator('.clip iframe');
  await expect(player).toHaveAttribute('src', /^https:\/\/www\.youtube-nocookie\.com\/embed\/[\w-]{11}\?start=\d+(&end=\d+)?&autoplay=1&mute=1/);
  expect((await calls(page)).some((c) => c.startsWith('openLink:'))).toBe(false); // stays in the app
  await page.getByRole('button', { name: 'Not playing? Open in YouTube' }).click();
  expect((await calls(page)).some((c) => c.startsWith('openLink:https://www.youtube.com/'))).toBe(true);
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.locator('.mycard').getByRole('button', { name: 'How to play' })).toBeVisible();
});

test('crew: Found it brings a Missing copy back; video ticks save', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('splen');
  const row = page.locator('.glist').getByRole('button', { name: /Splendor/ });
  await expect(row.getByText('1 missing')).toBeVisible();
  await expect(row.getByRole('checkbox')).toHaveCount(0); // the list only reads; changes happen on the game's page
  await row.click();
  await expect(page.locator('[data-screen=dash-game]').getByRole('heading', { name: 'Splendor' })).toBeVisible();
  const missing = page.locator('.cc[data-copy=SPL-B]');
  await expect(missing.locator('.st')).toContainText('Missing');
  await missing.getByRole('button', { name: 'Found it, back on shelf' }).click();
  await expect(missing.getByText('On shelf')).toBeVisible();
  const hookOk = page.getByRole('checkbox', { name: 'Hook: Watched and OK' });
  await expect(hookOk).not.toBeChecked();
  await hookOk.check();
  await expect(hookOk).toBeChecked();
  // Back returns to the list with the search kept and the chip gone.
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('searchbox', { name: 'Search games' })).toHaveValue('splen');
  await expect(page.locator('.glist').getByRole('button', { name: /Splendor/ })).toBeVisible();
  await expect(page.getByText('1 missing')).toHaveCount(0);
});

test('crew: open a game, set a shelf and take a copy out of use', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('jungle');
  await page.getByRole('button', { name: /Jungle Speed/ }).click();
  await expect(page.locator('.cc')).toHaveCount(3);
  const first = page.locator('.cc').first();
  await first.getByLabel('Shelf').fill('b3');
  await first.getByRole('button', { name: 'Save' }).click();
  await expect(first.getByText('Saved')).toBeVisible();
  await expect(first.getByLabel('Shelf')).toHaveValue('B3');
  // Taking a box out of use asks why first, and won't save without a reason.
  await first.getByRole('button', { name: 'Take out of use' }).click();
  await expect(first.getByRole('button', { name: 'Take out of use' })).toBeDisabled();
  await first.getByRole('button', { name: 'Box damaged' }).click();
  await first.getByRole('button', { name: 'Take out of use' }).click();
  await expect(first.getByText('Not in use')).toBeVisible();
  await expect(first.getByText('Box damaged')).toBeVisible();
  await first.getByRole('button', { name: 'Back in use' }).click();
  await expect(first.getByText('On shelf')).toBeVisible();
});

test('crew: shelf and weight typed together save with one tap', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('jungle');
  await page.getByRole('button', { name: /Jungle Speed/ }).click();
  const first = page.locator('.cc').first();
  await expect(first.getByRole('button', { name: 'Save' })).toBeDisabled();
  await first.getByLabel('Shelf').fill('c2');
  await first.getByLabel('Weight (g)').fill('777');
  await first.getByRole('button', { name: 'Save' }).click();
  await expect(first.getByText('Saved')).toBeVisible();
  await expect(first.getByLabel('Shelf')).toHaveValue('C2');
  await expect(first.getByLabel('Weight (g)')).toHaveValue('777');
  await expect(first.getByRole('button', { name: 'Save' })).toBeDisabled();
});

test('crew: Games filters and search by sticker code', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('button', { name: /Missing/ }).click();
  await expect(page.locator('.glist > li')).toHaveCount(1);
  await expect(page.locator('.glist').getByRole('button', { name: /Splendor/ })).toBeVisible();
  await page.getByRole('button', { name: /^All/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('spl-b');
  await expect(page.locator('.glist > li')).toHaveCount(1);
  await page.getByRole('searchbox', { name: 'Search games' }).fill('zzzz');
  await expect(page.getByText('No games match.')).toBeVisible();
  await page.getByRole('button', { name: 'Show all games' }).click();
  await expect(page.locator('.glist > li').nth(5)).toBeVisible();
});

test('crew: lend a copy to someone without Telegram', async ({ page }) => {
  await page.goto('?mock=1&as=crew#tgWebAppStartParam=c_CDN-B');
  await page.getByRole('button', { name: /Lend to someone without Telegram/ }).click();
  await expect(page.getByRole('heading', { name: 'Lend it' })).toBeVisible();
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true');
  await page.getByPlaceholder('Their name').fill('Ah Ma');
  await page.getByPlaceholder('Their CG, e.g. BE5').fill('be5');
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Lent to Ah Ma' })).toBeVisible();
});

test('members do not see Lend', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.getByRole('heading', { name: 'Codenames', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: /Lend to someone/ })).toHaveCount(0);
});

test('offline: a banner says so, and goes away when back online', async ({ page, context }) => {
  await page.goto('?mock=1');
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
  await context.setOffline(true);
  await expect(page.getByText("You're offline. Reconnect to borrow or return.")).toBeVisible();
  await context.setOffline(false);
  await expect(page.getByText("You're offline.", { exact: false })).toBeHidden();
});

test('Find: Featured carousel with hooks, quick-pick rows, then moods and all games', async ({ page }, info) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  const featured = page.getByRole('region', { name: 'Featured' });
  await expect(featured.locator('.feat')).toHaveCount(5);
  await expect(featured.locator('.feat').first()).toContainText(/most borrowed|Crew pick/);
  await expect(featured.locator('.feat-p').first()).toBeVisible();
  await expect(featured.getByRole('button', { name: /^Show card 1:/ })).toHaveAttribute('aria-current', 'true');
  await expect(page.getByRole('region', { name: /Under 15 minutes/ })).toBeVisible();
  await expect(page.getByRole('region', { name: /Big groups/ })).toBeVisible();
  await shot(page, 'find-featured', info);
  await featured.getByRole('button').first().click();
  await expect(page.locator('.spot-pitch')).toBeVisible();
  await shot(page, 'spot-hook', info);
});

test('moments: share one from My games; approved ones show on the game page; crew approve', async ({ page }, info) => {
  await page.goto('?mock=1');
  await page.locator('.mycard').getByRole('button', { name: /Share a moment/ }).click();
  await expect(page.getByRole('heading', { name: /Share a moment/ })).toBeVisible();
  await expect(mainButton(page)).toHaveAttribute('aria-disabled', 'true');
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 800;
    c.height = 1000;
    const g = c.getContext('2d')!;
    g.fillStyle = '#3d7dd8';
    g.fillRect(0, 0, 800, 1000);
    return c.toDataURL('image/jpeg', 0.9);
  });
  await page.locator('input[type="file"]:not([capture])').first().setInputFiles({ name: 'm.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1]!, 'base64') });
  await page.getByPlaceholder('Having fun with Avalon!').fill('Merlin was found in round 2');
  await page.getByText('Everyone in it is OK with sharing').click();
  await shot(page, 'moment-post', info);
  await mainButton(page).click();
  await expect(page.getByRole('heading', { name: 'Thanks for sharing!' })).toBeVisible();

  await page.goto('?mock=1&fresh=1#tgWebAppStartParam=c_CDN-B');
  const strip = page.getByRole('region', { name: 'The fun at Codenames' });
  await expect(strip.getByText('Having fun with Codenames!')).toBeVisible();
  await expect(strip.getByRole('img', { name: 'Having fun with Codenames!' })).toBeVisible();

  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  const review = page.locator('.mreview', { hasText: 'Chaos with the trains' });
  await expect(review).toBeVisible();
  await shot(page, 'moment-review', info);
  await review.getByRole('button', { name: /Approve/ }).click();
  await expect(review.getByText('Approved')).toBeVisible();
});

test("home: Scan a sticker to borrow shows at once while My games is still loading", async ({ page }) => {
  await page.goto("?mock=1&as=new&delay=3000");
  await expect(page.getByRole("heading", { name: "Scan a sticker to borrow" })).toBeVisible({ timeout: 1500 });
  await expect(page.getByText("Checking your games…")).toBeVisible();
  await expect(page.getByText("Checking your games…")).toBeHidden({ timeout: 6000 });
});

test("covers: the publisher cover fades in over the generated one; a broken link keeps the generated cover", async ({ page }) => {
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==", "base64");
  await page.route("https://cdn.prod.website-files.com/**", (r) => r.fulfill({ status: 200, contentType: "image/png", body: png }));
  await page.route("https://www.secrethitler.com/**", (r) => r.fulfill({ status: 404, body: "" }));
  await page.goto("?mock=1#tgWebAppStartParam=c_CDN-B");
  const hero = page.locator(".g-hero .cv");
  // The one big cover on a game's page loads at once; covers in lists stay lazy.
  await expect(hero.locator("img.cv-img.on")).toHaveAttribute("loading", "eager");
  await expect(hero.getByRole("img", { name: "Codenames box" })).toBeAttached();
  await page.goto("?mock=1&x=2#tgWebAppStartParam=c_SCH-A");
  await expect(page.locator(".g-hero .cv svg")).toBeVisible();
  await expect(page.locator(".g-hero .cv img.cv-img.on")).toHaveCount(0);
});

test('crew: add a game, see its QR stickers; the new copy opens for members', async ({ page }, info) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('button', { name: /Add a game/ }).click();
  const form = page.getByRole('region', { name: 'Add a game' });
  await form.getByLabel('Title').fill('Cascadia');
  await form.getByLabel('Players').fill('3-4');
  await form.getByLabel('Mood').selectOption('brainy');
  await form.getByLabel('Weight (g)').fill('1200');
  await form.getByRole('button', { name: /\+ Copy/ }).click();
  await form.getByLabel('Weight (g)').nth(1).fill('1190');
  await form.getByRole('button', { name: /Save/ }).click();
  await expect(page.getByText('Cascadia added')).toBeVisible();
  const stickers = page.getByRole('img', { name: /QR sticker for [A-Z0-9]{3}-[AB]/ });
  await expect(stickers).toHaveCount(2);
  await expect(stickers.first().locator('svg')).toBeVisible();
  await shot(page, 'add-game', info);
  // The download opens in the phone's own browser, with every new box on it.
  await page.getByRole('button', { name: /Download QR stickers/ }).click();
  expect((await calls(page)).at(-1)).toMatch(/^openLink:https:\/\/.*\/stickers\.html#codes=[A-Z0-9]{3}-A,[A-Z0-9]{3}-B&title=Cascadia$/);
});

test('crew: a game page downloads the stickers of all its boxes', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('splendor');
  await page.getByRole('button', { name: /Splendor/ }).click();
  await page.getByRole('button', { name: /Download QR stickers/ }).click();
  expect((await calls(page)).at(-1)).toContain('stickers.html#codes=SPL-A,SPL-B,SPL-C&title=Splendor');
});

test('sticker page: shows the QR codes and downloads an A4 PDF', async ({ page }, info) => {
  await page.goto('stickers.html#codes=SPL-A,SPL-B,SPL-C&title=Splendor');
  await expect(page.getByRole('heading', { name: 'Splendor' })).toBeVisible();
  await expect(page.getByRole('img', { name: /QR sticker for SPL-/ })).toHaveCount(3);
  await shot(page, 'sticker-page', info);
  const wait = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download PDF' }).click();
  const file = await wait;
  expect(file.suggestedFilename()).toBe('stickers-SPL.pdf');
  await file.saveAs(info.outputPath('stickers.pdf'));
  expect(readFileSync(info.outputPath('stickers.pdf'), 'latin1').slice(0, 8)).toBe('%PDF-1.4');
  await page.goto('stickers.html');
  await page.reload();
  await expect(page.getByRole('heading', { name: 'No stickers here' })).toBeVisible();
});

test('crew: box photo upload in a game panel', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('jungle');
  await page.getByRole('button', { name: /Jungle Speed/ }).click();
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = 600;
    c.height = 800;
    c.getContext('2d')!.fillRect(0, 0, 600, 800);
    return c.toDataURL('image/jpeg', 0.9);
  });
  await page.locator('.boxph input[type="file"]:not([capture])').setInputFiles({ name: 'b.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(dataUrl.split(',')[1]!, 'base64') });
  await expect(page.locator('.boxph').getByText('Saved')).toBeVisible();
});

test('Featured rolls to the next card by itself (when motion is allowed) and dots jump', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  const featured = page.getByRole('region', { name: 'Featured' });
  await expect(featured.getByRole('button', { name: /^Show card 1:/ })).toHaveAttribute('aria-current', 'true');
  await expect(featured.getByRole('button', { name: /^Show card 2:/ })).toHaveAttribute('aria-current', 'true', { timeout: 8000 });
  await featured.getByRole('button', { name: /^Show card 4:/ }).click();
  await expect(featured.getByRole('button', { name: /^Show card 4:/ })).toHaveAttribute('aria-current', 'true');
});

test('Featured stays still when the phone asks for less motion', async ({ page }) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  const featured = page.getByRole('region', { name: 'Featured' });
  await page.waitForTimeout(6000);
  await expect(featured.getByRole('button', { name: /^Show card 1:/ })).toHaveAttribute('aria-current', 'true');
});

test('Back from a game returns to the same place in the list', async ({ page }) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('button', { name: /^\d+ Party$/ }).click();
  const list = page.locator('main.scroll');
  await list.evaluate((el) => (el.scrollTop = 600));
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBeGreaterThan(300);
  const before = await list.evaluate((el) => el.scrollTop);
  const game = page.locator('main.scroll button:visible').filter({ hasText: /\S/ }).nth(8);
  await game.click();
  await expect(page.locator('[data-screen=spot]')).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: /Party/ })).toBeVisible();
  await expect.poll(() => list.evaluate((el) => el.scrollTop)).toBe(before);
});

test('CG box suggests the usual CG codes', async ({ page }) => {
  await page.goto('?mock=1&as=new#tgWebAppStartParam=c_CDN-B');
  await mainButton(page).click();
  const box = page.getByPlaceholder('Your CG, e.g. BE5');
  // Our own buttons, not the browser's datalist pop-up (it draws over the page inside Telegram on Android).
  await expect(box).not.toHaveAttribute('list');
  await expect(page.locator('datalist')).toHaveCount(0);
  const options = page.getByRole('group', { name: 'CG suggestions' });
  await expect(options).toHaveCount(0);
  await box.fill('cd');
  await expect(options.getByRole('button')).toHaveCount(8);
  await options.getByRole('button', { name: 'CD6', exact: true }).click();
  await expect(box).toHaveValue('CD6');
  await expect(options).toHaveCount(1); // CD60 is still a choice
  await box.fill('CD60');
  await expect(options).toHaveCount(0);
});

test('crew: weigh a new box in the copy editor', async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.getByRole('tab', { name: /Games/ }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('azul');
  await expect(page.locator('.glist').getByRole('button', { name: /^Azul(?! Summer)/ }).getByText('Not weighed')).toBeVisible();
  await page.locator('.glist').getByRole('button', { name: /^Azul(?! Summer)/ }).click();
  const first = page.locator('.cc').first();
  await expect(first.getByText('Not weighed yet.', { exact: false })).toBeVisible();
  const weight = first.getByLabel('Weight (g)');
  await weight.fill('912');
  await first.getByRole('button', { name: 'Save' }).click();
  await expect(first.getByText('Saved')).toBeVisible();
  await expect(first.getByRole('button', { name: 'Save' })).toBeDisabled();
  await expect(weight).toHaveValue('912');
  await expect(first.getByText('Not weighed yet.', { exact: false })).toHaveCount(0);
});

test('See it in action: a clip poster on the game page', async ({ page }, info) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_CDN-B');
  await expect(page.locator('.clip-poster')).toBeVisible();
  await expect(page.locator('.clip iframe')).toHaveCount(0); // player loads only on tap
  await shot(page, 'clip', info);
});

test('My games: tapping a borrowed game opens its page; Back goes home', async ({ page }) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: /^Avalon.*, details$/ }).click();
  await expect(page.locator('[data-screen=spot]')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Avalon' })).toBeVisible();
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('heading', { name: 'Board game library' })).toBeVisible();
});

test("crew: tapping a game in Out now opens the game's page; Back returns to Today", async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.locator('#d-out').getByRole('button', { name: /, details$/ }).first().click();
  await expect(page.locator('[data-screen=dash-game]')).toBeVisible();
  await expect(page.locator('.cc').first()).toBeVisible();
  await expect(page.locator('.cc').getByText(/^📤 Out · /).first()).toBeVisible(); // who has it, on the copy itself
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.getByRole('tab', { name: 'Today' })).toHaveAttribute('aria-selected', 'true');
});

test('crew: return a game for a member from the dashboard; Done comes back to the game page', async ({ page }) => {
  // Ticket to Ride (TTR-A) is out with Jun Hao. Crew return it without scanning the sticker.
  const ttr = Number(readFileSync('data/weights.sample.csv', 'utf8').split(/\r?\n/).find((l) => l.startsWith('Ticket to Ride,'))!.split(',').at(-1));
  await giveCamera(page);
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await page.locator('#d-out').getByRole('button', { name: /^Ticket to Ride.*, details$/ }).click();
  const card = page.locator('.cc[data-copy=TTR-A]');
  await expect(card.getByText(/^📤 Out · Jun Hao/)).toBeVisible();
  await card.getByRole('button', { name: 'Return for Jun Hao' }).click();
  await expect(page.getByRole('heading', { name: 'Return for them' })).toBeVisible();

  // Back leads to the game's page on the dashboard, not home.
  await page.getByRole('button', { name: '‹ Back' }).click();
  await expect(page.locator('[data-screen=dash-game]').getByRole('heading', { name: 'Ticket to Ride' })).toBeVisible();

  await card.getByRole('button', { name: 'Return for Jun Hao' }).click();
  await returnWith(page, ttr);
  await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
  await page.getByRole('button', { name: 'Done' }).click();

  // Back on the game's page: the copy is on the shelf again and the Return button is gone.
  await expect(page.locator('[data-screen=dash-game]')).toBeVisible();
  await expect(card.getByText('On shelf')).toBeVisible();
  await expect(card.getByRole('button', { name: /Return for/ })).toHaveCount(0);
});

test('crew: return a game for a member without weighing it; members never see that button', async ({ page }) => {
  for (const scale of ['', '&scale=on']) {
    await page.goto(`?mock=1&as=crew${scale}`);
    await page.getByRole('button', { name: /Crew dashboard/ }).click();
    await page.locator('#d-out').getByRole('button', { name: /^Ticket to Ride.*, details$/ }).click();
    const card = page.locator('.cc[data-copy=TTR-A]');
    await card.getByRole('button', { name: 'Return for Jun Hao' }).click();
    // Both ways are offered: weigh as usual, or skip it.
    const weigh = page.getByRole('button', { name: scale ? 'Weigh now' : "I've weighed the game" });
    await expect(weigh).toBeVisible();
    await page.getByRole('button', { name: 'Crew: skip weighing' }).click();
    await page.getByRole('button', { name: 'Cancel' }).click();
    await expect(weigh).toBeVisible();
    await page.getByRole('button', { name: 'Crew: skip weighing' }).click();
    await page.getByRole('button', { name: 'All here, return it' }).click();
    await expect(page.getByRole('heading', { name: 'Thanks!' })).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).click();
    await expect(card.getByText('On shelf')).toBeVisible();
  }

  // Crew with their own game, and a member returning someone else's: weighing only.
  for (const url of ['?mock=1&as=crew&x=1#tgWebAppStartParam=c_AVL-B', '?mock=1&x=2#tgWebAppStartParam=c_TTR-A']) {
    await page.goto(url);
    const them = page.getByRole('button', { name: /Return it for/ });
    if (url.includes('TTR')) await them.click();
    await expect(page.getByRole('button', { name: "I've weighed the game" })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Crew: skip weighing' })).toHaveCount(0);
  }
});

test('a YouTube Short plays portrait on the game page', async ({ page }, info) => {
  await page.goto('?mock=1');
  await page.getByRole('button', { name: 'Find' }).click();
  await page.getByRole('searchbox', { name: 'Search games' }).fill('uno flip');
  await page.getByRole('button', { name: /^Uno Flip/ }).first().click();
  await expect(page.locator('.clip.portrait .clip-poster img')).toHaveAttribute('src', /\/oar2\.jpg$/);
  await page.locator('.clip.portrait').scrollIntoViewIfNeeded();
  await shot(page, 'clip-short', info);
  await page.route('https://www.youtube-nocookie.com/**', (route) => route.fulfill({ status: 200, contentType: 'text/html', body: '<p>player</p>' }));
  await page.locator('.clip-poster').click();
  await expect(page.locator('.clip iframe')).toHaveAttribute('src', /\/embed\/mqGPynMqm2o\?start=0&autoplay=1&mute=1.*loop=1&playlist=mqGPynMqm2o/);
});
