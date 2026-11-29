import { expect, type Page } from '@playwright/test';

/** Collects uncaught page errors. Failed network calls to the optional API server are ignored. */
export function trackErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  return errors;
}

/** Signs a verified local-mode user in without going through the UI (the auth gate blocks every page). */
export async function seedAuth(page: Page) {
  await page.addInitScript(() => {
    const email = 'e2e@example.com';
    const user = { id: 'local-e2e', email, name: 'E2E', createdAt: new Date().toISOString(), user_metadata: { username: 'E2E' } };
    localStorage.setItem('studystock.auth.users.v1', JSON.stringify({ [email]: { ...user, salt: 'x', hash: 'x', verified: true, failed: 0, lockedUntil: 0 } }));
    localStorage.setItem('studystock.auth.session.v1', JSON.stringify({ user, expires: Date.now() + 86_400_000 }));
  });
}

export async function openDemoLab(page: Page) {
  await seedAuth(page);
  await page.goto('/#/demo-lab');
  await expect(page.getByTestId('demo-lab')).toBeVisible();
  const dismiss = page.getByRole('button', { name: 'Dismiss intro' });
  if (await dismiss.isVisible().catch(() => false)) await dismiss.click();
}
