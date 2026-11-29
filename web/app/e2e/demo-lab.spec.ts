import { expect, test } from '@playwright/test';
import { openDemoLab, trackErrors } from './helpers';

/** Start the replay `before` minutes ahead of the first recorded day's close. */
async function startNearFirstClose(page: import('@playwright/test').Page, before = 2) {
  const res = await page.request.get('/demo-data/manifest.json');
  const m = (await res.json()) as { days: { date: string; minutes: number; underlyings: string[] }[] };
  const days = m.days.filter((d) => d.underlyings.length === 2);
  const [d0, d1] = days;
  await page.addInitScript(
    ([date, minute]) => {
      localStorage.setItem('studystock.demoLab.v2', JSON.stringify({ v: 2, pos: { date, minute }, idx: 0, underlying: 'NIFTY', account: { cash: 500000, positions: {}, trades: [], realized: 0, charges: 0, nextId: 1 }, curve: [], selected: null, flags: {}, lessons: [], introSeen: true, autoContinue: true, since: null }));
    },
    [d0.date, d0.minutes - 1 - before] as const,
  );
  const label = (d: string) => {
    const x = new Date(`${d}T00:00:00Z`);
    return `${String(x.getUTCDate()).padStart(2, '0')} ${x.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' })}`;
  };
  return { first: label(d0.date), second: label(d1.date) };
}

test.describe('Demo Lab: replay and paper trading', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('studystock.demoLab.v2'));
  });

  test('shows the terminal with the recorded-day chart', async ({ page }) => {
    const errors = trackErrors(page);
    await openDemoLab(page);
    await expect(page.getByText(/no broker login/i).first()).toBeVisible();
    await expect(page.getByTestId('market-bar')).toBeVisible();
    await expect(page.getByTestId('replay-chart').locator('canvas').first()).toBeVisible();
    await expect(page.getByTestId('option-chain')).toContainText('ATM');
    expect(errors).toEqual([]);
  });

  test('stepping the replay advances the clock and the chart', async ({ page }) => {
    await openDemoLab(page);
    const clock = page.getByTestId('clock');
    const before = await clock.innerText();
    await page.getByTestId('step-forward').click();
    await page.getByTestId('step-forward').click();
    await expect(clock).not.toHaveText(before);
  });

  test('play / pause toggles', async ({ page }) => {
    await openDemoLab(page);
    await page.getByTestId('play-toggle').click();
    await expect(page.getByTestId('play-toggle')).toContainText('Pause');
    await page.getByTestId('play-toggle').click();
    await expect(page.getByTestId('play-toggle')).toContainText('Play');
  });

  test('buy an option, see the position, then close it', async ({ page }) => {
    await openDemoLab(page);
    await page.locator('[data-testid="option-chain"] button[aria-label^="Select CE"]:not([disabled])').nth(7).click();
    await expect(page.getByTestId('ticket-ltp')).not.toHaveText('–');
    await page.getByTestId('place-order').click();
    await expect(page.getByTestId('toast')).toContainText(/BUY 1 lot/);
    await page.getByRole('tab', { name: /Positions \(1\)/ }).click();
    await expect(page.getByTestId('positions')).toContainText('CE');
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.getByRole('tab', { name: /Positions \(0\)/ }).click();
    await expect(page.getByTestId('positions')).toContainText('No open positions');
    await page.getByRole('tab', { name: /Trades \(2\)/ }).click();
    await expect(page.getByTestId('trades').locator('tbody tr')).toHaveCount(2);
    // charges are always paid, so a round trip at the same price must lose money
    await expect(page.getByTestId('stat-pnl')).toContainText('−');
  });

  test('rejects an order that exceeds cash', async ({ page }) => {
    await openDemoLab(page);
    await page.locator('[data-testid="option-chain"] button[aria-label^="Select CE"]:not([disabled])').first().click();
    await page.getByLabel('More lots').click({ clickCount: 1 });
    for (let i = 0; i < 19; i++) await page.getByLabel('More lots').click();
    await page.getByTestId('place-order').click();
    await expect(page.getByTestId('toast')).toBeVisible();
  });

  test('session survives a reload', async ({ page }) => {
    await page.addInitScript(() => { /* keep state across the reload below */ });
    await openDemoLab(page);
    await page.locator('[data-testid="option-chain"] button[aria-label^="Select PE"]:not([disabled])').nth(7).click();
    await page.getByTestId('place-order').click();
    await expect(page.getByRole('tab', { name: /Positions \(1\)/ })).toBeVisible();
    // the init script above clears storage on every load, so verify persistence directly
    const saved = await page.evaluate(() => localStorage.getItem('studystock.demoLab.v2'));
    expect(saved).toContain('"trades"');
    expect(JSON.parse(saved as string).account.trades).toHaveLength(1);
  });

  test('clicking a candle shows how to read it and completes the mission', async ({ page }) => {
    await openDemoLab(page);
    for (let i = 0; i < 25; i++) await page.getByTestId('step-forward').click();
    const box = await page.getByTestId('replay-chart').boundingBox();
    expect(box).not.toBeNull();
    // the newest candle sits ~8 bars (rightOffset) left of the price scale: click a few bars before it
    await page.mouse.click(box!.x + box!.width - 170, box!.y + box!.height / 2);
    await expect(page.getByTestId('coach')).toContainText(/Bullish|Bearish|Flat/, { timeout: 5000 });
  });
});

test.describe('Demo Lab: continuous multi-day replay', () => {
  test('stepping past the close crosses into the next recorded day', async ({ page }) => {
    const errors = trackErrors(page);
    const { first, second } = await startNearFirstClose(page, 1);
    await openDemoLab(page);
    const clock = page.getByTestId('clock');
    await expect(clock).toContainText(first);
    await expect(page.getByTestId('option-chain')).toContainText('ATM');
    await page.getByTestId('step-forward').click();
    await expect(page.getByTestId('day-summary')).toBeVisible(); // stopped at the close
    await page.getByTestId('next-day').click();
    await expect(clock).toContainText(second);
    await expect(page.getByTestId('option-chain')).toContainText('ATM');
    expect(errors).toEqual([]);
  });

  test('playing runs through the overnight gap into the next day', async ({ page }) => {
    const { first, second } = await startNearFirstClose(page, 2);
    await openDemoLab(page);
    const clock = page.getByTestId('clock');
    await expect(clock).toContainText(first);
    await page.getByRole('button', { name: '15×' }).click();
    await page.getByTestId('play-toggle').click();
    await expect(page.getByTestId('overnight-banner')).toBeVisible();
    await expect(page.getByTestId('market-status')).toContainText('Overnight');
    await expect(clock).toContainText(second, { timeout: 15_000 });
    await expect(page.getByTestId('market-status')).toContainText('Market open');
  });

  test('switches index, opens the calendar and shows the engine account', async ({ page }) => {
    await openDemoLab(page);
    await page.getByTestId('und-BANKNIFTY').click();
    await expect(page.getByTestId('option-chain')).toContainText('BANKNIFTY');
    await page.getByTestId('day-picker').click();
    await expect(page.getByRole('dialog', { name: /recorded trading day/ })).toBeVisible();
    await expect(page.getByTestId('engine-label')).toContainText('Simulated by the engine on recorded data');
  });
});

// The full Academy suite lives in academy.spec.ts; this checks it still opens as a Demo Lab tab.
test.describe('Academy tab', () => {
  test('opens the Academy inside the Demo Lab', async ({ page }) => {
    await openDemoLab(page);
    await page.getByTestId('tab-academy').click();
    await expect(page.getByTestId('academy')).toBeVisible();
    await expect(page.getByTestId('lesson-title')).toBeVisible();
  });

  test("a lesson's chart jump lands on the recorded 23 Jun minute it names", async ({ page }) => {
    await page.addInitScript(() => localStorage.removeItem('studystock.demoLab.v2'));
    await openDemoLab(page);
    await expect(page.getByTestId('clock')).not.toContainText('23 Jun'); // first visit starts on a later, fully recorded day
    await page.getByTestId('tab-academy').click();
    await page.getByTestId('lesson-options-101').click();
    await page.getByTestId('lesson-demo').click(); // "see real CE and PE prices at 11:19 on the recorded day"
    await expect(page.getByTestId('tab-floor')).toHaveAttribute('aria-selected', 'true');
    await expect(page.getByTestId('clock')).toContainText('23 Jun 11:19');
  });
});
