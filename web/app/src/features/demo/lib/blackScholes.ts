/**
 * Black-Scholes pricing, Greeks and implied volatility.
 *
 * Conventions deliberately mirror the Python engine (OPTIONS/runner.py):
 *  - sigma and r are decimals (0.15 = 15 %)
 *  - T is in years
 *  - vega is quoted per 1 volatility point (÷100)
 *  - theta is quoted per calendar day (÷365)
 */

export type OptionKind = 'CE' | 'PE';

export interface Greeks {
  delta: number;
  gamma: number;
  /** Price change for a 1-point (1 %) rise in implied volatility. */
  vega: number;
  /** Price change per calendar day (negative for long options). */
  theta: number;
}

const SQRT_2PI = Math.sqrt(2 * Math.PI);

/** Abramowitz–Stegun 7.1.26 erf approximation (max abs error ~1.5e-7). */
function erf(x: number): number {
  const sign = x < 0 ? -1 : 1;
  const ax = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * ax);
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t) *
      Math.exp(-ax * ax);
  return sign * y;
}

export function normCdf(x: number): number {
  return 0.5 * (1 + erf(x / Math.SQRT2));
}

export function normPdf(x: number): number {
  return Math.exp(-0.5 * x * x) / SQRT_2PI;
}

export function intrinsicValue(spot: number, strike: number, kind: OptionKind): number {
  return kind === 'CE' ? Math.max(0, spot - strike) : Math.max(0, strike - spot);
}

function d1d2(spot: number, strike: number, t: number, r: number, sigma: number) {
  const sd = sigma * Math.sqrt(t);
  const d1 = (Math.log(spot / strike) + (r + 0.5 * sigma * sigma) * t) / sd;
  return { d1, d2: d1 - sd };
}

export function bsPrice(spot: number, strike: number, t: number, r: number, sigma: number, kind: OptionKind): number {
  if (t <= 0 || sigma <= 0) return intrinsicValue(spot, strike, kind);
  const { d1, d2 } = d1d2(spot, strike, t, r, sigma);
  const disc = strike * Math.exp(-r * t);
  return kind === 'CE' ? spot * normCdf(d1) - disc * normCdf(d2) : disc * normCdf(-d2) - spot * normCdf(-d1);
}

export function bsGreeks(spot: number, strike: number, t: number, r: number, sigma: number, kind: OptionKind): Greeks {
  if (t <= 0 || sigma <= 0) {
    const itm = kind === 'CE' ? spot > strike : spot < strike;
    return { delta: itm ? (kind === 'CE' ? 1 : -1) : 0, gamma: 0, vega: 0, theta: 0 };
  }
  const { d1, d2 } = d1d2(spot, strike, t, r, sigma);
  const pdf = normPdf(d1);
  const sqrtT = Math.sqrt(t);
  const delta = kind === 'CE' ? normCdf(d1) : normCdf(d1) - 1;
  const gamma = pdf / (spot * sigma * sqrtT);
  const vega = (spot * sqrtT * pdf) / 100;
  const decay = -(spot * sigma * pdf) / (2 * sqrtT);
  const carry = r * strike * Math.exp(-r * t);
  const theta = (kind === 'CE' ? decay - carry * normCdf(d2) : decay + carry * normCdf(-d2)) / 365;
  return { delta, gamma, vega, theta };
}

/**
 * Newton-Raphson implied volatility with a bisection fallback.
 * Returns null when the price is at/below intrinsic value (no meaningful IV).
 */
export function impliedVol(
  price: number,
  spot: number,
  strike: number,
  t: number,
  r: number,
  kind: OptionKind,
): number | null {
  if (!(price > 0) || !(t > 0)) return null;
  if (price <= intrinsicValue(spot, strike, kind) + 1e-9) return null;

  let sigma = 0.3;
  for (let i = 0; i < 50; i++) {
    const diff = bsPrice(spot, strike, t, r, sigma, kind) - price;
    if (Math.abs(diff) < 1e-4) return sigma;
    const vega = (bsGreeks(spot, strike, t, r, sigma, kind).vega ?? 0) * 100;
    if (vega < 1e-6) break;
    sigma -= diff / vega;
    if (sigma <= 0.001 || sigma > 5) break;
  }
  // Bisection fallback: robust for deep ITM/OTM contracts.
  let lo = 0.001;
  let hi = 5;
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2;
    if (bsPrice(spot, strike, t, r, mid, kind) > price) hi = mid;
    else lo = mid;
  }
  const iv = (lo + hi) / 2;
  return iv > 0.002 && iv < 4.99 ? iv : null;
}

/** Expiry-day payoff per unit (premium included): used by the payoff-diagram lesson. */
export function payoffAtExpiry(
  spotAtExpiry: number,
  strike: number,
  premium: number,
  kind: OptionKind,
  side: 'BUY' | 'SELL',
): number {
  const value = intrinsicValue(spotAtExpiry, strike, kind);
  return side === 'BUY' ? value - premium : premium - value;
}

/** Years between `now` and the expiry timestamp (never negative). */
export function yearsToExpiry(nowMs: number, expiryMs: number): number {
  return Math.max(0, (expiryMs - nowMs) / (365 * 24 * 3600 * 1000));
}
