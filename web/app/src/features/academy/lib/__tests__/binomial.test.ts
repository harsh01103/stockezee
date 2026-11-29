import { describe, expect, it } from 'vitest';
import { bsPrice } from '@/features/demo/lib/blackScholes';
import { binomialPrice, earlyExercisePremium } from '../binomial';

const base = { spot: 24000, strike: 24000, years: 30 / 365, rate: 0.065, sigma: 0.15 };

describe('binomialPrice', () => {
  it('prices a one-step call by hand', () => {
    const r = binomialPrice({ spot: 100, strike: 100, years: 1, rate: 0.05, sigma: 0.2, steps: 1, kind: 'CE' });
    const u = Math.exp(0.2);
    const d = 1 / u;
    const p = (Math.exp(0.05) - d) / (u - d);
    expect(r.price).toBeCloseTo(Math.exp(-0.05) * p * (100 * u - 100), 10);
    expect(r.nodes[1]).toHaveLength(2);
    expect(r.nodes[0][0].spot).toBe(100);
  });
  it('converges to Black-Scholes for European calls and puts', () => {
    for (const kind of ['CE', 'PE'] as const) {
      const tree = binomialPrice({ ...base, steps: 400, kind }).price;
      const bs = bsPrice(base.spot, base.strike, base.years, base.rate, base.sigma, kind);
      expect(Math.abs(tree - bs) / bs).toBeLessThan(0.005);
    }
  });
  it('an American call without dividends equals the European call', () => {
    const am = binomialPrice({ ...base, steps: 200, kind: 'CE', style: 'american' });
    const eu = binomialPrice({ ...base, steps: 200, kind: 'CE' });
    expect(am.price).toBeCloseTo(eu.price, 8);
    expect(am.firstExerciseStep).toBeNull();
  });
  it('a deep ITM American put is worth more than its European twin and flags exercise', () => {
    const inp = { ...base, strike: 30000, years: 1, steps: 100, kind: 'PE' as const };
    expect(earlyExercisePremium(inp)).toBeGreaterThan(0);
    const small = binomialPrice({ ...inp, steps: 6, style: 'american' });
    expect(small.nodes.flat().some((n) => n.exercise)).toBe(true);
  });
  it('a dividend makes early exercise of a deep ITM call worthwhile', () => {
    const inp = { spot: 100, strike: 60, years: 1, rate: 0.05, sigma: 0.2, steps: 100, kind: 'CE' as const, dividendYield: 0.08 };
    expect(earlyExercisePremium(inp)).toBeGreaterThan(0);
  });
  it('drops node storage for big trees and handles expiry', () => {
    expect(binomialPrice({ ...base, steps: 50, kind: 'CE' }).nodes).toEqual([]);
    expect(binomialPrice({ ...base, years: 0, steps: 5, kind: 'PE', strike: 24100 }).price).toBe(100);
  });
});
