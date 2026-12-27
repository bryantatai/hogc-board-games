// Crew message whoever has a game: their Telegram chat opens with a draft.
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
});

test('Message opens the chat with the text written', async ({ page }) => {
  const b = page.locator('#d-out').getByRole('button', { name: 'Message Jun Hao' });
  await expect(b).toBeVisible();
  expect((await b.boundingBox())!.height).toBeGreaterThanOrEqual(40);
  await b.click();
  await expect.poll(() => page.evaluate(() => (window.__tgMockCalls ?? []).join(' '))).toContain('openTelegramLink:https://t.me/junhao_test?text=Hi%20Jun%20Hao');
  // Still on the dashboard, ready for the next one.
  await expect(page.getByRole('heading', { name: /^Out now/ })).toBeVisible();
  await expect(b).toBeEnabled();
});

test('no Telegram username: says so on that game', async ({ page }) => {
  await page.getByRole('button', { name: /Overdue/ }).first().click();
  await page.locator('#d-out').getByRole('button', { name: 'Message Wei Ling' }).click();
  await expect(page.locator('#d-out').getByRole('alert')).toHaveText("Can't open a chat: Wei Ling has no Telegram username.");
});

test('the game itself still opens from its card', async ({ page }) => {
  await page.locator('#d-out').getByRole('button', { name: /^Ticket to Ride.*, details$/ }).click();
  await expect(page.getByRole('heading', { name: 'Ticket to Ride' }).first()).toBeVisible();
});
