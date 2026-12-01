import { expect, test } from '@playwright/test';
import { seedAuth, trackErrors } from './helpers';

test.describe('main pages', () => {
  test.beforeEach(async ({ page }) => seedAuth(page));

  test('home page presents the product and links to the demo', async ({ page }) => {
    const errors = trackErrors(page);
    await page.goto('/#/home');
    await expect(page.getByRole('heading', { level: 1 })).toContainText('real market day');
    await expect(page.getByTestId('site-header')).toBeVisible();
    await expect(page.getByTestId('site-footer')).toBeVisible();
    await page.getByTestId('cta-demo').click();
    await expect(page).toHaveURL(/#\/demo-lab$/);
    await expect(page.getByTestId('demo-lab')).toBeVisible();
    expect(errors).toEqual([]);
  });

  for (const [path, heading] of [
    ['learner', /trading academy/i],
    ['about', /institutional edge/i],
    ['contact', /./],
  ] as const) {
    test(`/${path} renders without runtime errors`, async ({ page }) => {
      const errors = trackErrors(page);
      await page.goto(`/#/${path}`);
      await expect(page.getByTestId('site-header')).toBeVisible();
      await expect(page.getByRole('heading').first()).toContainText(heading);
      expect(errors).toEqual([]);
    });
  }

  test('header navigation changes the URL hash and page', async ({ page }) => {
    await page.goto('/#/home');
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: /Demo Lab/ }).click();
    await expect(page).toHaveURL(/#\/demo-lab$/);
    await page.getByRole('navigation', { name: 'Main' }).getByRole('button', { name: 'Learn' }).hover();
    await page.getByRole('menuitem', { name: /Options Academy/ }).click();
    await expect(page).toHaveURL(/#\/academy$/);
    await page.goBack();
    await expect(page.getByTestId('demo-lab')).toBeVisible();
  });

  test('unknown routes fall back to home', async ({ page }) => {
    await page.goto('/#/definitely-not-a-page');
    await expect(page.getByTestId('home')).toBeVisible();
  });

  test('options page renders its heading', async ({ page }) => {
    await page.goto('/#/options');
    await expect(page.getByRole('heading', { name: /F&O Research/i })).toBeVisible();
  });
});
