// Crew dashboard: borrowing history (See all, filters, pages) and Help (guides, questions, search).
import { expect, test, type Page } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
});

const dashboard = async (page: Page) => {
  await page.goto('?mock=1&as=crew');
  await page.getByRole('button', { name: /Crew dashboard/ }).click();
  await expect(page.locator('.tiles')).toBeVisible();
};
const back = (page: Page) => page.locator('#tgm-head').getByRole('button', { name: /Back/ }).click();
const rows = (page: Page) => page.locator('.hlist .dcard');

test('history: See all, turn pages, open a game and come back to the same page', async ({ page }) => {
  await dashboard(page);
  await page.getByRole('button', { name: 'See all' }).click();
  await expect(page.getByRole('heading', { name: 'Borrowing history' })).toBeVisible();
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByText('Page 1 of 3')).toBeVisible();
  const first = await rows(page).first().textContent();
  await page.getByRole('button', { name: /Older/ }).click();
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  expect(await rows(page).first().textContent()).not.toBe(first);
  await rows(page).first().click();
  await expect(page.locator('[data-screen="dash-game"]')).toBeVisible();
  await back(page);
  await expect(page.getByText('Page 2 of 3')).toBeVisible();
  await back(page);
  await expect(page.locator('.tiles')).toBeVisible();
});

test('history: filter by person, game and dates, then clear', async ({ page }) => {
  await dashboard(page);
  await page.getByRole('button', { name: 'See all' }).click();
  const count = page.locator('.hcount [role=status]');
  await expect(count).toHaveText('50 loans');
  await page.getByLabel('Who').fill('wei');
  await expect(count).not.toHaveText('50 loans');
  await expect(rows(page).first()).toContainText('Wei Ling');
  for (const t of await rows(page).allTextContents()) expect(t).toContain('Wei Ling');
  await page.getByLabel('Game').selectOption({ label: 'Splendor' });
  await expect(rows(page).first()).toContainText('Splendor');
  for (const t of await rows(page).allTextContents()) expect(t).toMatch(/Splendor.*Wei Ling/);
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(count).toHaveText('50 loans');
  await expect(page.getByLabel('Who')).toHaveValue('');
  await page.getByRole('button', { name: 'Today' }).click();
  await expect(count).toHaveText('2 loans');
  await page.getByRole('button', { name: 'Pick dates' }).click();
  await page.getByLabel('To', { exact: true }).fill('2020-01-01');
  await expect(page.getByText('No loans match. Try fewer filters.')).toBeVisible();
});

test('help: search finds the answer, Show me how opens the guide, Back keeps the search', async ({ page }) => {
  await dashboard(page);
  await page.getByRole('button', { name: /Help/ }).click();
  const box = page.getByRole('searchbox', { name: /Search/ });
  await box.fill('telegram id');
  await page.getByText('How do I add a crew member?').click();
  await page.locator('details[open]').getByRole('button', { name: 'Show me how' }).click();
  await expect(page.getByRole('heading', { name: 'Add a crew member' })).toBeVisible();
  const pic = page.locator('.gs-pic').first();
  await expect(pic).toBeVisible();
  await expect.poll(() => pic.evaluate((i: HTMLImageElement) => i.naturalWidth)).toBeGreaterThan(0);
  const detail = page.getByText(/Only the Helpdesk IC sees/);
  await expect(detail).toBeHidden();
  await page.locator('.gs').first().getByText('More', { exact: true }).click();
  await expect(detail).toBeVisible();
  await back(page);
  await expect(box).toHaveValue('telegram id');
  await box.fill('spaghetti');
  await page.getByRole('button', { name: 'Show all help' }).click();
  await expect(page.locator('.glist li')).toHaveCount(11);
  await page.getByRole('tab', { name: 'Questions' }).click();
  await page.getByText('Who has this game?').click();
  await expect(page.getByText(/Dashboard, Today, Out now/)).toBeVisible();
});
