// Layout on every phone size: nothing wider than the screen, no text spilling out of its box,
// the bottom bar and the main action fully on screen. Saves a screenshot per phone for review
// (test-results/devices/<phone>/<screen>.png). Run on all phones with `npm run e2e:devices`.
import { expect, test } from '@playwright/test';
import { SCREENS, steady } from './screens.ts';

test.beforeEach(async ({ page }) => {
  await steady(page);
});

for (const s of SCREENS) {
  test(`layout: ${s.name}`, async ({ page }, info) => {
    await s.open(page, '');
    await page.evaluate(() => document.fonts.ready);
    const problems = await page.evaluate(() => {
      const W = document.documentElement.clientWidth;
      const H = window.innerHeight;
      const out: string[] = [];
      const name = (el: Element) => {
        const t = (el.textContent ?? '').trim().replace(/\s+/g, ' ').slice(0, 30);
        return `<${el.tagName.toLowerCase()}${el.className && typeof el.className === 'string' ? '.' + el.className.trim().split(/\s+/).join('.') : ''}>${t ? ' "' + t + '"' : ''}`;
      };
      const scaffold = (el: Element) => !!el.closest('#tgm-head, #tgm-bar, [aria-hidden="true"]');
      // Inside a sideways scroller (Featured, quick-pick rows) or a clipping box, sticking out is intended.
      const clipped = (el: Element) => {
        for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
          const ox = getComputedStyle(p).overflowX;
          if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') return true;
        }
        return false;
      };
      if (document.documentElement.scrollWidth > W + 1) out.push(`page scrolls sideways (${document.documentElement.scrollWidth}px on a ${W}px screen)`);
      for (const el of document.querySelectorAll('body *')) {
        if (scaffold(el)) continue;
        const st = getComputedStyle(el);
        if (st.display === 'none' || st.visibility === 'hidden' || st.opacity === '0') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) continue;
        if ((r.right > W + 1 || r.left < -1) && !clipped(el)) out.push(`sticks out of the screen: ${name(el)}`);
        // Text wider than its own box (long titles, chips, buttons) when nothing is meant to clip it.
        const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
        if (hasText && st.overflowX === 'visible' && st.textOverflow !== 'ellipsis' && el.scrollWidth > el.clientWidth + 2 && el.clientWidth > 0 && st.display !== 'inline')
          out.push(`text spills out of its box: ${name(el)} (${el.scrollWidth}px in ${el.clientWidth}px)`);
      }
      for (const sel of ['.tabbar', '.tab-scan', '#tgm-main:not([hidden])', '[role="dialog"] .btn']) {
        const el = document.querySelector(sel);
        if (!el || getComputedStyle(el).display === 'none') continue;
        const r = el.getBoundingClientRect();
        if (r.height > 0 && (r.bottom > H + 1 || r.top < 0 || r.right > W + 1)) out.push(`not fully on screen: ${sel} (bottom ${Math.round(r.bottom)} of ${H})`);
      }
      return [...new Set(out)].slice(0, 15);
    });
    await page.screenshot({ path: `test-results/devices/${info.project.name}/${s.name}.png` });
    expect(problems, `layout problems on ${info.project.name}`).toEqual([]);
  });
}
