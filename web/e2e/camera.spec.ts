// The in-app camera (Take photo) with Chromium's fake camera device. Own file: launch flags force a new browser.
import { expect, test } from '@playwright/test';

test.use({
  permissions: ['camera'],
  launchOptions: { args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] },
});

test.beforeEach(async ({ page }) => {
  await page.route('https://telegram.org/**', (route) => route.fulfill({ status: 200, contentType: 'text/javascript', body: '' }));
});

test('Take photo (after typing the weight) opens a viewfinder; the shutter gives a photo to check', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await page.getByRole('button', { name: "I've weighed the game" }).click();
  for (const d of '500') await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: d, exact: true }).click();
  await page.locator('#tgm-main').click(); // Take photo: the viewfinder opens by itself
  const cam = page.getByRole('dialog', { name: 'Take photo' });
  await expect(cam.getByText('Fit the box and the scale display in the frame')).toBeVisible();
  await cam.getByRole('button', { name: 'Take the photo' }).click();
  await expect(page.getByRole('heading', { name: 'Can you read it?' })).toBeVisible();
  await expect(cam).toBeHidden();
});

test('Close leaves the camera without a photo', async ({ page }) => {
  await page.goto('?mock=1#tgWebAppStartParam=c_AVL-B');
  await page.getByRole('button', { name: "I've weighed the game" }).click();
  for (const d of '500') await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: d, exact: true }).click();
  await page.locator('#tgm-main').click(); // Take photo: the viewfinder opens by itself
  await page.getByRole('dialog', { name: 'Take photo' }).getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('heading', { name: 'Take a photo' })).toBeVisible();
  // The button on that screen opens it again.
  await page.locator('[data-screen="snap"]').getByRole('button', { name: 'Take photo' }).click();
  await expect(page.getByRole('dialog', { name: 'Take photo' })).toBeVisible();
});
