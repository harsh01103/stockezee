import { describe, expect, it } from 'vitest';
import { ema, lineAt, macd, measuredMove, retracements, rsi, sma, stochastic } from '../indicators';

describe('indicators', () => {
  it('sma and ema', () => {
    expect(sma([1, 2, 3, 4], 2)).toEqual([null, 1.5, 2.5, 3.5]);
    const e = ema([1, 2, 3, 4], 2);
    expect(e[1]).toBe(1.5);
    expect(e[2]).toBeCloseTo(3 * (2 / 3) + 1.5 / 3, 12);
  });
  it('rsi is 100 in a straight rise, 0 in a straight fall, ~50 when alternating', () => {
    const up = Array.from({ length: 20 }, (_, i) => 100 + i);
    expect(rsi(up, 14)[19]).toBe(100);
    const down = up.slice().reverse();
    expect(rsi(down, 14)[19]).toBe(0);
    const alt = Array.from({ length: 40 }, (_, i) => 100 + (i % 2));
    expect(Math.abs((rsi(alt, 14)[39] as number) - 50)).toBeLessThan(5);
    expect(rsi([1, 2], 14)).toEqual([null, null]);
  });
  it('stochastic sits at 100 on a close at the high', () => {
    const h = [10, 11, 12, 13];
    const l = [9, 10, 11, 12];
    const c = [9.5, 10.5, 11.5, 13];
    const s = stochastic(h, l, c, 3, 2);
    expect(s.k[3]).toBe(100);
    expect(s.d[3]).toBeCloseTo(((s.k[2] as number) + 100) / 2, 12);
  });
  it('macd turns positive in an uptrend', () => {
    const xs = Array.from({ length: 60 }, (_, i) => 100 + i * 0.5);
    const m = macd(xs);
    expect(m.line[59]).toBeGreaterThan(0);
    expect(m.signal[59]).not.toBeNull();
    expect(m.hist[59]).not.toBeNull();
  });
  it('retracements, measured move and lines', () => {
    const r = retracements(100, 200);
    expect(r.find((x) => x.level === 0.5)!.price).toBe(150);
    expect(r.find((x) => x.level === 0.382)!.price).toBeCloseTo(161.8, 10);
    expect(retracements(200, 100).find((x) => x.level === 0.5)!.price).toBe(150);
    expect(measuredMove(110, 100, 'up')).toBe(120);
    expect(measuredMove(110, 100, 'down')).toBe(90);
    expect(lineAt({ i: 0, p: 10 }, { i: 10, p: 20 }, 5)).toBe(15);
  });
});
