// Quality checks on the main screens, in Telegram light and dark:
//  - accessibility: axe-core WCAG 2.2 A/AA rules (contrast, labels, names, roles, focus)
//  - look: screenshot comparison, so an unintended layout or colour change fails the run.
// The clock is fixed and outside images are blocked, so screenshots are the same every day.
// After an intended design change: `npm run e2e:look:update` (baselines are per OS; they are made on Windows).
import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { SCREENS, steady } from './screens.ts';


test.beforeEach(async ({ page }) => {
  await steady(page);
});

for (const theme of ['light', 'dark'] as const) {
  const t = theme === 'dark' ? '&theme=dark' : '';
  for (const s of SCREENS) {
    test(`accessibility: ${s.name} (${theme})`, async ({ page }) => {
      await s.open(page, t);
      const results = await new AxeBuilder({ page })
        .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'])
        // The fake Telegram header and buttons are test scaffolding, not part of the app.
        .exclude('#tgm-head')
        .exclude('#tgm-bar')
        .analyze();
      const found = results.violations.map((v) => `${v.id} (${v.impact}): ${v.help} → ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
      expect(found, 'accessibility problems').toEqual([]);
    });

    test(`look: ${s.name} (${theme})`, async ({ page }, info) => {
      // Screenshot baselines are kept for the default phone only; other phones get the layout checks.
      test.skip(info.project.name !== 'phone-chromium', 'baselines are for the default phone');
      await s.open(page, t);
      await page.evaluate(() => document.fonts.ready);
      await expect(page).toHaveScreenshot(`${s.name}-${theme}.png`, { animations: 'disabled', caret: 'hide', maxDiffPixelRatio: 0.01 });
    });
  }
}
