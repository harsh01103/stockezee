import { expect, test } from '@playwright/test';
import { seedAuth } from './helpers';

test('mobile: menu opens and the demo is usable without horizontal page scroll', async ({ page }) => {
  await seedAuth(page);
  await page.goto('/#/home');
  await page.getByRole('button', { name: 'Open menu' }).click();
  await page.getByRole('navigation', { name: 'Mobile' }).getByRole('button', { name: /Demo Lab/ }).click();
  await expect(page).toHaveURL(/#\/demo-lab$/);
  await expect(page.getByTestId('demo-lab')).toBeVisible();
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
});
