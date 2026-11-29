import { expect, test } from '@playwright/test';

test.describe('Email authentication gate', () => {
  test('every page is locked until the user signs up, verifies and logs in', async ({ page }) => {
    await page.goto('/#/demo-lab');
    await expect(page.getByTestId('auth-screen')).toBeVisible();
    await expect(page.getByTestId('demo-lab')).toHaveCount(0);

    await page.getByTestId('to-signup').click();
    await page.getByTestId('auth-name').fill('Test Trader');
    await page.getByTestId('auth-email').fill('trader@example.com');
    await page.getByTestId('auth-password').fill('Str0ng!Pass');
    await page.getByTestId('auth-confirm').fill('Str0ng!Pass');
    await page.getByTestId('auth-submit').click();

    // Local mode delivers the verification email to the on-screen inbox.
    const code = (await page.getByTestId('local-code').innerText()).trim();
    expect(code).toMatch(/^\d{6}$/);
    await page.getByTestId('otp-0').focus();
    await page.keyboard.type(code === '000000' ? '111111' : '000000');
    await expect(page.getByTestId('auth-error')).toBeVisible();
    await page.getByTestId('otp-0').focus();
    await page.keyboard.type(code);

    // Verified, but still not signed in: the user must log in.
    await expect(page.getByTestId('auth-success')).toContainText(/verified/i);
    await expect(page.getByTestId('auth-title')).toHaveText('Welcome back');
    await page.getByTestId('auth-email').fill('trader@example.com');
    await page.getByTestId('auth-password').fill('wrong-password');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-error')).toContainText(/incorrect/i);
    await page.getByTestId('auth-password').fill('Str0ng!Pass');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('site-header')).toBeVisible();

    // Logging out locks the app again.
    await page.getByTestId('user-menu').hover();
    await page.getByTestId('logout').click();
    await expect(page.getByTestId('auth-screen')).toBeVisible();
  });

  test('weak passwords are rejected at sign-up', async ({ page }) => {
    await page.goto('/#/signup');
    await page.getByTestId('auth-name').fill('A');
    await page.getByTestId('auth-email').fill('a@example.com');
    await page.getByTestId('auth-password').fill('password');
    await page.getByTestId('auth-confirm').fill('password');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-error')).toContainText(/stronger password/i);
  });

  test('logging in before verifying sends the user to the verification step', async ({ page }) => {
    await page.goto('/#/signup');
    await page.getByTestId('auth-name').fill('B');
    await page.getByTestId('auth-email').fill('b@example.com');
    await page.getByTestId('auth-password').fill('Str0ng!Pass');
    await page.getByTestId('auth-confirm').fill('Str0ng!Pass');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('local-code')).toBeVisible();
    await page.getByRole('button', { name: /Use a different email/ }).click();
    await page.getByTestId('to-login').click();
    await page.getByTestId('auth-email').fill('b@example.com');
    await page.getByTestId('auth-password').fill('Str0ng!Pass');
    await page.getByTestId('auth-submit').click();
    await expect(page.getByTestId('auth-title')).toHaveText('Check your email');
  });
});
