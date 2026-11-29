import { describe, expect, it } from 'vitest';
import { CANDLE_PATTERNS, curvature, followThrough, pivots, scanCandles, trendBefore, wilson, type CandleSignalId } from '../candles';

import { DOWN, EXAMPLES as CASES, FLAT, UP, toCandles as mk, type Row } from '@/features/academy/lib/candleExamples';

const wave = (vals: number[]): Row[] => vals.map((v) => [v - 0.5, v + 1, v - 1, v + 0.5]);

describe('scanCandles: every pattern on a constructed sequence', () => {
  for (const id of Object.keys(CANDLE_PATTERNS) as CandleSignalId[]) {
    it(`detects ${CANDLE_PATTERNS[id].name}`, () => {
      const cs = mk(CASES[id]);
      const hits = scanCandles(cs).filter((s) => s.id === id);
      expect(hits.map((h) => h.at)).toContain(cs.length - 1);
    });
  }
});

describe('context rules', () => {
  it('the same hammer shape means different things in different trends', () => {
    const shape: Row = [148, 151.5, 136, 151];
    expect(scanCandles(mk([...DOWN, shape])).map((s) => s.id)).toContain('hammer');
    expect(scanCandles(mk([...FLAT, [100, 101.2, 92, 101]])).map((s) => s.id)).not.toContain('hammer');
  });
  it('engulfing needs a prior trend', () => {
    const ids = scanCandles(mk([[100, 101, 95, 96], [95, 103, 94, 102]])).map((s) => s.id);
    expect(ids).not.toContain('bullish_engulfing');
  });
  it('minRange skips quiet candles', () => {
    expect(scanCandles(mk([...FLAT, [100, 101.5, 99, 100.1]]), { minRange: 5 }).filter((s) => s.id === 'doji')).toHaveLength(0);
  });
  it('every signal points at candles inside the series', () => {
    const cs = mk([...UP, ...DOWN, ...UP]);
    for (const s of scanCandles(cs)) {
      expect(s.start).toBeGreaterThanOrEqual(0);
      expect(s.at).toBeLessThan(cs.length);
      expect(s.start).toBeLessThanOrEqual(s.at);
    }
  });
});

describe('helpers', () => {
  it('trendBefore', () => {
    expect(trendBefore(mk(UP), 5)).toBe('up');
    expect(trendBefore(mk(DOWN), 5)).toBe('down');
    expect(trendBefore(mk(FLAT), 6)).toBe('flat');
    expect(trendBefore(mk(UP), 1)).toBe('flat');
  });
  it('pivots and curvature', () => {
    const cs = mk(wave([1, 2, 3, 2, 1, 2, 3]));
    expect(pivots(cs, 1)).toEqual({ highs: [2], lows: [4] });
    expect(curvature([0, 3, 4, 3, 0])).toBeLessThan(0);
    expect(curvature([4, 1, 0, 1, 4])).toBeGreaterThan(0);
  });
  it('wilson interval widens with fewer samples', () => {
    const small = wilson(3, 4)!;
    const big = wilson(300, 400)!;
    expect(small.high - small.low).toBeGreaterThan(big.high - big.low);
    expect(wilson(0, 0)).toBeNull();
  });
  it('followThrough counts directional hits and skips the tail', () => {
    const cs = mk([...DOWN, [148, 151.5, 136, 151], [151, 158, 150, 157], [157, 160, 155, 159]]);
    const sig = scanCandles(cs).filter((s) => s.id === 'hammer');
    const rows = followThrough(cs, sig, 2);
    expect(rows[0]).toMatchObject({ id: 'hammer', n: 1, hits: 1, rate: 1 });
    expect(followThrough(cs, sig, 5)).toEqual([]);
  });
});
