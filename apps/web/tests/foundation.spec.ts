import { expect, test } from '@playwright/test';
import { dimensions, instrument } from '../src/instruments';

test('stable instrument names reject unsupported predictions', () => {
  expect(instrument('silhouette','straight cut')).toBe('SILHOUETTE.STRAIGHT_CUT');
  expect(instrument('material','suede')).toBeNull();
  expect(dimensions).toHaveLength(4);
});

test('synthetic chart distinguishes zero from missing and works by keyboard',async ({page}) => {
  await page.emulateMedia({ reducedMotion:'reduce' });
  await page.route('**/api/runway*', route => route.fulfill({json:{
    editions:[], pictures:[], total:2, covered:1, runwayCount:1, facets:{year:['2020','2021','2022']}
  }}));
  await page.route('**/api/trends*', route => route.fulfill({json:route.request().url().includes('start=') ? {
    models:['synthetic'], pictures:[], rows:[
      {name:'2020',collections:1,eligible:1,analyzed:1,matches:0},
      {name:'2022',collections:1,eligible:1,analyzed:1,matches:1}
    ]
  } : {
    labels:['blue'], pictures:[], more:false, rows:[
      {name:'Synthetic A',collections:1,eligible:1,analyzed:1,matches:0},
      {name:'Synthetic B',collections:1,eligible:0,analyzed:0,matches:0}
    ]
  }}));
  await page.goto('/trends?symbol=COLOR.BLUE#chart');
  await expect(page).toHaveURL(/\/\?symbol=COLOR.BLUE#chart$/);
  await expect(page.getByRole('link',{name:'Terminal',exact:true})).toHaveAttribute('aria-current','page');
  await expect(page).toHaveTitle(/The Terminal/);
  await expect(page.locator('.analysis .instrument strong')).toBeVisible();
  const zero = page.getByRole('button',{name:/Synthetic A/});
  await expect(zero).toContainText('0%');
  await expect(page.getByRole('button',{name:/Synthetic B/})).toContainText('No observations');
  await zero.focus();
  await page.keyboard.press('Enter');
  await expect(zero).toHaveAttribute('aria-pressed','true');
  await expect(zero.locator('i')).toHaveCSS('transition-duration','0s');
  const panel=page.locator('.terminal');
  await expect(panel.locator('.point:not(.square)')).toHaveCount(2);
  await expect(panel.locator('.primary-line line')).toHaveCount(0);
  await panel.getByRole('slider').press('ArrowLeft');
  await expect(panel.locator('.readout')).toContainText('No observations');
  await panel.getByLabel('Find instrument').fill('pleated');
  await panel.getByLabel('Find instrument').press('Enter');
  await panel.getByRole('button',{name:'+ Watch'}).click();
  await page.reload();
  await expect(panel.getByRole('button',{name:'CONSTRUCTION.PLEATED'})).toBeVisible();
  await panel.getByText('Zoom in').click();
  await expect(panel.getByRole('slider')).toHaveAttribute('max','1');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
