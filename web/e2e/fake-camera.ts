// Returns take the photo with the in-app camera only (no gallery, no file picker), so tests give the page a camera:
// a drawn picture of a box on a scale, served as a live video stream.
import type { Page } from '@playwright/test';

/** Call before page.goto: every getUserMedia in the page gets the drawn picture. */
export async function giveCamera(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const fake = async (): Promise<MediaStream> => {
      const c = document.createElement('canvas');
      c.width = 1440;
      c.height = 1920;
      const g = c.getContext('2d')!;
      const draw = () => {
        g.fillStyle = '#d9d4c7';
        g.fillRect(0, 0, c.width, c.height);
        for (let i = 0; i < 2000; i++) {
          g.fillStyle = `hsl(${i % 360} 40% ${30 + (i % 50)}%)`;
          g.fillRect((i * 37) % c.width, (i * 91) % c.height, 24, 24);
        }
        g.fillStyle = '#c0392b';
        g.fillRect(430, 430, 580, 670);
        g.fillStyle = '#fff';
        g.fillRect(340, 1150, 760, 340);
        g.fillStyle = '#1d2420';
        g.fillRect(480, 1220, 480, 190);
      };
      draw();
      // Keep frames coming so the video element starts playing.
      setInterval(draw, 100);
      return c.captureStream(10);
    };
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: { getUserMedia: fake } });
  });
}

/** Step 1 on the Return screen: say the game has been weighed. The number pad comes next. */
export async function weighed(page: Page): Promise<void> {
  await page.getByRole('button', { name: "I've weighed the game" }).click();
}

/** Step 2: type the grams on the number pad. */
export async function typeGrams(page: Page, grams: number): Promise<void> {
  for (const d of String(grams)) await page.getByRole('group', { name: 'Number pad' }).getByRole('button', { name: d, exact: true }).click();
}

/** Step 3: take (or retake) the scale photo. After "Take photo" on the number pad the viewfinder is already open. */
export async function snap(page: Page): Promise<void> {
  const cam = page.getByRole('dialog', { name: 'Take photo' });
  const button = page.locator('[data-screen]').getByRole('button', { name: /^(Take photo|Retake)$/ });
  await cam.or(button).first().waitFor();
  if (!(await cam.isVisible())) await button.click();
  await cam.getByRole('button', { name: 'Take the photo' }).click();
}

/** A whole return from the steps screen: weighed → type → Take photo → shutter → Use photo. */
export async function returnWith(page: Page, grams: number): Promise<void> {
  const main = page.locator('#tgm-main');
  await weighed(page);
  await typeGrams(page, grams);
  await main.click(); // Take photo
  await snap(page);
  await main.click(); // Use photo
}
