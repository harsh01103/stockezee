/** Multi-leg option strategy maths for the Academy (pricing reuses the project's Black-Scholes engine). */
import { bsGreeks, bsPrice, intrinsicValue, normCdf, type Greeks } from '@/features/demo/lib/blackScholes';

export const LOT = 65;
export const R = 0.065;
export const STEP = 50;

export type LegKind = 'CE' | 'PE' | 'FUT';
export interface StratLeg {
  id: number;
  side: 'BUY' | 'SELL';
  kind: LegKind;
  strike: number;
  lots: number;
  /** Days to this leg's expiry (calendar spreads use two expiries). */
  dte: number;
  /** Entry price per unit. */
  premium: number;
}

export interface Market {
  spot: number;
  iv: number;
  /** Days that pass before the "evaluation" date of the T+n curve. */
  elapsed: number;
}

const sign = (l: StratLeg) => (l.side === 'BUY' ? 1 : -1);

export function theoPremium(kind: LegKind, spot: number, strike: number, dte: number, iv: number): number {
  if (kind === 'FUT') return +spot.toFixed(2);
  return +Math.max(0.05, bsPrice(spot, strike, dte / 365, R, iv, kind)).toFixed(2);
}

/** Value per unit of one leg when the underlying is at `s` and `daysLeft` remain for it. */
function legValue(l: StratLeg, s: number, daysLeft: number, iv: number): number {
  if (l.kind === 'FUT') return s;
  if (daysLeft <= 0) return intrinsicValue(s, l.strike, l.kind);
  return bsPrice(s, l.strike, daysLeft / 365, R, iv, l.kind);
}

/** P&L (₹) of all legs at the nearest expiry, and after `elapsed` days. */
export function strategyPnl(legs: StratLeg[], s: number, iv: number, elapsed: number) {
  const nearest = Math.min(...legs.filter((l) => l.kind !== 'FUT').map((l) => l.dte), Infinity);
  let atExpiry = 0;
  let atT = 0;
  for (const l of legs) {
    const units = sign(l) * l.lots * LOT;
    const dExp = Number.isFinite(nearest) ? l.dte - nearest : 0;
    atExpiry += (legValue(l, s, dExp, iv) - l.premium) * units;
    atT += (legValue(l, s, Math.max(0, l.dte - elapsed), iv) - l.premium) * units;
  }
  return { atExpiry, atT };
}

export function curve(legs: StratLeg[], m: Market, lo: number, hi: number, n = 160) {
  const out: { s: number; expiry: number; t: number }[] = [];
  for (let k = 0; k <= n; k++) {
    const s = lo + ((hi - lo) * k) / n;
    const { atExpiry, atT } = strategyPnl(legs, s, m.iv, m.elapsed);
    out.push({ s: Math.round(s), expiry: Math.round(atExpiry), t: Math.round(atT) });
  }
  return out;
}

export function netPremium(legs: StratLeg[]) {
  return legs.filter((l) => l.kind !== 'FUT').reduce((a, l) => a - sign(l) * l.premium * l.lots * LOT, 0);
}

export function netGreeks(legs: StratLeg[], spot: number, iv: number): Greeks {
  return legs.reduce<Greeks>(
    (a, l) => {
      const u = sign(l) * l.lots * LOT;
      if (l.kind === 'FUT') return { ...a, delta: a.delta + u };
      const g = bsGreeks(spot, l.strike, l.dte / 365, R, iv, l.kind);
      return { delta: a.delta + g.delta * u, gamma: a.gamma + g.gamma * u, theta: a.theta + g.theta * u, vega: a.vega + g.vega * u };
    },
    { delta: 0, gamma: 0, theta: 0, vega: 0 },
  );
}

/** Max profit / loss over a wide range (with unlimited detection from the tail slopes), breakevens and probability of profit. */
export function metrics(legs: StratLeg[], m: Market) {
  const lo = m.spot * 0.5;
  const hi = m.spot * 1.5;
  const c = curve(legs, m, lo, hi, 600);
  const vals = c.map((p) => p.expiry);
  const slopeHi = vals[vals.length - 1] - vals[vals.length - 2];
  const slopeLo = vals[0] - vals[1];
  const maxProfit = slopeHi > 0.5 || slopeLo > 0.5 ? Infinity : Math.max(...vals);
  const maxLoss = slopeHi < -0.5 || slopeLo < -0.5 ? -Infinity : Math.min(...vals);
  const be: number[] = [];
  for (let i = 1; i < c.length; i++) {
    const a = c[i - 1];
    const b = c[i];
    if ((a.expiry < 0 && b.expiry >= 0) || (a.expiry >= 0 && b.expiry < 0)) be.push(Math.round(a.s + ((b.s - a.s) * -a.expiry) / (b.expiry - a.expiry || 1)));
  }
  // Probability of profit under a lognormal distribution with the chosen IV to the nearest expiry.
  const days = Math.min(...legs.filter((l) => l.kind !== 'FUT').map((l) => l.dte), 30);
  const t = Math.max(days, 0.25) / 365;
  const sd = m.iv * Math.sqrt(t);
  let pop = 0;
  for (let i = 1; i < c.length; i++) {
    if (c[i].expiry > 0) {
      const z1 = (Math.log(c[i - 1].s / m.spot) + 0.5 * sd * sd) / sd;
      const z2 = (Math.log(c[i].s / m.spot) + 0.5 * sd * sd) / sd;
      pop += normCdf(z2) - normCdf(z1);
    }
  }
  return { maxProfit, maxLoss, breakevens: [...new Set(be)], pop: Math.min(1, Math.max(0, pop)) };
}

export const atmOf = (spot: number) => Math.round(spot / STEP) * STEP;

type Spec = [side: 'BUY' | 'SELL', kind: LegKind, offset: number, lots?: number, dte?: number];

export interface Preset {
  id: string;
  name: string;
  group: 'Bullish' | 'Bearish' | 'Neutral' | 'Volatile' | 'Hedging';
  view: string;
  specs: Spec[];
}

export const PRESETS: Preset[] = [
  { id: 'long-call', name: 'Long call', group: 'Bullish', view: 'Expect a strong rise. Risk limited to premium.', specs: [['BUY', 'CE', 0]] },
  { id: 'short-put', name: 'Short put', group: 'Bullish', view: 'Expect the market not to fall. Collect premium; large downside risk.', specs: [['SELL', 'PE', -1]] },
  { id: 'bull-call', name: 'Bull call spread', group: 'Bullish', view: 'Moderately bullish, cheaper than a long call, capped profit.', specs: [['BUY', 'CE', 0], ['SELL', 'CE', 2]] },
  { id: 'bull-put', name: 'Bull put spread', group: 'Bullish', view: 'Mildly bullish credit spread with defined risk.', specs: [['SELL', 'PE', 0], ['BUY', 'PE', -2]] },
  { id: 'call-ratio', name: 'Call ratio spread (1×2)', group: 'Bullish', view: 'Mild rise to the short strike is ideal; a big rally is dangerous.', specs: [['BUY', 'CE', 0], ['SELL', 'CE', 2, 2]] },
  { id: 'synthetic-long', name: 'Synthetic long', group: 'Bullish', view: 'Long call + short put behaves like owning the index.', specs: [['BUY', 'CE', 0], ['SELL', 'PE', 0]] },
  { id: 'long-put', name: 'Long put', group: 'Bearish', view: 'Expect a strong fall. Risk limited to premium.', specs: [['BUY', 'PE', 0]] },
  { id: 'short-call', name: 'Short call', group: 'Bearish', view: 'Expect the market not to rise. Unlimited upside risk.', specs: [['SELL', 'CE', 1]] },
  { id: 'bear-put', name: 'Bear put spread', group: 'Bearish', view: 'Moderately bearish debit spread.', specs: [['BUY', 'PE', 0], ['SELL', 'PE', -2]] },
  { id: 'bear-call', name: 'Bear call spread', group: 'Bearish', view: 'Mildly bearish credit spread with defined risk.', specs: [['SELL', 'CE', 0], ['BUY', 'CE', 2]] },
  { id: 'short-straddle', name: 'Short straddle', group: 'Neutral', view: 'Expect very little movement. Unlimited risk both sides.', specs: [['SELL', 'CE', 0], ['SELL', 'PE', 0]] },
  { id: 'short-strangle', name: 'Short strangle', group: 'Neutral', view: 'Expect a range. Wider profit zone than a straddle, still unlimited risk.', specs: [['SELL', 'CE', 3], ['SELL', 'PE', -3]] },
  { id: 'iron-condor', name: 'Iron condor', group: 'Neutral', view: 'Range-bound view with defined risk on both sides.', specs: [['SELL', 'CE', 2], ['BUY', 'CE', 4], ['SELL', 'PE', -2], ['BUY', 'PE', -4]] },
  { id: 'iron-fly', name: 'Iron butterfly', group: 'Neutral', view: 'Pin near the strike; defined-risk short straddle.', specs: [['SELL', 'CE', 0], ['SELL', 'PE', 0], ['BUY', 'CE', 3], ['BUY', 'PE', -3]] },
  { id: 'butterfly', name: 'Long call butterfly', group: 'Neutral', view: 'Cheap bet on finishing near the middle strike.', specs: [['BUY', 'CE', -2], ['SELL', 'CE', 0, 2], ['BUY', 'CE', 2]] },
  { id: 'calendar', name: 'Calendar spread', group: 'Neutral', view: 'Sell near-week time value, own next-week time value.', specs: [['SELL', 'CE', 0, 1, 7], ['BUY', 'CE', 0, 1, 14]] },
  { id: 'long-straddle', name: 'Long straddle', group: 'Volatile', view: 'Expect a big move either way, or a rise in IV.', specs: [['BUY', 'CE', 0], ['BUY', 'PE', 0]] },
  { id: 'long-strangle', name: 'Long strangle', group: 'Volatile', view: 'Cheaper than a straddle; needs an even bigger move.', specs: [['BUY', 'CE', 2], ['BUY', 'PE', -2]] },
  { id: 'protective-put', name: 'Protective put', group: 'Hedging', view: 'Own the index (futures) and insure it with a put.', specs: [['BUY', 'FUT', 0], ['BUY', 'PE', -1]] },
  { id: 'covered-call', name: 'Covered call', group: 'Hedging', view: 'Own the index and sell an OTM call for income.', specs: [['BUY', 'FUT', 0], ['SELL', 'CE', 2]] },
  { id: 'collar', name: 'Collar', group: 'Hedging', view: 'Own the index, buy a put, pay for it by selling a call.', specs: [['BUY', 'FUT', 0], ['BUY', 'PE', -2], ['SELL', 'CE', 2]] },
  // Added for the 13-part Academy.
  { id: 'call-backspread', name: 'Call backspread (1×2)', group: 'Volatile', view: 'Sell one lower call, buy two higher calls: wants a big rally, loses most if the index sits at the upper strike.', specs: [['SELL', 'CE', 0], ['BUY', 'CE', 3, 2]] },
  { id: 'put-backspread', name: 'Put backspread (1×2)', group: 'Volatile', view: 'Sell one higher put, buy two lower puts: wants a sharp fall.', specs: [['SELL', 'PE', 0], ['BUY', 'PE', -3, 2]] },
  { id: 'put-ratio', name: 'Put ratio spread (1×2)', group: 'Bearish', view: 'Mild fall to the short strike is ideal; a crash is dangerous.', specs: [['BUY', 'PE', 0], ['SELL', 'PE', -2, 2]] },
  { id: 'diagonal', name: 'Diagonal call spread', group: 'Bullish', view: 'Buy a longer-dated lower call, sell a nearer-dated higher call against it.', specs: [['BUY', 'CE', -1, 1, 28], ['SELL', 'CE', 2, 1, 7]] },
  { id: 'put-calendar', name: 'Put calendar', group: 'Neutral', view: 'Sell the near-week put, own the next-month put at the same strike.', specs: [['SELL', 'PE', 0, 1, 7], ['BUY', 'PE', 0, 1, 28]] },
  { id: 'ratio-calendar', name: 'Ratio calendar (calls)', group: 'Neutral', view: 'Buy one longer-dated call, sell two near-dated calls at a higher strike.', specs: [['BUY', 'CE', 0, 1, 28], ['SELL', 'CE', 3, 2, 7]] },
  { id: 'put-butterfly', name: 'Long put butterfly', group: 'Neutral', view: 'The put version of the butterfly: same shape, built from puts.', specs: [['BUY', 'PE', 2], ['SELL', 'PE', 0, 2], ['BUY', 'PE', -2]] },
  { id: 'synthetic-short', name: 'Synthetic short', group: 'Bearish', view: 'Short call + long put behaves like short futures.', specs: [['SELL', 'CE', 0], ['BUY', 'PE', 0]] },
  { id: 'risk-reversal', name: 'Risk reversal (bullish)', group: 'Bullish', view: 'Sell an OTM put to pay for an OTM call: a cheap bullish bet with real downside.', specs: [['SELL', 'PE', -3], ['BUY', 'CE', 3]] },
  { id: 'naked-put', name: 'Cash-secured put', group: 'Bullish', view: 'Sell an OTM put, keeping cash to buy if assigned.', specs: [['SELL', 'PE', -3]] },
  { id: 'conversion', name: 'Conversion', group: 'Hedging', view: 'Long futures + long put + short call at one strike: a locked-in result.', specs: [['BUY', 'FUT', 0], ['BUY', 'PE', 0], ['SELL', 'CE', 0]] },
  { id: 'box', name: 'Long box', group: 'Hedging', view: 'Bull call spread + bear put spread on the same strikes: pays the strike width at expiry.', specs: [['BUY', 'CE', -2], ['SELL', 'CE', 2], ['BUY', 'PE', 2], ['SELL', 'PE', -2]] },
  { id: 'ratio-write', name: 'Ratio write (own 1, sell 2 calls)', group: 'Neutral', view: 'Own the index and sell two calls: more income and more protection, but naked call risk above the strike.', specs: [['BUY', 'FUT', 0], ['SELL', 'CE', 2, 2]] },
  { id: 'repair', name: 'Repair (long + 1×2 call spread)', group: 'Hedging', view: 'Holding at a loss: buy one call, sell two higher calls for about zero cost to lower your breakeven.', specs: [['BUY', 'FUT', 8], ['BUY', 'CE', 0], ['SELL', 'CE', 4, 2]] },
  { id: 'synthetic-put', name: 'Synthetic put (short future + long call)', group: 'Bearish', view: 'Short futures with a call on top: behaves like a long put.', specs: [['SELL', 'FUT', 0], ['BUY', 'CE', 0]] },
];

export function buildPreset(p: Preset, spot: number, iv: number, dte: number): StratLeg[] {
  const atm = atmOf(spot);
  return p.specs.map(([side, kind, off, lots = 1, d], i) => {
    const strike = kind === 'FUT' ? 0 : atm + off * STEP;
    const legDte = d ?? dte;
    // A futures leg's offset sets its entry price (e.g. a position bought higher that is now at a loss).
    return { id: i + 1, side, kind, strike, lots, dte: legDte, premium: kind === 'FUT' ? spot + off * STEP : theoPremium(kind, spot, strike, legDte, iv) };
  });
}

/* ------------------------------------------------------------------ */
/* Upgrades for the strategy builder, scenario grid and Monte Carlo.    */
/* ------------------------------------------------------------------ */

/** Days to the nearest option expiry among the legs (futures ignored). */
export function nearestDte(legs: StratLeg[]): number {
  const d = legs.filter((l) => l.kind !== 'FUT').map((l) => l.dte);
  return d.length ? Math.min(...d) : 0;
}

/** P&L (₹) of the whole position if the index is at `s`, IV is `iv` and `elapsed` days have passed. */
export function pnlAt(legs: StratLeg[], s: number, iv: number, elapsed: number): number {
  let total = 0;
  for (const l of legs) {
    const units = sign(l) * l.lots * LOT;
    total += (legValue(l, s, Math.max(0, l.dte - elapsed), iv) - l.premium) * units;
  }
  return total;
}

/** Several P&L curves, one per elapsed-day value (for "P&L over time" charts). Keys are d0, d1 … */
export function timeCurves(legs: StratLeg[], iv: number, lo: number, hi: number, elapsedDays: number[], n = 120) {
  const rows: Record<string, number>[] = [];
  for (let k = 0; k <= n; k++) {
    const s = lo + ((hi - lo) * k) / n;
    const row: Record<string, number> = { s: Math.round(s) };
    elapsedDays.forEach((d, j) => {
      row[`d${j}`] = Math.round(pnlAt(legs, s, iv, d));
    });
    rows.push(row);
  }
  return rows;
}

/**
 * Expected P&L at the nearest expiry under a lognormal distribution (risk-neutral if drift = rate).
 * Numerical integration over ±6 standard deviations.
 */
export function expectedPnl(legs: StratLeg[], spot: number, iv: number, drift = R, n = 800): number {
  const days = Math.max(nearestDte(legs), 0.25);
  const t = days / 365;
  const sd = iv * Math.sqrt(t);
  const mu = Math.log(spot) + (drift - 0.5 * iv * iv) * t;
  let ev = 0;
  let mass = 0;
  for (let k = 0; k < n; k++) {
    const z = -6 + (12 * (k + 0.5)) / n;
    const w = Math.exp(-0.5 * z * z);
    const s = Math.exp(mu + sd * z);
    ev += w * pnlAt(legs, s, iv, days);
    mass += w;
  }
  return ev / mass;
}

/** P&L of the position on each simulated terminal price (after `days`). */
export function pnlOnPrices(legs: StratLeg[], prices: number[], iv: number, days: number): number[] {
  return prices.map((s) => pnlAt(legs, s, iv, days));
}
