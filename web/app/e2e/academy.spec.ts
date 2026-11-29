import { expect, test, type Page } from '@playwright/test';
import { seedAuth, trackErrors } from './helpers';

const PARTS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8', 'p9', 'p10', 'p11', 'p12', 'p13'];

async function openAcademy(page: Page) {
  await seedAuth(page);
  await page.goto('/#/academy');
  await expect(page.getByTestId('academy')).toBeVisible();
}

/** Expands every part in the sidebar and returns the lesson ids in course order. */
async function expandAll(page: Page): Promise<string[]> {
  for (const p of PARTS) {
    const toggle = page.getByTestId(`part-${p}`);
    if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
  }
  const ids = await page.locator('nav[aria-label="Course parts and lessons"] [data-testid^="lesson-"]').evaluateAll((els) => els.map((e) => e.getAttribute('data-testid')!.slice('lesson-'.length)));
  return ids;
}

test.describe('Academy', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.removeItem('studystock.academy.v2');
      localStorage.removeItem('studystock.academy.v3');
    });
  });

  test('opens every part and its first lesson', async ({ page }) => {
    const errors = trackErrors(page);
    await openAcademy(page);
    for (const p of PARTS) {
      const toggle = page.getByTestId(`part-${p}`);
      if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      const first = toggle.locator('xpath=following-sibling::ul[1]').locator('[data-testid^="lesson-"]').first();
      const title = (await first.locator('span span').first().innerText()).trim();
      await first.click();
      await expect(page.getByTestId('lesson-title')).toHaveText(title);
      await expect(page.getByTestId('lesson-body')).toContainText(`Part ${PARTS.indexOf(p) + 1}`);
    }
    expect(errors).toEqual([]);
  });

  test('every lesson renders in full with its mistakes and quiz', async ({ page }) => {
    test.setTimeout(300_000);
    const errors = trackErrors(page);
    await openAcademy(page);
    const ids = await expandAll(page);
    expect(ids.length).toBeGreaterThanOrEqual(90);
    for (const id of ids) {
      await page.getByTestId(`lesson-${id}`).click();
      await page.getByRole('button', { name: 'Read all' }).click();
      await expect(page.getByTestId('mistakes'), id).toBeVisible();
      await page.getByTestId('step-quiz').click();
      await expect(page.getByTestId('quiz'), id).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('a passed quiz completes the lesson and is saved', async ({ page }) => {
    await openAcademy(page);
    await expect(page.getByTestId('progress-count')).toHaveText(/^0\/\d+ done$/);
    await page.getByTestId('step-quiz').click();
    await page.getByTestId('mark-done').click();
    await expect(page.getByTestId('progress-count')).toHaveText(/^1\/\d+ done$/);
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('studystock.academy.v3') ?? '{}'));
    expect(saved.v).toBe(3);
    expect(saved.done).toContain('derivatives');
  });

  test('migrates progress saved by the old course', async ({ page }) => {
    await page.addInitScript(() => {
      localStorage.setItem('studystock.academy.v2', JSON.stringify({ done: ['derivatives', 'candles', 'final-exam'], scores: { derivatives: 3 }, at: 'options-101' }));
    });
    await openAcademy(page);
    await expect(page.getByTestId('progress-count')).toHaveText(/^2\/\d+ done$/);
    await expect(page.getByTestId('lesson-title')).toHaveText('Calls, puts and the four basic positions');
  });

  test('stepper reaches the common mistakes step before the quiz', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('lesson-contract-specs').click();
    for (let i = 0; i < 3; i++) await page.getByTestId('next-step').click();
    await expect(page.getByTestId('mistakes')).toContainText('lot size');
    await page.getByTestId('next-step').click();
    await expect(page.getByTestId('quiz')).toBeVisible();
  });

  test('search finds lessons, terms and tools', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('academy-search').fill('covered call');
    const results = page.getByTestId('search-results');
    await expect(results).toContainText('Covered calls: income on shares you own');
    await results.getByRole('button', { name: /Covered calls: income on shares you own/ }).click();
    await expect(page.getByTestId('lesson-title')).toHaveText('Covered calls: income on shares you own');
    await page.getByTestId('academy-search').fill('box spread');
    await expect(page.getByTestId('search-results')).toContainText('Box spreads');
  });

  test('glossary search filters terms', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('nav-glossary').click();
    await page.getByLabel('Search glossary').fill('theta');
    await expect(page.getByTestId('glossary')).toContainText('one day passes');
    await expect(page.getByTestId('glossary')).not.toContainText('Strike interval');
  });

  test('every tool in the toolbox renders', async ({ page }) => {
    const errors = trackErrors(page);
    await openAcademy(page);
    await page.getByTestId('nav-tools').click();
    const tools: [string, string][] = [
      ['strategy-builder', 'strategy-builder'], ['binomial-tree', 'binomial-tree'], ['covered-call', 'covered-call-calc'], ['roll-simulator', 'roll-simulator'],
      ['arbitrage-checker', 'arbitrage-checker'], ['conversion-calc', 'conversion-calc'], ['vol-cone', 'vol-cone'], ['skew-viewer', 'skew-viewer'], ['vix', 'vix-calc'],
      ['scenario-grid', 'scenario-grid'], ['monte-carlo', 'monte-carlo'], ['hedge-calculator', 'hedge-calculator'], ['probability', 'probability-calc'], ['iv-solver', 'iv-solver'],
      ['fair-value', 'fair-value'], ['candle-builder', 'candle-builder-pro'], ['pattern-explorer', 'pattern-explorer'], ['spot-pattern', 'spot-pattern'], ['pattern-stats', 'pattern-stats'], ['western-tools', 'western-tools'],
    ];
    for (const [tool, widget] of tools) {
      await page.getByTestId(`tool-${tool}`).click();
      await expect(page.getByTestId(widget), tool).toBeVisible();
    }
    expect(errors).toEqual([]);
  });

  test('strategy builder shows an iron condor with defined risk', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('nav-tools').click();
    await page.getByTestId('strategy-builder').getByRole('button', { name: 'Iron condor' }).click();
    await expect(page.getByTestId('strategy-metrics')).toContainText('Net credit');
    await expect(page.getByTestId('strategy-metrics')).not.toContainText('Unlimited');
  });

  test('candle builder recognises a hammer after a fall', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('nav-tools').click();
    await page.getByTestId('tool-candle-builder').click();
    await expect(page.getByTestId('builder-result')).toContainText('Hammer');
    await page.getByTestId('candle-builder-pro').getByRole('button', { name: 'After a rise' }).click();
    await expect(page.getByTestId('builder-result')).toContainText('Hanging man');
  });

  test('spot-the-pattern drill scores an answer', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('nav-tools').click();
    await page.getByTestId('tool-spot-pattern').click();
    await page.getByTestId('spot-o0').click();
    await expect(page.getByTestId('spot-score')).toHaveText(/^[01]\/1$/);
    await page.getByTestId('spot-next').click();
    await expect(page.getByTestId('spot-o0')).toBeEnabled();
  });

  test('payoff explorer updates breakeven when the type changes', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('lesson-options-101').click();
    await page.getByTestId('next-step').click();
    const ex = page.getByTestId('payoff-explorer');
    await expect(ex).toContainText('24120');
    await ex.getByRole('button', { name: 'Put (PE)' }).click();
    await expect(ex).toContainText('23880');
  });

  test('part exams and the final exam can be taken', async ({ page }) => {
    await openAcademy(page);
    await page.getByTestId('part-exam-p1').click();
    const exam = page.getByTestId('exam');
    const n = await exam.locator('fieldset').count();
    expect(n).toBeGreaterThanOrEqual(10);
    for (let i = 0; i < n; i++) await page.getByTestId(`q${i}-o0`).click();
    await expect(page.getByTestId('exam-result')).toBeVisible();
    await page.getByTestId('nav-final').click();
    await expect(page.getByTestId('exam-view')).toContainText('Final certification exam');
    expect(await page.getByTestId('exam').locator('fieldset').count()).toBe(26);
  });
});
