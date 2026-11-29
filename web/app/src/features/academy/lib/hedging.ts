/**
 * Portfolio hedging with index derivatives (beta hedging).
 * Approximation used throughout: portfolio % move ≈ beta × index % move (no stock-specific alpha).
 */

export interface Holding {
  name: string;
  /** Market value in ₹. */
  value: number;
  beta: number;
}

/** Value-weighted portfolio beta. */
export function portfolioBeta(holdings: Holding[]): number {
  const total = holdings.reduce((a, h) => a + h.value, 0);
  return total > 0 ? holdings.reduce((a, h) => a + h.value * h.beta, 0) / total : 0;
}

export interface HedgeSizeInput {
  portfolioValue: number;
  beta: number;
  indexLevel: number;
  lotSize: number;
  /** Fraction of the beta exposure to hedge (1 = full hedge). */
  hedgeRatio?: number;
  /** Absolute delta of the hedge instrument per unit (1 for futures, ~0.3–0.5 for puts when delta-hedging). */
  delta?: number;
}

export interface HedgeSize {
  /** ₹ of index exposure the portfolio behaves like. */
  betaExposure: number;
  /** ₹ notional of one lot. */
  notionalPerLot: number;
  lotsExact: number;
  /** Rounded to whole lots (nearest). */
  lots: number;
}

export function hedgeLots(i: HedgeSizeInput): HedgeSize {
  const betaExposure = i.portfolioValue * i.beta * (i.hedgeRatio ?? 1);
  const notionalPerLot = i.indexLevel * i.lotSize;
  const lotsExact = betaExposure / (notionalPerLot * (i.delta ?? 1));
  return { betaExposure, notionalPerLot, lotsExact, lots: Math.max(0, Math.round(lotsExact)) };
}

export interface HedgeScenarioInput {
  portfolioValue: number;
  beta: number;
  indexLevel: number;
  lotSize: number;
  lots: number;
  /** Index % move to expiry (−0.1 = −10 %). */
  indexMove: number;
  instrument: 'futures' | 'put' | 'collar' | 'none';
  /** Put strike and premium paid per unit (put and collar). */
  putStrike?: number;
  putPremium?: number;
  /** Call strike and premium received per unit (collar). */
  callStrike?: number;
  callPremium?: number;
  /** Futures basis paid over spot, per unit (futures only). */
  futuresPremium?: number;
}

export interface HedgeScenario {
  indexAtExpiry: number;
  portfolioPnl: number;
  hedgePnl: number;
  net: number;
}

export function hedgeScenario(i: HedgeScenarioInput): HedgeScenario {
  const indexAtExpiry = i.indexLevel * (1 + i.indexMove);
  const portfolioPnl = i.portfolioValue * i.beta * i.indexMove;
  const units = i.lots * i.lotSize;
  let hedgePnl = 0;
  if (i.instrument === 'futures') {
    const entry = i.indexLevel + (i.futuresPremium ?? 0);
    hedgePnl = (entry - indexAtExpiry) * units; // short futures
  } else if (i.instrument === 'put' || i.instrument === 'collar') {
    const k = i.putStrike ?? i.indexLevel;
    hedgePnl = (Math.max(0, k - indexAtExpiry) - (i.putPremium ?? 0)) * units;
    if (i.instrument === 'collar') {
      const kc = i.callStrike ?? i.indexLevel * 1.05;
      hedgePnl += ((i.callPremium ?? 0) - Math.max(0, indexAtExpiry - kc)) * units;
    }
  }
  return { indexAtExpiry, portfolioPnl, hedgePnl, net: portfolioPnl + hedgePnl };
}

/** Annualised cost of a rolling put hedge as % of the portfolio (premium × lots × rolls per year). */
export function annualHedgeCost(premiumPerUnit: number, lots: number, lotSize: number, rollsPerYear: number, portfolioValue: number): number {
  return portfolioValue > 0 ? (premiumPerUnit * lots * lotSize * rollsPerYear) / portfolioValue : 0;
}
