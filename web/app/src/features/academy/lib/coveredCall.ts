/**
 * Covered-call arithmetic (cash basis: the stock is bought outright, no margin).
 * All results are for the whole position (`shares` units). Returns are decimals.
 */

export interface CoveredCallInput {
  /** Price paid per share. */
  stockPrice: number;
  strike: number;
  /** Premium received per share for the call sold. */
  premium: number;
  shares: number;
  /** Days until the call expires. */
  days: number;
  /** Dividend per share expected before expiry. */
  dividend?: number;
  /** Total brokerage + taxes for the whole position (₹). */
  costs?: number;
}

export interface CoveredCallResult {
  netInvestment: number;
  /** Profit if the stock finishes at or above the strike (shares are called away). */
  profitIfCalled: number;
  /** Profit if the stock finishes exactly where it was bought. */
  profitIfUnchanged: number;
  returnIfCalled: number;
  returnIfUnchanged: number;
  annualisedIfCalled: number;
  annualisedIfUnchanged: number;
  /** Stock price at expiry where the position breaks even. */
  breakeven: number;
  /** How far (as a fraction of the purchase price) the stock can fall before a loss. */
  downsideProtection: number;
}

/** Profit of the covered call if the stock is at `x` on expiry day. */
export function coveredCallProfitAt(i: CoveredCallInput, x: number): number {
  const div = i.dividend ?? 0;
  return (Math.min(x, i.strike) - i.stockPrice + i.premium + div) * i.shares - (i.costs ?? 0);
}

/** Profit of simply owning the stock at `x` (for comparison). */
export function stockProfitAt(i: CoveredCallInput, x: number): number {
  return (x - i.stockPrice + (i.dividend ?? 0)) * i.shares;
}

const annualise = (r: number, days: number) => (days > 0 ? (r * 365) / days : 0);

export function coveredCall(i: CoveredCallInput): CoveredCallResult {
  const netInvestment = (i.stockPrice - i.premium) * i.shares + (i.costs ?? 0);
  // Any finish at or above the strike gives the same result: the shares are delivered at the strike.
  const profitIfCalled = coveredCallProfitAt(i, i.strike);
  const profitIfUnchanged = coveredCallProfitAt(i, i.stockPrice);
  const returnIfCalled = profitIfCalled / netInvestment;
  const returnIfUnchanged = profitIfUnchanged / netInvestment;
  const breakeven = i.stockPrice - i.premium - (i.dividend ?? 0) + (i.costs ?? 0) / i.shares;
  return {
    netInvestment,
    profitIfCalled,
    profitIfUnchanged,
    returnIfCalled,
    returnIfUnchanged,
    annualisedIfCalled: annualise(returnIfCalled, i.days),
    annualisedIfUnchanged: annualise(returnIfUnchanged, i.days),
    breakeven,
    downsideProtection: (i.stockPrice - breakeven) / i.stockPrice,
  };
}

export type RollKind = 'up' | 'down' | 'out' | 'up-and-out' | 'down-and-out';

export interface RollInput {
  /** Original covered call. */
  base: CoveredCallInput;
  /** Cost per share to buy back the call that is currently short. */
  buyBack: number;
  /** Strike of the new call that is sold. */
  newStrike: number;
  /** Premium per share received for the new call. */
  newPremium: number;
  /** Days to the new call's expiry, counted from today. */
  newDays: number;
  /** Extra costs for the two roll trades (₹, whole position). */
  rollCosts?: number;
}

export interface RollResult {
  /** Cash in (+) or out (−) from the roll itself, whole position. */
  rollCash: number;
  /** Premium collected net of buy-backs since the stock was bought, per share. */
  netPremiumPerShare: number;
  breakeven: number;
  /** Profit if the new call is exercised. */
  profitIfCalled: number;
  /** Profit at a given stock price on the new expiry. */
  profitAt: (x: number) => number;
  kind: RollKind;
}

export function rollCoveredCall(r: RollInput): RollResult {
  const b = r.base;
  const costs = (b.costs ?? 0) + (r.rollCosts ?? 0);
  const netPremiumPerShare = b.premium - r.buyBack + r.newPremium;
  const rollCash = (r.newPremium - r.buyBack) * b.shares - (r.rollCosts ?? 0);
  const profitAt = (x: number) => (Math.min(x, r.newStrike) - b.stockPrice + netPremiumPerShare + (b.dividend ?? 0)) * b.shares - costs;
  const longer = r.newDays > b.days;
  const kind: RollKind = r.newStrike > b.strike ? (longer ? 'up-and-out' : 'up') : r.newStrike < b.strike ? (longer ? 'down-and-out' : 'down') : 'out';
  return {
    rollCash,
    netPremiumPerShare,
    breakeven: b.stockPrice - netPremiumPerShare - (b.dividend ?? 0) + costs / b.shares,
    profitIfCalled: profitAt(r.newStrike),
    profitAt,
    kind,
  };
}
