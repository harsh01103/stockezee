import { describe, expect, it } from 'vitest';
import { boxSpread, conversion, impliedForward, median, parityGap, reversal, scanBoxes, scanParity } from '../arbitrage';
import { bsPrice } from '@/features/demo/lib/blackScholes';

const r = 0.065;
const T = 7 / 365;

describe('conversion and reversal', () => {
  it('fair BS prices leave no conversion profit (spot, no dividends)', () => {
    const S = 24000;
    const K = 24100;
    const c = bsPrice(S, K, T, r, 0.14, 'CE');
    const p = bsPrice(S, K, T, r, 0.14, 'PE');
    expect(conversion({ underlying: S, call: c, put: p, strike: K, rate: r, years: T }).profit).toBeCloseTo(0, 6);
    expect(reversal({ underlying: S, call: c, put: p, strike: K, rate: r, years: T }).profit).toBeCloseTo(0, 6);
    expect(parityGap(S, K, c, p, r, T)).toBeCloseTo(0, 6);
  });
  it('a rich call makes the conversion profitable and the reversal lose', () => {
    const base = { underlying: 24000, call: 200, put: 280, strike: 24100, rate: 0, years: T };
    // K − S − P + C = 100 − 80 = 20 per unit at zero rates.
    expect(conversion(base).profit).toBeCloseTo(20, 10);
    expect(reversal(base).profit).toBeCloseTo(-20, 10);
    expect(conversion({ ...base, costs: 25 }).profit).toBeCloseTo(-5, 10);
  });
  it('futures-based conversion has no carry on the underlying', () => {
    const res = conversion({ underlying: 24050, call: 150, put: 100, strike: 24000, rate: 0, years: T, useFutures: true });
    expect(res.profit).toBeCloseTo(0, 10);
  });
});

describe('box spreads', () => {
  it('fair box costs the discounted width and implies the risk-free rate', () => {
    const S = 24000;
    const [k1, k2] = [23900, 24100];
    const px = (k: number, kind: 'CE' | 'PE') => bsPrice(S, k, T, r, 0.15, kind);
    const b = boxSpread({ lowStrike: k1, highStrike: k2, callLow: px(k1, 'CE'), callHigh: px(k2, 'CE'), putLow: px(k1, 'PE'), putHigh: px(k2, 'PE'), rate: r, years: T });
    expect(b.cost).toBeCloseTo(200 * Math.exp(-r * T), 6);
    expect(b.buyEdge).toBeCloseTo(0, 6);
    expect(b.impliedRate!).toBeCloseTo(r, 6);
  });
  it('detects a cheap box', () => {
    const b = boxSpread({ lowStrike: 100, highStrike: 110, callLow: 6, callHigh: 1, putLow: 1, putHigh: 4, rate: 0, years: 0.1 });
    expect(b.cost).toBe(8);
    expect(b.buyEdge).toBe(2);
    expect(b.sellEdge).toBe(-2);
  });
});

describe('chain scanners', () => {
  it('implied forward and median', () => {
    expect(impliedForward(24000, 120, 100, 0, T)).toBe(24020);
    expect(median([3, 1, 2])).toBe(2);
    expect(median([4, 1, 2, 3])).toBe(2.5);
  });
  it('flags the strike that is out of line', () => {
    const F = 24030;
    const quotes = [23900, 24000, 24100, 24200].map((k) => ({ strike: k, call: Math.max(F - k, 0) + 40, put: Math.max(k - F, 0) + 40 }));
    quotes[2] = { ...quotes[2], call: quotes[2].call + 15 };
    const rows = scanParity(quotes, 0, T, 5);
    expect(rows.find((x) => x.strike === 24100)!.signal).toBe('conversion');
    expect(rows.find((x) => x.strike === 23900)!.signal).toBe('none');
  });
  it('scans boxes and ignores missing quotes', () => {
    const quotes = [
      { strike: 100, call: 6, put: 1 },
      { strike: 110, call: 1, put: 4 },
      { strike: 120, call: null, put: 9 },
    ];
    const boxes = scanBoxes(quotes, 0, 0.1, 0);
    expect(boxes).toHaveLength(1);
    expect(boxes[0].buyEdge).toBe(2);
  });
});
