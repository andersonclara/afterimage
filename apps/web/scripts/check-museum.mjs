// Opt-in smoke test against the actual local ten-object pilot, never CI fixtures.
import { chromium, expect } from '@playwright/test';

const browser = await chromium.launch({ channel: process.env.AFTERIMAGE_BROWSER_CHANNEL });
try {
  for (const width of [390, 1360]) {
    const page = await browser.newPage({ viewport: { width, height: 900 } });
    await page.goto('http://127.0.0.1:5173/archive');
    await page.getByRole('link', { name: 'Browse museum garments' }).click();
    await expect(page.locator('.look-card')).toHaveCount(10);
    await page.getByRole('searchbox').fill('Jean-Philippe');
    await expect(page.locator('.look-card')).toHaveCount(1);
    await page.locator('.look-card-link').click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Evening coat');
    await expect(page.getByRole('link', { name: /Object 159193/ }))
      .toHaveAttribute('href', 'https://www.metmuseum.org/art/collection/search/159193');
    await expect(page.getByText('CC0 1.0')).toBeVisible();
    await expect.poll(() => page.locator('.detail-image img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await expect(page.locator('.look-card')).toHaveCount(6);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    await page.locator('.look-card-link').first().click();
    await expect(page.getByRole('heading', { level: 1 })).not.toHaveText('Evening coat');
    await page.close();
    console.log(width, 'museum navigation, attribution and visual matches passed');
  }
} finally {
  await browser.close();
}
