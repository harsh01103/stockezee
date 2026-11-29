import { describe, expect, it } from 'vitest';
import { coveredCall, coveredCallProfitAt, rollCoveredCall, stockProfitAt } from '../coveredCall';

// 500 shares of a ₹1,400 stock, sell the 1,460 call for ₹22 with 30 days left.
const cc = { stockPrice: 1400, strike: 1460, premium: 22, shares: 500, days: 30 };

describe('coveredCall', () => {
  it('computes returns, breakeven and protection', () => {
    const r = coveredCall(cc);
    expect(r.netInvestment).toBe(1378 * 500);
    expect(r.profitIfCalled).toBe((60 + 22) * 500);
    expect(r.profitIfUnchanged).toBe(22 * 500);
    expect(r.returnIfCalled).toBeCloseTo(82 / 1378, 10);
    expect(r.annualisedIfCalled).toBeCloseTo((82 / 1378) * (365 / 30), 10);
    expect(r.breakeven).toBe(1378);
    expect(r.downsideProtection).toBeCloseTo(22 / 1400, 10);
  });
  it('an in-the-money write is called away even if unchanged', () => {
    const r = coveredCall({ ...cc, strike: 1360, premium: 62 });
    expect(r.profitIfUnchanged).toBe(r.profitIfCalled);
    expect(r.profitIfCalled).toBe((1360 - 1400 + 62) * 500);
  });
  it('dividends and costs move the breakeven', () => {
    const r = coveredCall({ ...cc, dividend: 10, costs: 1000 });
    expect(r.breakeven).toBeCloseTo(1400 - 22 - 10 + 2, 10);
  });
  it('caps upside compared with the stock alone', () => {
    expect(coveredCallProfitAt(cc, 1600)).toBe(coveredCallProfitAt(cc, 1460));
    expect(stockProfitAt(cc, 1600)).toBeGreaterThan(coveredCallProfitAt(cc, 1600));
    expect(coveredCallProfitAt(cc, 1300)).toBeGreaterThan(stockProfitAt(cc, 1300));
  });
});

describe('rollCoveredCall', () => {
  it('rolling up costs money and raises the cap', () => {
    const r = rollCoveredCall({ base: cc, buyBack: 50, newStrike: 1520, newPremium: 30, newDays: 30 });
    expect(r.kind).toBe('up');
    expect(r.rollCash).toBe(-20 * 500);
    expect(r.profitIfCalled).toBe((1520 - 1400 + 22 - 50 + 30) * 500);
  });
  it('rolling down and out brings in credit and lowers the breakeven', () => {
    const r = rollCoveredCall({ base: cc, buyBack: 3, newStrike: 1400, newPremium: 40, newDays: 60 });
    expect(r.kind).toBe('down-and-out');
    expect(r.rollCash).toBe(37 * 500);
    expect(r.breakeven).toBe(1400 - (22 - 3 + 40));
  });
  it('rolling out keeps the strike', () => {
    expect(rollCoveredCall({ base: cc, buyBack: 10, newStrike: 1460, newPremium: 28, newDays: 60 }).kind).toBe('out');
  });
});
