/**
 * Arbitrage maths for conversions, reversals, box spreads and put-call parity checks.
 *
 * Index options on NSE are European and cash-settled, so parity holds exactly at expiry:
 *   C − P = (F − K)·e^(−rT)   (F = forward / futures price)
 * Prices are per unit; multiply by the lot size for rupees.
 */

const growth = (rate: number, years: number) => Math.exp(rate * years);

export interface ConversionInput {
  /** Price paid for the underlying (spot or futures; see `useFutures`). */
  underlying: number;
  call: number;
  put: number;
  strike: number;
  rate: number;
  years: number;
  /** Dividends received before expiry (per unit, spot only). */
  dividends?: number;
  /** Round-trip costs per unit for all legs. */
  costs?: number;
  /** When true the underlying leg is a futures contract: no cash is tied up, so no carry. */
  useFutures?: boolean;
}

export interface ArbResult {
  /** Value locked in at expiry, per unit. */
  locked: number;
  /** Net cash paid today (+) or received (−), per unit. */
  outlay: number;
  /** Financing cost (+) or interest earned (−) until expiry, per unit. */
  carry: number;
  /** Riskless profit per unit after carry and costs (negative = not worth doing). */
  profit: number;
}

/** Conversion: long underlying + long put + short call (same strike and expiry). Locks in the strike. */
export function conversion(i: ConversionInput): ArbResult {
  const div = i.useFutures ? 0 : (i.dividends ?? 0);
  const costs = i.costs ?? 0;
  if (i.useFutures) {
    // Futures cost nothing upfront; the option legs' net premium earns/pays interest.
    const premiumNet = i.call - i.put; // received today
    const carry = -premiumNet * (growth(i.rate, i.years) - 1);
    const profit = i.strike - i.underlying + premiumNet - carry - costs;
    return { locked: i.strike, outlay: -premiumNet, carry, profit };
  }
  const outlay = i.underlying + i.put - i.call;
  const carry = outlay * (growth(i.rate, i.years) - 1);
  return { locked: i.strike + div, outlay, carry, profit: i.strike + div - outlay - carry - costs };
}

/** Reversal (reverse conversion): short underlying + short put + long call. The mirror image. */
export function reversal(i: ConversionInput): ArbResult {
  const c = conversion({ ...i, costs: 0 });
  const costs = i.costs ?? 0;
  return { locked: -c.locked, outlay: -c.outlay, carry: -c.carry, profit: -c.profit - costs };
}

export interface BoxInput {
  lowStrike: number;
  highStrike: number;
  callLow: number;
  callHigh: number;
  putLow: number;
  putHigh: number;
  rate: number;
  years: number;
  costs?: number;
}

export interface BoxResult {
  /** Cost to buy the box today (bull call spread + bear put spread), per unit. */
  cost: number;
  /** Guaranteed value at expiry = strike width. */
  payoff: number;
  /** Present value of the payoff at the risk-free rate. */
  fairValue: number;
  /** Profit per unit for buying the box (selling it is the negative, before costs). */
  buyEdge: number;
  sellEdge: number;
  /** Annualised rate implied by the box price (what a buyer "earns"). */
  impliedRate: number | null;
}

export function boxSpread(i: BoxInput): BoxResult {
  const width = i.highStrike - i.lowStrike;
  const cost = i.callLow - i.callHigh + (i.putHigh - i.putLow);
  const fairValue = width * Math.exp(-i.rate * i.years);
  const costs = i.costs ?? 0;
  return {
    cost,
    payoff: width,
    fairValue,
    buyEdge: fairValue - cost - costs,
    sellEdge: cost - fairValue - costs,
    impliedRate: cost > 0 && width > 0 && i.years > 0 ? Math.log(width / cost) / i.years : null,
  };
}

/** Forward price implied by one strike's call and put: F = K + (C − P)·e^(rT). */
export function impliedForward(strike: number, call: number, put: number, rate: number, years: number): number {
  return strike + (call - put) * growth(rate, years);
}

/** Parity gap = (C − P) − (S − K·e^(−rT)). Positive → calls rich (conversion); negative → puts rich (reversal). */
export function parityGap(spot: number, strike: number, call: number, put: number, rate: number, years: number): number {
  return call - put - (spot - strike * Math.exp(-rate * years));
}

export interface ChainQuote {
  strike: number;
  call: number | null;
  put: number | null;
}

export interface ParityRow {
  strike: number;
  forward: number;
  /** Forward implied by this strike minus the median forward across strikes (points). */
  deviation: number;
  /** Which trade the deviation points to, after costs ("none" if the gap is inside costs). */
  signal: 'conversion' | 'reversal' | 'none';
}

export function median(xs: number[]): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/**
 * Scans a chain for strikes whose implied forward is out of line with the others.
 * Works without a spot price (which matters on our recorded day, where the index itself
 * was rebuilt from parity), because only relative mispricing between strikes counts.
 */
export function scanParity(quotes: ChainQuote[], rate: number, years: number, costPerUnit: number): ParityRow[] {
  const valid = quotes.filter((x) => x.call != null && x.put != null && x.call > 0 && x.put > 0);
  const fwd = valid.map((x) => impliedForward(x.strike, x.call!, x.put!, rate, years));
  const mid = median(fwd);
  return valid.map((x, k) => {
    const deviation = fwd[k] - mid;
    // A strike whose forward is too high has calls rich vs puts → sell call, buy put, buy forward (conversion).
    const signal = Math.abs(deviation) <= costPerUnit ? 'none' : deviation > 0 ? 'conversion' : 'reversal';
    return { strike: x.strike, forward: fwd[k], deviation, signal };
  });
}

export interface BoxRow extends BoxResult {
  lowStrike: number;
  highStrike: number;
}

/** Every box between pairs of strikes `gap` strikes apart, sorted by the best edge. */
export function scanBoxes(quotes: ChainQuote[], rate: number, years: number, costPerUnit: number, maxWidth = 500): BoxRow[] {
  const v = quotes.filter((x) => x.call != null && x.put != null && x.call > 0 && x.put > 0).sort((a, b) => a.strike - b.strike);
  const out: BoxRow[] = [];
  for (let a = 0; a < v.length; a++) {
    for (let b = a + 1; b < v.length; b++) {
      if (v[b].strike - v[a].strike > maxWidth) break;
      const r = boxSpread({ lowStrike: v[a].strike, highStrike: v[b].strike, callLow: v[a].call!, callHigh: v[b].call!, putLow: v[a].put!, putHigh: v[b].put!, rate, years, costs: costPerUnit });
      out.push({ ...r, lowStrike: v[a].strike, highStrike: v[b].strike });
    }
  }
  return out.sort((x, y) => Math.max(y.buyEdge, y.sellEdge) - Math.max(x.buyEdge, x.sellEdge));
}
