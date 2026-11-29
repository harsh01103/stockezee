import { describe, expect, it } from 'vitest';
import { aggregate, classify, detectPatterns, type Candle } from '../candles';

let n = 0;
const c = (open: number, high: number, low: number, close: number): Candle => ({ i: n++, label: `10:${String(n).padStart(2, '0')}`, open, high, low, close });

describe('aggregate', () => {
  it('merges candles using first open, last close, and extremes', () => {
    const src = [c(10, 12, 9, 11), c(11, 15, 10, 14), c(14, 14.5, 8, 9), c(9, 10, 7, 8)];
    const out = aggregate(src, 2);
    expect(out).toHaveLength(2);
    expect(out[0]).toMatchObject({ open: 10, high: 15, low: 9, close: 14 });
    expect(out[1]).toMatchObject({ open: 14, high: 14.5, low: 7, close: 8 });
  });
  it('is the identity for size 1 and handles a short tail', () => {
    const src = [c(1, 2, 0, 1.5), c(1.5, 3, 1, 2), c(2, 2.5, 1.5, 2.2)];
    expect(aggregate(src, 1)).toBe(src);
    expect(aggregate(src, 2)).toHaveLength(2);
  });
});

describe('classify', () => {
  it('detects a doji', () => {
    expect(classify([c(100, 105, 95, 100.2)], 0)).toBe('doji');
  });
  it('detects a hammer (long lower wick, small body on top)', () => {
    expect(classify([c(100, 100.6, 94, 100.5)], 0)).toBe('hammer');
  });
  it('detects a shooting star (long upper wick, small body at bottom)', () => {
    expect(classify([c(100.5, 107, 99.9, 100)], 0)).toBe('shooting_star');
  });
  it('detects marubozu candles', () => {
    expect(classify([c(100, 110.2, 99.9, 110)], 0)).toBe('marubozu_bull');
    expect(classify([c(110, 110.1, 99.8, 100)], 0)).toBe('marubozu_bear');
  });
  it('detects bullish and bearish engulfing', () => {
    expect(classify([c(105, 105.5, 101.5, 102), c(101, 107, 100, 106)], 1)).toBe('bullish_engulfing');
    expect(classify([c(102, 106, 101.5, 105), c(106, 106.5, 100, 101)], 1)).toBe('bearish_engulfing');
  });
  it('returns null for an ordinary candle and for flat candles', () => {
    expect(classify([c(100, 104, 98, 102)], 0)).toBeNull();
    expect(classify([c(100, 100, 100, 100)], 0)).toBeNull();
  });
});

describe('detectPatterns', () => {
  it('skips candles smaller than minRange', () => {
    const series = [c(100, 100.5, 99.9, 100.02), c(100, 105, 95, 100.2)];
    expect(detectPatterns(series, 0).map((h) => h.key)).toEqual(['doji', 'doji']);
    expect(detectPatterns(series, 5).map((h) => h.at)).toEqual([1]);
  });
  it('attaches a bias and an explanation', () => {
    const [hit] = detectPatterns([c(100, 100.6, 94, 100.5)]);
    expect(hit.bias).toBe('bullish');
    expect(hit.explain.length).toBeGreaterThan(10);
  });
});
