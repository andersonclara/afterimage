import { chromium, expect } from '@playwright/test';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const browser = await chromium.launch({channel:process.env.AFTERIMAGE_BROWSER_CHANNEL});
try {
  for (const width of [390,1360]) {
    const page = await browser.newPage({viewport:{width,height:880}});
    const errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.goto('http://127.0.0.1:5173');
    await expect(page.locator('.cover img')).toBeVisible();
    await expect.poll(() => page.locator('.cover img').evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await page.screenshot({path:join(tmpdir(),'runway-'+width+'.png')});
    await page.getByLabel('Next photograph').click();
    await page.getByRole('link',{name:'Runway Archive',exact:true}).click();
    await page.getByLabel('Search', {exact:true}).fill('Prada');
    await expect(page.locator('.edition-rows a').first()).toBeVisible();
    await page.locator('.edition-rows a').first().click();
    await expect(page.getByText(/Metadata only/)).toBeVisible();
    await page.getByRole('link',{name:'Fashion DNA',exact:true}).click();
    await expect(page.locator('.matches a')).toHaveCount(16);
    await page.getByLabel('Shared prediction').selectOption('color');
    await expect(page.locator('.matches a')).not.toHaveCount(16);
    await page.getByLabel('Shared prediction').selectOption('');
    await page.getByLabel('Compare with').selectOption('Historical');
    await expect(page.locator('.matches a')).toHaveCount(10);
    const image = await page.request.get(await page.locator('.query-plate img').getAttribute('src')
      .then(path => new URL(path,page.url()).href));
    await page.locator('input[type=file]').setInputFiles({name:'query.jpg',mimeType:'image/jpeg',buffer:await image.body()});
    await expect(page.locator('.matches a')).toHaveCount(17,{timeout:60000});
    await expect(page.locator('.matches a').first()).toContainText('1.000');
    await page.goto('http://127.0.0.1:5173/trends');
    await page.getByLabel('Compare by').selectOption('week');
    await expect(page.locator('.chart-row').filter({hasText:'Paris Fashion Week'})).toContainText('No observations');
    await page.getByLabel('Candidate attribute').selectOption('blue');
    await page.locator('.chart-row').filter({hasText:'Unrecorded'}).click();
    await expect(page.locator('.plates img')).toHaveCount(3);
    for (const url of ['/','/archive','/dna','/trends','/garments','/collections/17']) {
      await page.goto('http://127.0.0.1:5173'+url);
      await expect(page.locator('h1')).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth),url).toBeLessThanOrEqual(width);
    }
    expect(errors).toEqual([]);
    console.log(width,'navigation, upload, mixed search and layout passed');
    await page.close();
  }
} finally { await browser.close(); }
