import { describe, expect, it } from 'vitest';
import { LOT, PRESETS, buildPreset, expectedPnl, metrics, nearestDte, pnlAt, timeCurves, type StratLeg } from '../strategy';
import { extremes, scenarioGrid, spotLadder } from '../scenario';

const leg = (p: Partial<StratLeg>): StratLeg => ({ id: 1, side: 'BUY', kind: 'CE', strike: 24000, lots: 1, dte: 7, premium: 100, ...p });

describe('strategy maths', () => {
  it('bull call spread: capped profit, capped loss, one breakeven', () => {
    const legs = [leg({ premium: 150 }), leg({ id: 2, side: 'SELL', strike: 24200, premium: 60 })];
    const m = metrics(legs, { spot: 24000, iv: 0.14, elapsed: 0 });
    expect(Math.abs(m.maxProfit - 110 * LOT)).toBeLessThan(LOT * 2);
    expect(Math.abs(m.maxLoss + 90 * LOT)).toBeLessThan(LOT * 2);
    expect(m.breakevens).toHaveLength(1);
    expect(Math.abs(m.breakevens[0] - 24090)).toBeLessThanOrEqual(25);
    expect(m.pop).toBeGreaterThan(0);
    expect(m.pop).toBeLessThan(1);
  });
  it('detects unlimited risk on a short call and two breakevens on a straddle', () => {
    expect(metrics([leg({ side: 'SELL' })], { spot: 24000, iv: 0.14, elapsed: 0 }).maxLoss).toBe(-Infinity);
    const straddle = [leg({}), leg({ id: 2, kind: 'PE', premium: 90 })];
    expect(metrics(straddle, { spot: 24000, iv: 0.14, elapsed: 0 }).breakevens).toHaveLength(2);
  });
  it('every preset builds legs with positive premiums', () => {
    for (const p of PRESETS) {
      const legs = buildPreset(p, 24010, 0.14, 7);
      expect(legs.length).toBe(p.specs.length);
      for (const l of legs) expect(l.premium).toBeGreaterThan(0);
    }
  });
  it('pnlAt at expiry equals intrinsic minus premium', () => {
    expect(pnlAt([leg({})], 24300, 0.14, 7)).toBeCloseTo((300 - 100) * LOT, 6);
    expect(nearestDte([leg({ dte: 5 }), leg({ dte: 9 }), leg({ kind: 'FUT', dte: 0 })])).toBe(5);
  });
  it('time curves converge to the expiry payoff', () => {
    const rows = timeCurves([leg({})], 0.14, 23800, 24200, [0, 7], 4);
    expect(rows).toHaveLength(5);
    expect(rows[4].d1).toBe(Math.round((200 - 100) * LOT));
    expect(rows[4].d0).toBeGreaterThan(rows[4].d1);
  });
  it('a fairly priced option has ~zero risk-neutral expected P&L', () => {
    const legs = buildPreset(PRESETS.find((p) => p.id === 'long-call')!, 24000, 0.14, 14);
    const ev = expectedPnl(legs, 24000, 0.14);
    expect(Math.abs(ev)).toBeLessThan(legs[0].premium * LOT * 0.03);
  });
});

describe('scenario grid', () => {
  it('builds every cell and finds extremes', () => {
    const legs = [leg({ side: 'SELL' }), leg({ id: 2, side: 'SELL', kind: 'PE', premium: 90 })];
    const spots = spotLadder(24000, 0.03, 5);
    expect(spots[0]).toBe(23300);
    const cells = scenarioGrid({ legs, baseIv: 0.14, spots, ivShifts: [-3, 0, 3], days: [0, 3, 7] });
    expect(cells).toHaveLength(5 * 3 * 3);
    const { worst, best } = extremes(cells);
    expect(worst.pnl).toBeLessThan(0);
    expect(best.spot).toBe(24000);
    const at = (s: number) => cells.find((c) => c.spot === 24000 && c.day === 0 && c.ivShift === s)!.pnl;
    expect(at(3)).toBeLessThan(at(-3));
  });
});
