import { describe, expect, it } from 'vitest';
import { annualHedgeCost, hedgeLots, hedgeScenario, portfolioBeta } from '../hedging';

describe('hedging', () => {
  it('value-weighted beta', () => {
    expect(portfolioBeta([{ name: 'A', value: 600000, beta: 1.2 }, { name: 'B', value: 400000, beta: 0.7 }])).toBeCloseTo(1.0, 12);
    expect(portfolioBeta([])).toBe(0);
  });
  it('lots needed for a futures hedge', () => {
    const h = hedgeLots({ portfolioValue: 3_000_000, beta: 1.3, indexLevel: 24000, lotSize: 65 });
    expect(h.betaExposure).toBe(3_900_000);
    expect(h.notionalPerLot).toBe(1_560_000);
    expect(h.lotsExact).toBeCloseTo(2.5, 10);
    expect(h.lots).toBe(3);
    expect(hedgeLots({ portfolioValue: 3_000_000, beta: 1.3, indexLevel: 24000, lotSize: 65, delta: 0.5 }).lotsExact).toBeCloseTo(5, 10);
  });
  it('a full futures hedge neutralises the beta move', () => {
    const s = hedgeScenario({ portfolioValue: 1_560_000, beta: 1, indexLevel: 24000, lotSize: 65, lots: 1, indexMove: -0.1, instrument: 'futures' });
    expect(s.portfolioPnl).toBeCloseTo(-156000, 6);
    expect(s.hedgePnl).toBeCloseTo(156000, 6);
    expect(s.net).toBeCloseTo(0, 6);
  });
  it('puts cap the loss but cost the premium in a rally', () => {
    const base = { portfolioValue: 1_560_000, beta: 1, indexLevel: 24000, lotSize: 65, lots: 1, instrument: 'put' as const, putStrike: 23500, putPremium: 150 };
    const crash = hedgeScenario({ ...base, indexMove: -0.2 });
    const crash2 = hedgeScenario({ ...base, indexMove: -0.3 });
    expect(crash.net).toBeCloseTo(crash2.net, 6);
    expect(hedgeScenario({ ...base, indexMove: 0.05 }).hedgePnl).toBe(-150 * 65);
  });
  it('collar gives up the upside above the call', () => {
    const c = hedgeScenario({ portfolioValue: 1_560_000, beta: 1, indexLevel: 24000, lotSize: 65, lots: 1, indexMove: 0.1, instrument: 'collar', putStrike: 23500, putPremium: 150, callStrike: 25000, callPremium: 120 });
    expect(c.hedgePnl).toBeCloseTo((-150 + 120 - (26400 - 25000)) * 65, 6);
  });
  it('annual cost', () => {
    expect(annualHedgeCost(100, 2, 65, 12, 3_120_000)).toBeCloseTo(0.05, 10);
  });
});
