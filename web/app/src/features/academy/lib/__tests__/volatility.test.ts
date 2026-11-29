import { describe, expect, it } from 'vitest';
import { expectedMove, linearRegression, logReturns, parkinsonVol, percentile, realisedVol, rollingVol, skewSummary, stdev, vixToDailyMovePct, volCone } from '../volatility';
import { gaussian, mulberry32 } from '../montecarlo';

describe('volatility basics', () => {
  it('log returns, stdev and percentile', () => {
    expect(logReturns([100, 110])[0]).toBeCloseTo(Math.log(1.1), 12);
    expect(stdev([1, 2, 3, 4])).toBeCloseTo(Math.sqrt(5 / 3), 12);
    expect(percentile([1, 2, 3, 4, 5], 0.5)).toBe(3);
    expect(percentile([1, 2], 0.25)).toBe(1.25);
  });
  it('recovers the volatility used to simulate a series', () => {
    const rng = mulberry32(7);
    const sigma = 0.2;
    const ppy = 250;
    const closes = [100];
    for (let i = 0; i < 5000; i++) closes.push(closes[i] * Math.exp((sigma / Math.sqrt(ppy)) * gaussian(rng)));
    expect(realisedVol(closes, ppy)).toBeGreaterThan(0.19);
    expect(realisedVol(closes, ppy)).toBeLessThan(0.21);
  });
  it('parkinson estimator on a constant range', () => {
    const h = Array(10).fill(101);
    const l = Array(10).fill(99);
    expect(parkinsonVol(h, l, 1)).toBeCloseTo(Math.log(101 / 99) / Math.sqrt(4 * Math.LN2), 10);
  });
  it('rolling vol and the cone are ordered and count samples', () => {
    const rng = mulberry32(3);
    const closes = [100];
    for (let i = 0; i < 300; i++) closes.push(closes[i] * Math.exp(0.002 * gaussian(rng)));
    expect(rollingVol(closes, 20, 1)).toHaveLength(300 - 20 + 1);
    const cone = volCone(closes, [5, 20, 60], 1);
    expect(cone).toHaveLength(3);
    for (const row of cone) {
      expect(row.min).toBeLessThanOrEqual(row.p25);
      expect(row.p25).toBeLessThanOrEqual(row.median);
      expect(row.median).toBeLessThanOrEqual(row.p75);
      expect(row.p75).toBeLessThanOrEqual(row.max);
    }
    // Short windows swing more than long ones.
    expect(cone[0].max - cone[0].min).toBeGreaterThan(cone[2].max - cone[2].min);
    expect(volCone(closes.slice(0, 4), [10], 1)).toEqual([]);
  });
});

describe('skew and moves', () => {
  it('regression and skew slope', () => {
    const lr = linearRegression([0, 1, 2], [1, 3, 5]);
    expect(lr.slope).toBeCloseTo(2, 12);
    expect(lr.r2).toBeCloseTo(1, 12);
    const pts = [23500, 23750, 24000, 24250, 24500].map((k, i) => ({ strike: k, iv: 0.18 - i * 0.01 }));
    const s = skewSummary(pts, 24000)!;
    expect(s.atmIv).toBeCloseTo(0.16, 12);
    expect(s.slopePerPct).toBeLessThan(0);
    expect(s.wingSpread).toBeCloseTo(4, 8);
    expect(skewSummary([{ strike: 1, iv: null }], 1)).toBeNull();
  });
  it('expected move and VIX conversion', () => {
    expect(expectedMove(24000, 0.146, 365)).toBeCloseTo(3504, 6);
    expect(vixToDailyMovePct(19.1)).toBeCloseTo(1, 1);
  });
});
