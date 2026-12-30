import { expect, test } from '@playwright/test';

test('browse an API-backed look, read provenance and follow related records', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading',{level:1,name:'The Terminal'})).toBeVisible();
  await page.getByRole('navigation',{name:'Main navigation'}).getByRole('link',{name:'Index'}).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fashion research workspace' })).toBeVisible();
  const hero = page.locator('.hero-visual');
  await expect(hero.getByText('Development fixture', { exact: true })).toBeInViewport();
  await expect.poll(() => hero.locator('img').first().evaluate(image => (image as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);

  await page.getByRole('link', { name: 'Explore the archive' }).click();
  await expect(page.getByRole('heading', { name: '3 looks' })).toBeVisible();
  await page.getByRole('link', { name: /Ink Study/ }).click();
  await expect(page.getByRole('heading', { name: 'Ink Study', level: 1 })).toBeVisible();
  await expect(page.getByText('urn:afterimage:fixture:ink')).toBeVisible();
  await expect(page.getByText(/Project-created development fixture/)).toBeVisible();
  await page.getByRole('link', { name: /Development Fixture · Fall \/ Winter/ }).click();
  await expect(page.getByRole('heading', { name: 'Fall / Winter', level: 1 })).toBeVisible();
  await page.getByRole('link', { name: 'AFTERIMAGE Development Studio', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'AFTERIMAGE Development Studio', level: 1 })).toBeVisible();
  await expect(page.getByRole('link', { name: /Spring \/ Summer/ })).toBeVisible();
  await expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
    await page.evaluate(() => window.innerWidth),
  );
});

test('search, combine filters, paginate and restore URL state', async ({ page, isMobile }) => {
  await page.goto('/archive?size=1');
  await expect(page.getByRole('heading', { name: '3 looks' })).toBeVisible();
  await page.getByRole('searchbox').fill('studio');
  await expect(page).toHaveURL(/q=studio/);
  if (isMobile) await page.getByText('Filters & sort', { exact: true }).click();
  await page.getByRole('combobox', { name: 'Season', exact: true }).selectOption('spring-summer');
  await page.getByRole('spinbutton', { name: 'Year', exact: true }).fill('2024');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('heading', { name: '2 looks' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Ivory Study' })).toBeVisible();
  await page.getByRole('link', { name: 'Next', exact: true }).click();
  await expect(page).toHaveURL(/page=1/);
  await expect(page.getByRole('heading', { name: 'Oxblood Study' })).toBeVisible();
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Ivory Study' })).toBeVisible();
  await page.goForward();
  await expect(page.getByRole('heading', { name: 'Oxblood Study' })).toBeVisible();
  await page.getByRole('searchbox').fill('unmatched wardrobe term');
  await expect(page.getByRole('heading', { name: '0 looks' })).toBeVisible();
  await page.getByRole('link', { name: 'Reset filters' }).click();
  await expect(page.getByRole('heading', { name: '3 looks' })).toBeVisible();
});

test('show clear API failure and recover with retry', async ({ page }) => {
  await page.route('**/api/looks?*', route => route.abort());
  await page.goto('/archive');
  await expect(page.getByRole('alert')).toContainText('archive is currently unreachable');
  await page.unroute('**/api/looks?*');
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await expect(page.getByRole('heading', { name: '3 looks' })).toBeVisible();
  await page.goto('/looks/9999999');
  await expect(page.getByRole('heading', { name: 'Look unavailable' })).toBeVisible();
});

test('reaches the skip link with the keyboard', async ({ page }) => {
  await page.goto('/');
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.locator('main')).toBeFocused();
});

test('switch between all three research tools and follow live archive data', async ({ page }) => {
  await page.goto('/index');
  const tools = page.getByRole('group', { name: 'Research tools' });
  await expect(tools.getByRole('button', { name: /Runway Archive/ })).toHaveAttribute('aria-pressed', 'true');
  await tools.getByRole('button', { name: /Trend Intelligence/ }).click();
  await expect(page.getByRole('status').filter({ hasText: '1 archived look' })).toBeVisible();
  await page.getByRole('combobox', { name: 'Season from recent collections' }).selectOption('spring-summer:2024');
  await expect(page.getByRole('status').filter({ hasText: '2 archived looks' })).toBeVisible();
  await page.getByRole('link', { name: 'Browse this season' }).click();
  await expect(page.getByRole('heading', { name: '2 looks' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('link', { name: 'Fashion DNA' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Fashion DNA' })).toBeVisible();
  await expect(page.getByText(/Development fixtures are excluded/)).toBeVisible();
  await page.getByRole('combobox', { name: 'Attribute from recent looks' }).selectOption('color:ink');
  await page.getByRole('link', { name: 'Explore matching looks' }).click();
  await expect(page.getByRole('heading', { name: '1 look' })).toBeVisible();
});
